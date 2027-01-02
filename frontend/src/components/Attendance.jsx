import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import axios from 'axios';
import CustomDropdown from './CustomDropdown';
import ExportSelector from './ExportSelector';

export default function Attendance({ hifz = false, alumni = false }) {
  const { students, teachers, muhaffezin, alumni: alumniList, currentUser, showToast, attendance, hifzAttendance, alumniHifzAttendance, leaves, markAttendance: markAttendanceContext, markAlumniHifzAttendance, markAllPresent: markAllPresentContext, refreshData, getVisibleAlumni } = useApp();
  const [attendanceView, setAttendanceView] = useState('daily');
  const [selectedGrade, setSelectedGrade] = useState('All');
  const [targetType, setTargetType] = useState(() =>
    currentUser?.role === 'muhaffez' ? 'muhaffezin' : 'students'
  );
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [refreshing, setRefreshing] = useState(false);
  const [scopedAttendance, setScopedAttendance] = useState(null);

  // Monthly view state
  const [yearMonth, setYearMonth] = useState(new Date().toISOString().slice(0, 7));

  const attendanceData = alumni
    ? (scopedAttendance || alumniHifzAttendance || {})
    : hifz
      ? (hifzAttendance || {})
      : (scopedAttendance || attendance || {});
  const isStudent = ['student', 'alumni'].includes(currentUser?.role);
  const canMark = alumni
    ? ['admin', 'muhaffez'].includes(currentUser?.role)
    : hifz
    ? ['admin', 'muhaffez'].includes(currentUser?.role)
    : (targetType === 'students' && ['admin', 'teacher', 'muhaffez'].includes(currentUser?.role))
      || (targetType !== 'students' && currentUser?.role === 'admin');

  useEffect(() => {
    let active = true;
    const url = alumni
      ? '/api/alumni-hifz-attendance'
      : hifz
        ? `/api/hifz-attendance?classify=${encodeURIComponent(selectedGrade)}`
        : `/api/attendance?scope=${encodeURIComponent(targetType)}&classify=${encodeURIComponent(selectedGrade)}`;
    axios.get(url).then(response => {
      if (active) setScopedAttendance(response.data || {});
    }).catch(error => {
      if (active) showToast(error.response?.data?.error || 'Failed to load attendance.', 'error');
    });
    return () => { active = false; };
  }, [hifz, alumni, targetType, selectedGrade]);

  const markAttendance = async (targetDate, studentId, status) => {
    if (alumni) {
      const saved = await markAlumniHifzAttendance(targetDate, { [studentId]: status });
      if (saved) {
        const response = await axios.get('/api/alumni-hifz-attendance');
        setScopedAttendance(response.data || {});
      }
      return;
    }
    const saved = await markAttendanceContext(targetDate, studentId, status, targetType, hifz);
    if (saved) {
      const url = alumni
        ? '/api/alumni-hifz-attendance'
        : hifz
          ? '/api/hifz-attendance'
          : `/api/attendance?scope=${targetType}&classify=${encodeURIComponent(selectedGrade)}`;
      const response = await axios.get(url);
      setScopedAttendance(response.data || {});
    }
  };

  const teacherObj = currentUser?.role === 'teacher' ? teachers.find(t => String(t.id) === String(currentUser.id)) : null;
  const teacherAssignedClasses = teacherObj
    ? (Array.isArray(teacherObj.assignedClasses) ? teacherObj.assignedClasses : [teacherObj.assignedClass].filter(Boolean)).map(String)
    : [];
  const attendanceTargets = alumni
    ? (getVisibleAlumni ? getVisibleAlumni() : alumniList)
    : hifz
      ? students
      : targetType === 'teachers'
      ? teachers
      : targetType === 'muhaffezin'
        ? muhaffezin
        : students;

  const gradesList = useMemo(() => {
    if (currentUser?.role === 'teacher') {
      return teacherAssignedClasses.length > 0 ? teacherAssignedClasses : ['9'];
    }
    return ['All', ...new Set(students.map(student => String(student.grade || '').trim()).filter(Boolean))];
  }, [currentUser, teacherAssignedClasses, students]);

  useEffect(() => {
    if (!hifz && targetType === 'students' && currentUser?.role === 'teacher' && teacherAssignedClasses.length > 0) {
      if (!selectedGrade || selectedGrade === 'All' || !teacherAssignedClasses.includes(selectedGrade)) {
        setSelectedGrade(teacherAssignedClasses[0]);
      }
    }
  }, [hifz, targetType, currentUser, teacherAssignedClasses, selectedGrade]);

  const gradeOrder = { '9': 1, '8': 2, '7': 3, '6': 4, '5': 5, '4': 6, '3': 7, '2': 8, '1': 9, 'ATFAAL': 10 };

  // Filter students based on role and selected grade
  const filteredStudents = useMemo(() => {
    const list = attendanceTargets.filter(s => {
      if (isStudent) {
        return String(s.rollId) === String(currentUser.studentId) || String(s.id) === String(currentUser.studentId);
      }
      if (currentUser?.role === 'teacher') {
        if (targetType === 'students' && teacherAssignedClasses.length > 0 && !teacherAssignedClasses.includes(String(s.grade))) {
          return false;
        }
      }
      if (targetType === 'students' && selectedGrade !== 'All' && String(s.grade).trim() !== String(selectedGrade)) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const gA = gradeOrder[String(a.grade || '').trim().toUpperCase()] || 99;
      const gB = gradeOrder[String(b.grade || '').trim().toUpperCase()] || 99;
      if (gA !== gB) return gA - gB;

      const isMale = (g) => {
        const s = String(g || '').trim().toUpperCase();
        return s === 'M' || s === 'MALE';
      };
      const maleA = isMale(a.gender) ? 0 : 1;
      const maleB = isMale(b.gender) ? 0 : 1;
      if (maleA !== maleB) return maleA - maleB;

      return (a.name || '').localeCompare(b.name || '');
    });
  }, [attendanceTargets, currentUser, selectedGrade, isStudent, teacherAssignedClasses]);

  const currentDateAttendance = attendanceData[date] || {};

  const getStudentStatus = (student) => {
    const r = currentDateAttendance;
    return r[student.id] || r[String(student.id)] || r[student.rollId] || r[String(student.rollId)] || 'Default';
  };

  // Check if all filtered students are currently marked 'Present'
  const allArePresent = filteredStudents.length > 0 && filteredStudents.every(s => getStudentStatus(s) === 'Present');

  const handleMarkAllToggle = async () => {
    const targetStatus = allArePresent ? 'N/A' : 'Present';
    const updatedRecords = { ...(attendanceData[date] || {}) };
    if (alumni) {
      filteredStudents.forEach(person => {
        updatedRecords[person.id] = targetStatus;
        if (person.rollId) updatedRecords[person.rollId] = targetStatus;
      });
      const saved = await markAlumniHifzAttendance(date, updatedRecords);
      if (saved) {
        const response = await axios.get('/api/alumni-hifz-attendance');
        setScopedAttendance(response.data || {});
        showToast(`All filtered alumni marked as ${targetStatus}`);
      }
      return;
    }
    filteredStudents.forEach(s => {
      const currentStatus = getStudentStatus(s);
      const hasLeave = leaves && leaves.some(l =>
        l.status === 'Approved' &&
        (String(l.sId) === String(s.id) || String(l.sId) === String(s.rollId)) &&
        l.start <= date &&
        l.end >= date
      );
      if (currentStatus === 'Leave' || hasLeave) {
        return; // Preserve leave
      }
      updatedRecords[s.id] = targetStatus;
      if (s.rollId) updatedRecords[s.rollId] = targetStatus;
    });

    const saved = await markAllPresentContext(date, updatedRecords, targetType, hifz);
    if (saved) {
      const url = hifz ? '/api/hifz-attendance' : `/api/attendance?scope=${targetType}&classify=${encodeURIComponent(selectedGrade)}`;
      const response = await axios.get(url);
      setScopedAttendance(response.data || {});
      showToast(`All filtered records marked as ${targetStatus} (Leaves preserved)`);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshData();
      const url = hifz ? '/api/hifz-attendance' : `/api/attendance?scope=${targetType}&classify=${encodeURIComponent(selectedGrade)}`;
      const response = await axios.get(url);
      setScopedAttendance(response.data || {});
    } catch (error) {
      showToast(error.response?.data?.error || 'Attendance refresh failed.', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="animate-fade-in max-w-7xl mx-auto min-h-0 pb-12">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-madrasa-blue">{alumni ? 'Alumni Hifz Attendance' : hifz ? 'Hifz Attendance' : currentUser?.role === 'teacher' ? 'Teacher Attendance' : 'Attendance Management'}</h1>
          <p className="text-slate-500 mt-1 text-sm">{alumni ? 'Track Hifz attendance for alumni students only' : currentUser?.role === 'teacher' ? 'View your attendance or mark students in your allotted classes.' : 'Track and manage daily & monthly attendance'}</p>
        </div>
        <div className="flex items-center gap-2 bg-white/60 backdrop-blur-md p-1 rounded-xl border border-madrasa-gold/30 shadow-sm">
          <button
            onClick={() => setAttendanceView('daily')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              attendanceView === 'daily' ? 'bg-madrasa-blue/75 backdrop-blur-md text-madrasa-lightgold shadow-sm ring-1 ring-madrasa-gold/30' : 'text-gray-500 hover:text-madrasa-blue'
            }`}
          >
            Daily View
          </button>
          <button
            onClick={() => setAttendanceView('monthly')}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              attendanceView === 'monthly' ? 'bg-madrasa-blue/75 backdrop-blur-md text-madrasa-lightgold shadow-sm ring-1 ring-madrasa-gold/30' : 'text-gray-500 hover:text-madrasa-blue'
            }`}
          >
            Monthly Grid
          </button>
        </div>
      </div>

      <div className="bg-white/55 backdrop-blur-xl rounded-2xl shadow-xl shadow-madrasa-blue/10 border border-madrasa-gold/30 mb-8 overflow-hidden">
        {!hifz && !alumni && ['admin', 'teacher'].includes(currentUser?.role) && (
          <div className="px-4 sm:px-6 pt-4 flex flex-wrap gap-2" role="tablist" aria-label="Attendance category">
            {(currentUser.role === 'teacher'
              ? [['teachers', 'My Attendance'], ['students', 'Class Attendance']]
              : [['students', 'Students'], ['teachers', 'Teachers'], ['muhaffezin', 'Muhaffiz Kiram']]
            ).map(([value, label]) => (
              <button
                type="button"
                role="tab"
                aria-selected={targetType === value}
                key={value}
                onClick={() => { setTargetType(value); setSelectedGrade('All'); }}
                className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${targetType === value ? 'bg-madrasa-blue/75 backdrop-blur-md text-madrasa-lightgold shadow-md ring-1 ring-madrasa-gold/50' : 'bg-white/40 backdrop-blur-sm text-slate-600 border border-slate-200/70 hover:border-madrasa-gold/50 hover:text-madrasa-blue'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="p-4 sm:p-6 border-b border-madrasa-gold/20 flex flex-wrap items-center justify-between gap-4 bg-white/40">
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            {attendanceView === 'daily' && (
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-gray-700">Date:</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="px-3 py-1.5 border border-madrasa-gold/30 rounded-lg text-sm bg-white/45 backdrop-blur-md shadow-sm cursor-pointer focus:ring-2 focus:ring-madrasa-gold"
                />
              </div>
            )}

            {attendanceView === 'monthly' && (
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-gray-700">Month:</label>
                <input
                  type="month"
                  value={yearMonth}
                  onChange={(e) => setYearMonth(e.target.value)}
                  className="px-3 py-1.5 border border-madrasa-gold/30 rounded-lg text-sm bg-white/45 backdrop-blur-md shadow-sm cursor-pointer focus:ring-2 focus:ring-madrasa-gold"
                />
              </div>
            )}

            {!alumni && !isStudent && targetType === 'students' && (
              <div className="flex items-center gap-2">
                <label className="text-sm font-medium text-gray-700">Classify:</label>
                <CustomDropdown
                  options={gradesList.map(grade => ({ value: grade, label: grade === 'All' ? 'All Classes' : `Class ${grade}` }))}
                  value={selectedGrade}
                  onChange={setSelectedGrade}
                  className="min-w-36"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button type="button" onClick={handleRefresh} disabled={refreshing} className="text-sm bg-white/40 backdrop-blur-md border border-madrasa-gold/30 px-3 py-2 rounded-lg text-madrasa-blue hover:bg-white/65 shadow-sm font-bold disabled:opacity-60">
              <i className={`fa-solid fa-rotate-right mr-2 ${refreshing ? 'animate-spin' : ''}`}></i>{refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
            {canMark && attendanceView === 'daily' && (
              <button
                onClick={handleMarkAllToggle}
                className="text-sm bg-madrasa-blue/75 backdrop-blur-md border border-madrasa-gold/40 px-4 py-2 rounded-lg text-madrasa-lightgold hover:bg-blue-900/85 shadow-sm font-bold flex items-center gap-2 transition-colors cursor-pointer"
              >
                <i className="fa-solid fa-check-double text-green-600"></i>
                {allArePresent ? 'Mark All N/A' : 'Mark All Present'}
              </button>
            )}

            {attendanceView === 'monthly' && !isStudent && !alumni && currentUser?.role === 'admin' && (
              <ExportSelector
                title="Export Attendance"
                types={['attendance', 'hifz-attendance']}
                defaultType={hifz ? 'hifz-attendance' : 'attendance'}
                directMonthly
                month={yearMonth}
                classify={targetType === 'students' ? selectedGrade : 'All'}
              />
            )}
          </div>
        </div>

        {attendanceView === 'daily' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-madrasa-gold/25 text-xs uppercase tracking-wider text-madrasa-blue bg-madrasa-blue/5">
                  <th className="px-4 sm:px-6 py-4 font-medium">{alumni ? 'Alumni' : targetType === 'students' ? 'Student' : targetType === 'teachers' ? 'Teacher' : 'Muhaffiz'}</th>
                  <th className="px-4 sm:px-6 py-4 font-medium hidden sm:table-cell w-28">Class / ID</th>
                  <th className="px-4 sm:px-6 py-4 font-medium text-center w-28">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/80">
                {filteredStudents.length === 0 ? (
                  <tr>
                    <td colSpan="3" className="px-6 py-12 text-center text-sm text-slate-500">
                      {currentUser?.role === 'teacher' && targetType === 'students'
                        ? 'No students are assigned to this class.'
                        : 'No attendance records are available.'}
                    </td>
                  </tr>
                ) : filteredStudents.map((student) => {
                  const currentStatus = getStudentStatus(student);
                  const hifzPhone = String(student.phone || student.contactNos || '').replace(/[^0-9]/g, '');
                  const hifzNotice = `📋 HIFZ ABSENTEE NOTICE\n\nDear Parents,\n\nYour ward, ${student.name}, was marked absent from Hifz attendance on ${date}.\n\nRegards,\nMadrasa Wajihiyah Khachroad`;

                  return (
                    <tr key={student.id} className="hover:bg-madrasa-blue/5 transition-colors">
                      <td className="px-4 sm:px-6 py-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {student.photo ? (
                              <img src={student.photo} alt={student.name} className="w-12 h-12 rounded-full object-cover flex-shrink-0 border border-madrasa-gold/40 shadow-sm" />
                            ) : (
                              <div className="w-12 h-12 rounded-full bg-madrasa-gold/10 flex items-center justify-center text-madrasa-gold font-bold text-base flex-shrink-0 border border-madrasa-gold/20">
                                {student.name.charAt(0)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-bold text-gray-900 text-base">{student.name}</p>
                              <p className="text-base sm:text-lg font-bold text-gray-700" style={{fontFamily:'"Kanz-al-Marjaan", serif'}}>{student.arabicName || '-'}</p>
                              <p className="text-xs text-gray-400">Roll ID: {student.rollId || student.id}</p>
                            </div>
                          </div>

                          {/* Quick Attendance Icon Buttons */}
                          {canMark && (
                            <div className="flex items-center gap-1.5 bg-white/35 backdrop-blur-md p-1.5 rounded-xl border border-madrasa-gold/20 shadow-sm">
                              <button
                                onClick={() => markAttendance(date, student.id, 'Present')}
                                title="Present"
                                className={`w-9 h-9 rounded-lg text-sm font-bold transition-all cursor-pointer flex items-center justify-center ${currentStatus === 'Present' ? 'bg-green-600/80 text-white shadow-sm backdrop-blur-sm' : 'bg-white/45 text-green-700 hover:bg-green-100/60 border border-green-300/60 backdrop-blur-sm'}`}
                              >
                                <i className="fa-solid fa-check"></i>
                              </button>
                              <button
                                onClick={() => markAttendance(date, student.id, 'Absent')}
                                title="Absent"
                                className={`w-9 h-9 rounded-lg text-sm font-bold transition-all cursor-pointer flex items-center justify-center ${currentStatus === 'Absent' ? 'bg-red-600/80 text-white shadow-sm backdrop-blur-sm' : 'bg-white/45 text-red-700 hover:bg-red-100/60 border border-red-300/60 backdrop-blur-sm'}`}
                              >
                                <i className="fa-solid fa-xmark"></i>
                              </button>
                              <button
                                onClick={() => markAttendance(date, student.id, 'Leave')}
                                title="Leave"
                                className={`w-9 h-9 rounded-lg text-sm font-bold transition-all cursor-pointer flex items-center justify-center ${currentStatus === 'Leave' ? 'bg-blue-600/80 text-white shadow-sm backdrop-blur-sm' : 'bg-white/45 text-blue-700 hover:bg-blue-100/60 border border-blue-300/60 backdrop-blur-sm'}`}
                              >
                                <i className="fa-solid fa-plane-departure"></i>
                              </button>
                              <button
                                onClick={() => markAttendance(date, student.id, 'Late')}
                                title="Late"
                                aria-label={`Mark ${student.name} late`}
                                className={`w-9 h-9 rounded-lg text-sm font-bold transition-all cursor-pointer flex items-center justify-center ${currentStatus === 'Late' ? 'bg-amber-600/80 text-white shadow-sm backdrop-blur-sm' : 'bg-white/45 text-amber-800 hover:bg-amber-100/60 border border-amber-300/60 backdrop-blur-sm'}`}
                              >
                                <i className="fa-solid fa-clock"></i>
                              </button>
                              <button
                                onClick={() => markAttendance(date, student.id, 'N/A')}
                                title="N/A"
                                className={`w-9 h-9 rounded-lg text-sm font-bold transition-all cursor-pointer flex items-center justify-center ${currentStatus === 'N/A' ? 'bg-slate-600/80 text-white shadow-sm backdrop-blur-sm' : 'bg-white/45 text-gray-700 hover:bg-slate-100/60 border border-slate-300/60 backdrop-blur-sm'}`}
                              >
                                <i className="fa-solid fa-minus"></i>
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-4 sm:px-6 py-4 hidden sm:table-cell align-middle">
                        <span className="px-3 py-1 bg-madrasa-gold/15 backdrop-blur-sm border border-madrasa-gold/25 text-gray-800 text-xs rounded-full font-bold">
                          {targetType === 'students' ? `Class ${student.grade || '-'}` : student.id}
                        </span>
                      </td>
                      <td className="px-4 sm:px-6 py-4 text-center align-middle">
                        <div className="flex flex-col items-center gap-2">
                          <span className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-block shadow-sm ${
                            currentStatus === 'Present' ? 'bg-green-100/45 backdrop-blur-sm text-green-800 border border-green-300/50' :
                            currentStatus === 'Absent' ? 'bg-red-100/45 backdrop-blur-sm text-red-800 border border-red-300/50' :
                            currentStatus === 'Leave' ? 'bg-blue-100/45 backdrop-blur-sm text-blue-800 border border-blue-300/50' :
                            currentStatus === 'Late' ? 'bg-amber-100/45 backdrop-blur-sm text-amber-800 border border-amber-300/50' :
                            'bg-white/45 backdrop-blur-sm text-gray-700 border border-slate-300/50'
                          }`}>
                            {currentStatus}
                          </span>
                          {currentStatus === 'Absent' && student.phone && student.phone !== '-' && canMark && targetType === 'students' && (
                            <div className="flex items-center gap-1.5 mt-1">
                              <a
                                href={`tel:${student.phone}`}
                                className="p-2 bg-green-600/80 backdrop-blur-sm text-white rounded-lg hover:bg-green-700/90 shadow-sm transition-colors flex items-center justify-center"
                                title="Call Parent"
                              >
                                <i className="fa-solid fa-phone text-sm"></i>
                              </a>
                              <a
                                href={`https://wa.me/91${student.phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`📋 ABSENTEE NOTICE\n\nDear Parents,\n\nYour ward, ${student.name} from ${student.grade ? `Class ${student.grade}` : 'your class'}, was marked absent on ${date} without prior intimation.\n\nPlease note that regular attendance and punctuality are extremely important for your child's educational progress and moral growth.\n\nKindly submit a leave request here: https://kch-connect-0dvm.onrender.com/\n\nKindly ensure your child attends madrasa tomorrow with all pending work completed.\n\nRegards,\nMadrasa Wajihiyah Khachroad`)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-2 bg-emerald-600/80 backdrop-blur-sm text-white rounded-lg hover:bg-emerald-700/90 shadow-sm transition-colors flex items-center justify-center"
                                title="Send WhatsApp Message"
                              >
                                <i className="fa-brands fa-whatsapp text-sm"></i>
                              </a>
                            </div>
                          )}
                          {hifz && currentStatus === 'Absent' && hifzPhone && canMark && (
                            <a
                              href={`https://wa.me/91${hifzPhone}?text=${encodeURIComponent(hifzNotice)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 bg-emerald-600/80 backdrop-blur-sm text-white rounded-lg hover:bg-emerald-700/90 shadow-sm transition-colors"
                              title="Send Hifz absentee notice"
                            >
                              <i className="fa-brands fa-whatsapp"></i>
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto overscroll-x-contain p-6 bg-white" style={{ backgroundImage: 'url(/background.svg)', backgroundRepeat: 'repeat' }}>
            <style>{`
              @media print {
                body { background: white; color: black; }
                @page { size: A4 landscape; margin: 10mm; }
                .no-print { display: none !important; }
                table { width: 100% !important; font-size: 9px !important; border-collapse: collapse !important; }
                th, td { border: 1px solid #333 !important; padding: 2px !important; color: #000 !important; }
              }
            `}</style>
            <table className="w-auto text-center border-collapse text-xs">
              <thead>
                <tr className="bg-madrasa-blue/10 border-b-2 border-madrasa-gold/40">
                  <th className="p-2 border border-madrasa-gold/30 font-bold text-madrasa-blue">Student</th>
                  {Array.from({length: new Date(yearMonth.split('-')[0], yearMonth.split('-')[1], 0).getDate()}, (_, i) => (
                    <th key={i+1} className="p-2 border border-madrasa-gold/30 w-8 font-bold text-madrasa-blue">{i+1}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map(student => {
                  const [year, month] = yearMonth.split('-');
                  const daysInMonth = new Date(year, month, 0).getDate();
                  return (
                    <tr key={student.id} className="hover:bg-madrasa-blue/5">
                      <td className="p-2 border border-madrasa-gold/20 bg-white/20 text-left font-medium whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {student.photo ? (
                            <img src={student.photo} alt={student.name} className="w-7 h-7 rounded-full object-cover" />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-madrasa-gold/10 text-madrasa-gold font-bold text-xs flex items-center justify-center">
                              {student.name.charAt(0)}
                            </div>
                          )}
                          <span>{student.name}</span>
                        </div>
                      </td>
                      {Array.from({length: daysInMonth}, (_, i) => {
                        const day = i + 1;
                        const dayStr = String(day).padStart(2, '0');
                        const dKey = `${year}-${month}-${dayStr}`;
                        const status = (attendanceData[dKey] && (attendanceData[dKey][student.id] || attendanceData[dKey][student.rollId])) || '-';
                        let badgeColor = 'bg-white/20 text-gray-500';
                        if (status === 'Present') badgeColor = 'bg-green-200/45 text-green-900 font-bold';
                        else if (status === 'Absent') badgeColor = 'bg-red-200/45 text-red-900 font-bold';
                        else if (status === 'Leave') badgeColor = 'bg-blue-200/45 text-blue-900 font-bold';
                        else if (status === 'Late') badgeColor = 'bg-amber-200/45 text-amber-900 font-bold';
                        else if (status === 'N/A') badgeColor = 'bg-slate-200/35 text-gray-700';

                        return (
                          <td key={day} className={`p-1 border border-madrasa-gold/15 backdrop-blur-sm ${badgeColor}`}>
                            {status === 'Present' ? 'P' : status === 'Absent' ? 'A' : status === 'Leave' ? 'L' : status === 'Late' ? 'T' : status === 'N/A' ? '-' : '-'}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
