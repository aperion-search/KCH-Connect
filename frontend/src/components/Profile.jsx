import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import axios from 'axios';
import CustomDropdown from './CustomDropdown';

export default function Profile() {
  const { currentUser, students, teachers, muhaffezin, updateStudent, showToast, changePassword } = useApp();
  if (!currentUser) return null;

  const userData = currentUser.role === 'student'
    ? students.find(s => String(s.rollId || s.id) === String(currentUser.studentId || currentUser.id))
    : currentUser.role === 'teacher'
      ? teachers.find(t => t.id === currentUser.id)
      : currentUser.role === 'muhaffez'
        ? muhaffezin.find(item => item.id === currentUser.id)
        : null;
  const studentTeacher = currentUser.role === 'student'
    ? teachers.find(teacher => (teacher.assignedClasses || [teacher.assignedClass]).map(String).includes(String(userData?.grade)))
    : null;

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [hifzStatus, setHifzStatus] = useState(userData?.hifzStatus || '');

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
    if (currentUser.role === 'student' && userData) {
      await updateStudent(userData.id || userData.rollId, {
        ...userData,
        hifzStatus: newStatus
      });
      showToast('Hifz status updated successfully!');
    }
  };

  const handleDeletePhoto = async () => {
    if (currentUser.role === 'student' && userData) {
      await updateStudent(userData.id || userData.rollId, {
        ...userData,
        photo: ''
      });
      showToast('Profile photo removed successfully!');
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

      if (currentUser.role === 'student' && userData) {
        await updateStudent(userData.id || userData.rollId, {
          ...userData,
          photo: photoUrl
        });
        showToast('Profile photo updated successfully!');
      } else {
        showToast('Photo update is available for student accounts', 'info');
      }
    } catch (err) {
      console.error('Photo upload error:', err);
      showToast('Failed to upload profile photo.', 'error');
    }
  };

  return (
    <div className="animate-fade-in max-w-3xl mx-auto pb-12">
      <h1 className="text-3xl font-bold text-gray-900 mb-6">Profile Settings</h1>
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 space-y-6">
        <div className="flex items-center gap-4 pb-6 border-b border-gray-100">
          <div className="relative group cursor-pointer" title="Click to change photo">
            <label className="cursor-pointer block">
              {userData?.photo ? (
                <img src={userData.photo} alt={currentUser.name} className="w-20 h-20 rounded-full object-cover border-2 border-madrasa-gold shadow-md" />
              ) : (
                <div className="w-20 h-20 rounded-full bg-madrasa-gold/20 flex items-center justify-center text-madrasa-gold font-bold text-3xl flex-shrink-0 border-2 border-madrasa-gold shadow-md">
                  {currentUser.name.charAt(0)}
                </div>
              )}
              {currentUser.role === 'student' && (
                <div className="absolute inset-0 bg-black/40 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-white text-xs font-bold">
                  Change
                </div>
              )}
              <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
            </label>
          </div>
          <div>
            <h2 className="text-2xl font-bold text-gray-900">{currentUser.name}</h2>
            <p className="text-sm text-gray-500 capitalize">Role: <span className="font-semibold text-gray-800">{currentUser.role}</span></p>
            {currentUser.role === 'student' && (
              <div className="flex items-center gap-3 mt-1">
                <p className="text-xs text-madrasa-gold font-semibold">Click your photo to update profile picture</p>
                {userData?.photo && (
                  <button
                    onClick={handleDeletePhoto}
                    className="text-xs text-red-600 hover:text-red-700 font-bold underline cursor-pointer"
                  >
                    Remove Photo
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {userData && currentUser.role === 'student' ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div><label className="text-gray-400 block mb-1">ITS ID / Roll ID</label><p className="font-medium text-gray-900">{userData.rollId || userData.id || '-'}</p></div>
              <div><label className="text-gray-400 block mb-1">Grade / Class</label><p className="font-medium text-gray-900">{userData.grade || '-'}</p></div>
              <div><label className="text-gray-400 block mb-1">Division</label><p className="font-medium text-gray-900">{userData.division || '-'}</p></div>
              <div><label className="text-gray-400 block mb-1">Gender</label><p className="font-medium text-gray-900">{userData.gender || '-'}</p></div>
              <div><label className="text-gray-400 block mb-1">Phone / Mobile No.</label><p className="font-medium text-gray-900">{userData.phone || '-'}</p></div>
              <div><label className="text-gray-400 block mb-1">Email</label><p className="font-medium text-gray-900">{userData.email || '-'}</p></div>
              <div><label className="text-gray-400 block mb-1">Date of Birth</label><p className="font-medium text-gray-900">{userData.hdob || '-'}</p></div>
              <div>
                <label className="text-gray-400 block mb-1">Hifz Status (Marhala)</label>
                <CustomDropdown
                  options={['Marhala 1', 'Marhala 2', 'Marhala 3', 'Marhala 4', 'Marhala 5', 'Marhala 6', 'Marhala 7']}
                  value={hifzStatus}
                  onChange={handleUpdateHifz}
                  placeholder="Select Marhala..."
                />
              </div>
              <div className="col-span-full"><label className="text-gray-400 block mb-1">Arabic Name</label><p className="text-xl font-bold text-gray-900" style={{fontFamily:'"Kanz-al-Marjaan", serif'}}>{userData.arabicName || '-'}</p></div>
            </div>

          </div>
        ) : userData ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div><label className="text-gray-400 block mb-1">Email</label><p className="font-medium text-gray-900">{userData.email || '-'}</p></div>
            <div><label className="text-gray-400 block mb-1">Class/Grade</label><p className="font-medium text-gray-900">{userData.grade || userData.assignedClass || '-'}</p></div>
            <div><label className="text-gray-400 block mb-1">Phone</label><p className="font-medium text-gray-900">{userData.phone || '-'}</p></div>
            <div><label className="text-gray-400 block mb-1">Arabic Name</label><p className="font-medium text-gray-900" style={{fontFamily:'"Kanz-al-Marjaan"'}}>{userData.arabicName || '-'}</p></div>
            <div><label className="text-gray-400 block mb-1">DOB</label><p className="font-medium text-gray-900">{userData.hdob || '-'}</p></div>
            <div><label className="text-gray-400 block mb-1">Gender</label><p className="font-medium text-gray-900">{userData.gender || '-'}</p></div>
          </div>
        ) : (
          <p className="text-gray-500 text-sm">No additional profile details found.</p>
        )}
        {currentUser.role === 'student' && (
          <div className="grid gap-3 border-t border-gray-100 pt-5 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">Class teacher</p>
              <p className="mt-1 font-semibold text-slate-900">{studentTeacher?.name || 'Not assigned'}</p>
              <p className="text-sm text-slate-600">{studentTeacher?.phone || 'Contact number unavailable'}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">Muhaffiz</p>
              {muhaffezin.length ? muhaffezin.map(item => (
                <div key={item.id} className="mt-1">
                  <p className="font-semibold text-slate-900">{item.name}</p>
                  <p className="text-sm text-slate-600">{item.phone || 'Contact number unavailable'}</p>
                </div>
              )) : <p className="mt-1 text-sm text-slate-600">Not assigned</p>}
            </div>
          </div>
        )}
        {currentUser.role === 'muhaffez' && (
          <section className="border-t border-gray-100 pt-5">
            <h3 className="font-semibold text-gray-800">Allotted students</h3>
            {students.length ? (
              <ul className="mt-3 divide-y divide-gray-100">
                {students.map(student => (
                  <li key={student.id} className="flex items-center justify-between gap-4 py-3">
                    <span><strong>{student.name}</strong><span className="ml-2 text-xs text-gray-500">ITS {student.rollId}</span></span>
                    <a href={student.phone ? `tel:${student.phone}` : undefined} className="text-sm text-primary-700">{student.phone || 'No contact number'}</a>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-gray-500">No students are currently allotted.</p>}
          </section>
        )}
        <div className="pt-6 border-t border-gray-100">
          <h3 className="text-lg font-semibold text-gray-800 mb-2">Change Password</h3>
          <p className="text-sm text-gray-500 mb-4">Include uppercase and lowercase letters, a number, and a symbol. Spaces are not allowed.</p>
          <form onSubmit={handleUpdatePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="password"
              required
              autoComplete="current-password"
              placeholder="Current password"
              value={currentPassword}
              onChange={event => setCurrentPassword(event.target.value)}
              className="px-4 py-2 border border-gray-200 rounded-lg text-sm"
            />
            <input
              type="password"
              required
              autoComplete="new-password"
              placeholder="New password"
              value={newPassword}
              onChange={event => setNewPassword(event.target.value)}
              className="px-4 py-2 border border-gray-200 rounded-lg text-sm"
            />
            <button type="submit" className="px-5 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 font-medium text-sm">
              Update Password
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
