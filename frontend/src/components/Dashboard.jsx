import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import axios from 'axios';
import CustomDropdown from './CustomDropdown';
import ExportSelector from './ExportSelector';

export default function Dashboard() {
  const { currentUser, students, alumni, teachers, muhaffezin, attendance, leaves, currentDate, getVisibleStudents, getVisibleAlumni, setActiveTab, syncStatus, updateStudent, updateAlumni, showToast, changePassword } = useApp();
  const visibleStudents = useMemo(() => getVisibleStudents(), [currentUser, students, getVisibleStudents]);
  const visibleAlumni = useMemo(() => getVisibleAlumni(), [currentUser, alumni, muhaffezin, getVisibleAlumni]);

  const userData = currentUser?.role === 'student'
    ? students.find(s => String(s.rollId || s.id) === String(currentUser.studentId || currentUser.id))
    : currentUser?.role === 'alumni'
      ? alumni.find(person => String(person.rollId || person.id) === String(currentUser.studentId || currentUser.id))
      : null;
  const teacherDetails = currentUser?.role === 'teacher'
    ? teachers.find(item => String(item.id) === String(currentUser.id))
    : null;
  const muhaffezDetails = currentUser?.role === 'muhaffez'
    ? muhaffezin.find(item => String(item.id ?? '').trim() === String(currentUser.id ?? '').trim())
    : null;
  const allottedStudents = currentUser?.role === 'muhaffez'
    ? [
        ...visibleStudents.map(student => ({ ...student, rosterType: 'Student' })),
        ...visibleAlumni.map(person => ({ ...person, rosterType: 'Alumni' }))
      ]
    : [];
  const studentIds = userData ? [userData.id, userData.rollId].filter(Boolean).map(String) : [];
  const classTeacher = userData
    ? teachers.find(item => (Array.isArray(item.assignedClasses) ? item.assignedClasses : [item.assignedClass].filter(Boolean)).map(String).includes(String(userData.grade)))
    : null;
  const studentMuhaffez = userData
    ? muhaffezin.find(item => (item.studentIds || []).some(id => studentIds.includes(String(id))))
    : null;

  const [newPassword, setNewPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [hifzStatus, setHifzStatus] = useState(userData?.hifzStatus || '');

  React.useEffect(() => {
    if (userData?.hifzStatus) {
      setHifzStatus(userData.hifzStatus);
    }
  }, [userData]);

  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    if (!currentPassword || !newPassword.trim()) {
      showToast('Enter your current and new password.', 'error');
      return;
    }
    const changed = await changePassword(currentPassword, newPassword);
    if (changed) {
      setCurrentPassword('');
      setNewPassword('');
    }
  };

  const handleUpdateHifz = async (newStatus) => {
    setHifzStatus(newStatus);
    if (userData) {
      const payload = { ...userData, hifzStatus: newStatus };
      if (currentUser?.role === 'alumni') {
        await updateAlumni(userData.id || userData.rollId, payload);
      } else {
        await updateStudent(userData.id || userData.rollId, payload);
      }
      showToast('Hifz status updated successfully!');
    }
  };

  const handlePhotoChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const reader = new FileReader();
      const base64Data = await new Promise((resolve, reject) => {
        reader.onload = (event) => resolve(event.target.result);
        reader.onerror = (error) => reject(error);
        reader.readAsDataURL(file);
      });

      const uploadRes = await axios.post('/api/upload', {
        image: base64Data,
        filename: file.name
      });
      const photoUrl = uploadRes.data.url;

      if (userData) {
        const payload = { ...userData, photo: photoUrl };
        if (currentUser?.role === 'alumni') {
          await updateAlumni(userData.id || userData.rollId, payload);
        } else {
          await updateStudent(userData.id || userData.rollId, payload);
        }
        showToast('Profile photo updated successfully!');
      }
    } catch (err) {
      showToast('Failed to upload profile photo.', 'error');
    }
  };

  // Today's attendance for current date
  const todayRecord = attendance[currentDate] || {};

  // For teachers, only count attendance for their visible (assigned class) students
  const visibleStudentIds = new Set();
  visibleStudents.forEach(s => {
    if (s.id) visibleStudentIds.add(String(s.id));
    if (s.rollId) visibleStudentIds.add(String(s.rollId));
  });

  const countStatus = (status) => {
    if (currentUser?.role === 'admin') {
      return Object.values(todayRecord).filter(s => s === status).length;
    }
    // Teacher: only count their class students
    let count = 0;
    for (const [id, val] of Object.entries(todayRecord)) {
      if (val === status && visibleStudentIds.has(String(id))) count++;
    }
    // Deduplicate: each student counted once (they may have both id and rollId)
    const counted = new Set();
    visibleStudents.forEach(s => {
      const byId = todayRecord[s.id];
      const byRollId = todayRecord[s.rollId];
      if (byId === status || byRollId === status) counted.add(String(s.id));
    });
    return counted.size;
  };

  const presentToday = countStatus('Present');
  const absentToday = countStatus('Absent');
  const leaveToday = countStatus('Leave');
  const todayAbsentStudents = visibleStudents.filter(s => todayRecord[s.id] === 'Absent' || todayRecord[s.rollId] === 'Absent');
  const todayLeaveStudents = visibleStudents.filter(s => {
    if (todayRecord[s.id] === 'Leave' || todayRecord[s.rollId] === 'Leave') return true;
    return leaves.some(l =>
      l.status === 'Approved' &&
      (String(l.sId) === String(s.id) || String(l.sId) === String(s.rollId)) &&
      l.start <= currentDate &&
      l.end >= currentDate
    );
  });

  const upcomingLeaves = leaves.filter(l => {
    if (l.status !== 'Approved' && l.status !== 'Pending') return false;
    if (l.end < currentDate) return false;
    if (currentUser?.role === 'teacher') {
      const student = students.find(s => String(s.id) === String(l.sId) || String(s.rollId) === String(l.sId));
      if (!student) return false;
      return visibleStudents.some(vs => String(vs.id) === String(student.id) || String(vs.rollId) === String(student.rollId));
    }
    return true;
  });

  const onLeaveCount = leaves.filter(l => {
    if (l.status !== 'Approved' && l.status !== 'Pending') return false;
    if (currentUser?.role === 'teacher') {
      return visibleStudents.some(s => String(s.id) === String(l.sId) || String(s.rollId) === String(l.sId));
    }
    return true;
  }).length;

  // Pending leaves (admin/teacher view only — teachers see only their class)
  const pendingLeaves = !['student', 'alumni'].includes(currentUser?.role)
    ? leaves.filter(l => {
        if (l.status !== 'Pending') return false;
        if (currentUser?.role === 'teacher') {
          return visibleStudents.some(s => String(s.id) === String(l.sId) || String(s.rollId) === String(l.sId));
        }
        return true;
      })
    : [];

  const dashboardContent = !['student', 'alumni'].includes(currentUser?.role) ? (
    <>
      {/* Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 sm:gap-6 mb-8">
        <div className="bg-white/75 backdrop-blur-xl p-4 rounded-2xl shadow-lg shadow-madrasa-blue/5 border border-madrasa-gold/25 flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left transition-all hover:shadow-xl hover:border-madrasa-gold/50">
          <div className="w-12 h-12 rounded-full bg-primary-50 text-primary-600 flex items-center justify-center text-xl mb-2 sm:mb-0 sm:mr-3 flex-shrink-0">
            <i className="fa-solid fa-users"></i>
          </div>
          <div>
            <h3 className="text-gray-500 text-xs font-medium">{currentUser?.role === 'muhaffez' ? 'Students & Alumni' : 'Students'}</h3>
            <p className="text-xl font-bold text-gray-900">{currentUser?.role === 'admin' ? students.length : currentUser?.role === 'muhaffez' ? allottedStudents.length : visibleStudents.length}</p>
          </div>
        </div>

        <div className="bg-white/75 backdrop-blur-xl p-4 rounded-2xl shadow-lg shadow-madrasa-blue/5 border border-madrasa-gold/25 flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left transition-all hover:shadow-xl hover:border-madrasa-gold/50">
          <div className="w-12 h-12 rounded-full bg-green-50 text-green-600 flex items-center justify-center text-xl mb-2 sm:mb-0 sm:mr-3 flex-shrink-0">
            <i className="fa-solid fa-user-check"></i>
          </div>
          <div>
            <h3 className="text-gray-500 text-xs font-medium">Present Today</h3>
            <p className="text-xl font-bold text-gray-900">{presentToday}</p>
          </div>
        </div>

        <div className="bg-white/75 backdrop-blur-xl p-4 rounded-2xl shadow-lg shadow-madrasa-blue/5 border border-madrasa-gold/25 flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left transition-all hover:shadow-xl hover:border-madrasa-gold/50">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center text-xl mb-2 sm:mb-0 sm:mr-3 flex-shrink-0">
            <i className="fa-solid fa-user-xmark"></i>
          </div>
          <div>
            <h3 className="text-gray-500 text-xs font-medium">Absent Today</h3>
            <p className="text-xl font-bold text-gray-900">{absentToday}</p>
          </div>
        </div>

        <div className="bg-white/75 backdrop-blur-xl p-4 rounded-2xl shadow-lg shadow-madrasa-blue/5 border border-madrasa-gold/25 flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left transition-all hover:shadow-xl hover:border-madrasa-gold/50">
          <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-xl mb-2 sm:mb-0 sm:mr-3 flex-shrink-0">
            <i className="fa-solid fa-plane-departure"></i>
          </div>
          <div>
            <h3 className="text-gray-500 text-xs font-medium">On Leave Today</h3>
            <p className="text-xl font-bold text-gray-900">{leaveToday}</p>
          </div>
        </div>

        {![ 'student', 'alumni' ].includes(currentUser?.role) && (
          <div
            onClick={() => setActiveTab('leaves')}
            className="bg-white/75 backdrop-blur-xl p-4 rounded-2xl shadow-lg shadow-madrasa-blue/5 border border-madrasa-gold/25 flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left transition-all hover:shadow-xl hover:border-madrasa-gold/50 cursor-pointer"
          >
            <div className="w-12 h-12 rounded-full bg-yellow-50 text-yellow-600 flex items-center justify-center text-xl mb-2 sm:mb-0 sm:mr-3 flex-shrink-0">
              <i className="fa-solid fa-envelope-open-text"></i>
            </div>
            <div>
              <h3 className="text-gray-500 text-xs font-medium">Pending Req.</h3>
              <p className="text-xl font-bold text-gray-900">{pendingLeaves.length}</p>
            </div>
          </div>
        )}
      </div>

      {/* Recent Absences */}
      <div className="bg-white/75 backdrop-blur-xl rounded-2xl shadow-lg shadow-madrasa-blue/5 border border-madrasa-gold/25 overflow-hidden mb-6">
        <div className="px-6 py-4 border-b border-madrasa-gold/20 flex justify-between items-center bg-madrasa-blue/5">
          <h2 className="font-semibold text-gray-800 text-sm sm:text-base">
            <i className="fa-regular fa-calendar mr-2 text-primary-500"></i>
            Absent Today
          </h2>
        </div>
        <ul className="divide-y divide-gray-50">
          {todayAbsentStudents.length > 0 ? (
            todayAbsentStudents.map(student => (
              <li key={student.id} className="px-6 py-4 flex justify-between items-center hover:bg-gray-50/50">
                <div>
                  <p className="font-medium text-gray-900">{student.name}</p>
                  <p className="text-base text-gray-600 font-bold" style={{fontFamily:'"Kanz-al-Marjaan", serif'}}>{student.arabicName || '-'}</p>
                  <p className="text-sm text-gray-500">Class {student.grade} • Absent</p>
                </div>
                {student.phone && student.phone !== '-' && currentUser?.role !== 'student' && (
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`tel:${student.phone}`}
                      className="p-2 bg-green-600 text-white rounded-lg hover:bg-green-700 shadow-sm transition-colors flex items-center justify-center"
                      title="Call Parent"
                    >
                      <i className="fa-solid fa-phone text-sm"></i>
                    </a>
                    <a
                      href={`https://wa.me/91${student.phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`📋 ABSENTEE NOTICE\n\nDear Parents,\n\nYour ward, ${student.name} (${student.grade || 'Class'}), was marked absent on ${currentDate} without prior intimation.\n\nPlease note that regular attendance and punctuality are extremely important for your child's educational progress and moral growth.\n\nKindly submit a leave request here: https://kch-connect-0dvm.onrender.com/\n\nKindly ensure your child attends madrasa tomorrow with all pending work completed.\n\nRegards,\nMadrasa Wajihiyah Khachroad`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 shadow-sm transition-colors flex items-center justify-center"
                      title="Send WhatsApp Message"
                    >
                      <i className="fa-brands fa-whatsapp text-sm"></i>
                    </a>
                  </div>
                )}
              </li>
            ))
          ) : (
            <li className="px-6 py-8 text-center text-gray-500 text-sm">
              All students are present today!
            </li>
          )}
        </ul>
      </div>

      {/* Today On Leave */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden mb-6">
        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-gray-50/50">
          <h2 className="font-semibold text-gray-800 text-sm sm:text-base">
            <i className="fa-solid fa-plane-departure mr-2 text-blue-500"></i>
            On Leave Today
          </h2>
        </div>
        <ul className="divide-y divide-gray-50">
          {todayLeaveStudents.length > 0 ? (
            todayLeaveStudents.map(student => (
              <li key={student.id} className="px-6 py-4 flex justify-between items-center hover:bg-gray-50/50">
                <div>
                  <p className="font-medium text-gray-900">{student.name}</p>
                  <p className="text-base text-gray-600 font-bold" style={{fontFamily:'"Kanz-al-Marjaan", serif'}}>{student.arabicName || '-'}</p>
                  <p className="text-sm text-gray-500">Class {student.grade} • On Leave</p>
                </div>
              </li>
            ))
          ) : (
            <li className="px-6 py-8 text-center text-gray-500 text-sm">
              No students on leave today.
            </li>
          )}
        </ul>
      </div>

      {/* Upcoming & Active Leaves */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden mb-6">
        <div className="px-6 py-4 border-b border-gray-50 flex justify-between items-center bg-gray-50/50">
          <h2 className="font-semibold text-gray-800 text-sm sm:text-base">
            <i className="fa-solid fa-calendar-days mr-2 text-indigo-500"></i>
            Upcoming & Active Leaves
          </h2>
        </div>
        <ul className="divide-y divide-gray-50">
          {upcomingLeaves.length > 0 ? (
            upcomingLeaves.map(leave => {
              const student = students.find(s => String(s.id) === String(leave.sId) || String(s.rollId) === String(leave.sId));
              return (
                <li key={leave.id} className="px-6 py-4 flex justify-between items-center hover:bg-gray-50/50">
                  <div>
                    <p className="font-medium text-gray-900">{student?.name || leave.sId}</p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Class {student?.grade || '-'} • From {leave.start} to {leave.end} ({leave.type})
                    </p>
                    <p className="text-xs text-gray-600 italic mt-1">Reason: {leave.reason || 'No reason provided'}</p>
                  </div>
                  <span className={`px-2.5 py-1 text-xs font-bold rounded-lg ${leave.status === 'Approved' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}`}>
                    {leave.status}
                  </span>
                </li>
              );
            })
          ) : (
            <li className="px-6 py-8 text-center text-gray-500 text-sm">
              No upcoming leaves.
            </li>
          )}
        </ul>
      </div>
    </>
  ) : (
    <>
      {/* Parent / Student Dashboard Profile & Settings */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden mb-6">
        <div className="p-6 border-b border-gray-50 bg-gradient-to-r from-madrasa-blue to-blue-900 text-white flex items-center gap-4">
          <div className="relative group cursor-pointer" title="Click to change profile photo">
            <label className="cursor-pointer block">
              {userData?.photo ? (
                <img src={userData.photo} alt={currentUser.name} className="w-16 h-16 rounded-full object-cover border-2 border-madrasa-gold shadow-md" />
              ) : (
                <div className="w-16 h-16 rounded-full bg-madrasa-gold text-madrasa-blue flex items-center justify-center text-2xl font-bold flex-shrink-0 border-2 border-madrasa-gold shadow-md">
                  {currentUser?.details?.name?.charAt(0) || currentUser?.name?.charAt(0) || 'S'}
                </div>
              )}
              <div className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-white text-[10px] font-bold">
                Change
              </div>
              <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
            </label>
          </div>
          <div>
            <h2 className="text-2xl font-bold">{userData?.name || currentUser?.details?.name || currentUser?.name || '-'}</h2>
            <p className="text-gray-300 font-medium">Class: {userData?.grade || currentUser?.details?.grade || '-'}</p>
            <p className="text-xs text-madrasa-gold mt-0.5">Click photo to update profile picture</p>
          </div>
        </div>
        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold mb-1">ITS ID / Roll ID</p>
            <p className="text-gray-900 font-medium">{userData?.rollId || userData?.id || currentUser?.details?.rollId || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Grade / Class</p>
            <p className="text-gray-900 font-medium">{userData?.grade || currentUser?.details?.grade || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Division</p>
            <p className="text-gray-900 font-medium">{userData?.division || currentUser?.details?.division || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Gender</p>
            <p className="text-gray-900 font-medium">{userData?.gender || currentUser?.details?.gender || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Phone / Mobile No.</p>
            <p className="text-gray-900 font-medium">{userData?.phone || currentUser?.details?.phone || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Email</p>
            <p className="text-gray-900 font-medium">{userData?.email || currentUser?.details?.email || '-'}</p>
          </div>
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Date of Birth</p>
            <p className="text-gray-900 font-medium">{userData?.hdob || currentUser?.details?.hdob || '-'}</p>
          </div>
          <div>
            <label className="text-xs text-gray-500 uppercase font-semibold mb-1 block">Hifz Status (Marhala)</label>
            <CustomDropdown
              options={['Marhala 1', 'Marhala 2', 'Marhala 3', 'Marhala 4', 'Marhala 5', 'Marhala 6', 'Marhala 7']}
              value={hifzStatus}
              onChange={handleUpdateHifz}
              placeholder="Select Marhala..."
            />
          </div>
          <div className="col-span-full">
            <p className="text-xs text-gray-500 uppercase font-semibold mb-1">Arabic Name</p>
            <p className="text-xl font-bold text-gray-900" style={{fontFamily:'"Kanz-al-Marjaan", serif'}}>
              {userData?.arabicName || currentUser?.details?.arabicName || '-'}
            </p>
          </div>
          <div className="col-span-full grid gap-4 sm:grid-cols-2 border-t border-gray-100 pt-4">
            <section className="rounded-xl bg-gray-50 p-4">
              <h3 className="font-semibold text-gray-800">Class Teacher</h3>
              <p className="mt-1 text-sm text-gray-700">{classTeacher?.name || 'Not listed'}</p>
              {classTeacher?.phone && <a className="text-sm text-primary-700 hover:underline" href={`tel:${classTeacher.phone}`}>{classTeacher.phone}</a>}
              {!classTeacher?.phone && <p className="text-sm text-gray-500">Contact number not listed</p>}
            </section>
            <section className="rounded-xl bg-gray-50 p-4">
              <h3 className="font-semibold text-gray-800">Muhaffiz</h3>
              <p className="mt-1 text-sm text-gray-700">{studentMuhaffez?.name || 'Not allotted'}</p>
              {studentMuhaffez?.phone && <a className="text-sm text-primary-700 hover:underline" href={`tel:${studentMuhaffez.phone}`}>{studentMuhaffez.phone}</a>}
              {!studentMuhaffez?.phone && <p className="text-sm text-gray-500">Contact number not listed</p>}
            </section>
          </div>

          <div className="col-span-full pt-4 border-t border-gray-100">
            <h3 className="text-base font-semibold text-gray-800 mb-3">Change Password</h3>
            <form onSubmit={handleUpdatePassword} className="flex flex-col sm:flex-row gap-3">
              <input
                type="password"
                required
                autoComplete="current-password"
                placeholder="Current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="px-4 py-2 border border-gray-200 rounded-lg text-sm flex-1"
              />
              <input
                type="password"
                required
                autoComplete="new-password"
                placeholder="New password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="px-4 py-2 border border-gray-200 rounded-lg text-sm flex-1"
              />
              <button
                type="submit"
                className="px-5 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Update Password
              </button>
            </form>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div className="animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-6 gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Overview</h1>
          <p className="text-gray-500 mt-1 text-sm sm:text-base font-medium">
            <i className="fa-regular fa-calendar mr-1"></i> {currentDate} |{' '}
            <span className="text-primary-600 font-bold">
              <i className="fa-solid fa-circle-check mr-1"></i>
              {syncStatus}
            </span>
          </p>
        </div>
        {currentUser?.role === 'admin' && (
          <ExportSelector
            title="Export Data"
            defaultType={currentUser?.role === 'teacher' ? 'attendance' : 'students'}
            types={['students', 'teachers', 'muhaffezin', 'attendance', 'hifz-attendance', 'leaves', 'gallery', 'announcements']}
          />
        )}
      </div>

      {dashboardContent}

      {![ 'student', 'alumni' ].includes(currentUser?.role) && (
        <section className="bg-white/75 backdrop-blur-xl rounded-2xl shadow-lg shadow-madrasa-blue/5 border border-madrasa-gold/25 p-6 mt-6">
          <h2 className="font-semibold text-gray-800 mb-4">
            <i className="fa-solid fa-id-card mr-2 text-primary-600"></i>Account Details
          </h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
            <div><dt className="text-gray-500">Name</dt><dd className="font-semibold text-gray-900">{currentUser?.name || teacherDetails?.name || muhaffezDetails?.name || 'Administrator'}</dd></div>
            <div><dt className="text-gray-500">Login ID</dt><dd className="font-semibold text-gray-900">{currentUser?.id || '-'}</dd></div>
            <div><dt className="text-gray-500">Role</dt><dd className="font-semibold text-gray-900 capitalize">{currentUser?.role === 'muhaffez' ? 'Muhaffiz Kiram' : currentUser?.role}</dd></div>
            {teacherDetails && (
              <>
                <div><dt className="text-gray-500">Phone</dt><dd className="font-semibold text-gray-900">{teacherDetails.phone || '-'}</dd></div>
                <div><dt className="text-gray-500">Email</dt><dd className="font-semibold text-gray-900">{teacherDetails.email || '-'}</dd></div>
                <div><dt className="text-gray-500">Assigned Classes</dt><dd className="font-semibold text-gray-900">{(Array.isArray(teacherDetails.assignedClasses) ? teacherDetails.assignedClasses : [teacherDetails.assignedClass].filter(Boolean)).join(', ') || '-'}</dd></div>
              </>
            )}
            {muhaffezDetails && (
              <>
                <div><dt className="text-gray-500">Phone</dt><dd className="font-semibold text-gray-900">{muhaffezDetails.phone || '-'}</dd></div>
                <div><dt className="text-gray-500">Allotted Students</dt><dd className="font-semibold text-gray-900">{allottedStudents.length}</dd></div>
              </>
            )}
          </dl>
          {currentUser?.role === 'muhaffez' && (
            <div className="mt-6 border-t border-gray-100 pt-4">
              <h3 className="font-semibold text-madrasa-blue mb-3">My Students & Alumni</h3>
              {allottedStudents.length ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {allottedStudents.map(student => (
                    <article key={`${student.rosterType}-${student.id || student.rollId}`} className="rounded-xl border border-madrasa-gold/25 bg-white/70 p-4 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <h4 className="font-semibold text-gray-900">{student.name || '-'}</h4>
                        <span className="rounded-full border border-madrasa-gold/40 bg-madrasa-gold/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-madrasa-blue">{student.rosterType}</span>
                      </div>
                      <p className="text-sm text-gray-600">ITS ID: {student.rollId || student.id || '-'}</p>
                      <p className="text-sm text-gray-600">Class: {student.grade || '-'}{student.division ? ` / ${student.division}` : ''}</p>
                      <p className="text-sm text-gray-600">Phone: {student.phone || student.contactNos || '-'}</p>
                      <p className="text-sm text-gray-600">Email: {student.email || '-'}</p>
                      <p className="text-sm text-gray-600">Gender: {student.gender || '-'}</p>
                      <p className="text-sm text-gray-600">Hifz: {student.hifzStatus || '-'}</p>
                      {student.arabicName && <p className="mt-1 text-lg font-semibold text-gray-800" style={{fontFamily:'"Kanz-al-Marjaan", serif'}}>{student.arabicName}</p>}
                    </article>
                  ))}
                </div>
              ) : <p className="text-sm text-gray-500">No students or alumni are currently allotted to your account.</p>}
            </div>
          )}
          <div className="mt-6 border-t border-gray-100 pt-4">
            <h3 className="text-base font-semibold text-gray-800 mb-3">Change your password</h3>
            <form onSubmit={handleUpdatePassword} className="flex flex-col gap-3 sm:flex-row">
              <input
                type="password"
                required
                autoComplete="current-password"
                placeholder="Current password"
                value={currentPassword}
                onChange={event => setCurrentPassword(event.target.value)}
                className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm"
              />
              <input
                type="password"
                required
                autoComplete="new-password"
                placeholder="New password"
                value={newPassword}
                onChange={event => setNewPassword(event.target.value)}
                className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm"
              />
              <button type="submit" className="whitespace-nowrap rounded-lg bg-primary-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-700">
                Update Password
              </button>
            </form>
          </div>
        </section>
      )}

    </div>
  );
}
