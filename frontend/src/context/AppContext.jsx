import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import axios from 'axios';
import { Capacitor } from '@capacitor/core';

if (Capacitor.isNativePlatform()) {
  axios.defaults.baseURL = import.meta.env.VITE_API_BASE_URL || 'https://kch-connect-0dvm.onrender.com';
}

axios.interceptors.request.use(config => {
  const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

const AppContext = createContext();

export const AppProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [students, setStudents] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [muhaffezin, setMuhaffezin] = useState([]);
  const [alumni, setAlumni] = useState([]);
  const [attendance, setAttendance] = useState({});
  const [hifzAttendance, setHifzAttendance] = useState({});
  const [alumniHifzAttendance, setAlumniHifzAttendance] = useState({});
  const [leaves, setLeaves] = useState([]);
  const [gallery, setGallery] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState([]);
  const [syncStatus, setSyncStatus] = useState('Checking Data...');

  const currentDate = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const showToast = (message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3000);
  };

  const showCloudSyncResult = (recordType, action, synced) => {
    const message = synced === false
      ? `${recordType} ${action}, but cloud sync failed. Tap Sync to retry.`
      : `${recordType} ${action}.`;
    showToast(message, synced === false ? 'error' : 'success');
  };

  const fetchData = async (role = currentUser?.role) => {
    try {
      setSyncStatus('Syncing...');
      const [studRes, teachRes, muhaffezRes, alumniRes, attRes, hifzAttRes, alumniHifzRes, leaveRes, galRes] = await Promise.all([
        axios.get('/api/students'),
        axios.get('/api/teachers'),
        axios.get('/api/muhaffezin'),
        axios.get('/api/alumni'),
        axios.get('/api/attendance'),
        role === 'teacher' ? Promise.resolve({ data: {} }) : axios.get('/api/hifz-attendance'),
        ['teacher'].includes(role) ? Promise.resolve({ data: {} }) : axios.get('/api/alumni-hifz-attendance'),
        axios.get('/api/leaves'),
        axios.get('/api/gallery')
      ]);

      setStudents(studRes.data || []);
      setTeachers(teachRes.data || []);
      setMuhaffezin(muhaffezRes.data || []);
      setAlumni(alumniRes.data || []);
      setAttendance(attRes.data || {});
      setHifzAttendance(hifzAttRes.data || {});
      setAlumniHifzAttendance(alumniHifzRes.data || {});
      setLeaves(leaveRes.data || []);
      setGallery(galRes.data || []);
      setSyncStatus('Synced');
      return true;
    } catch (err) {
      console.error('Failed to fetch data:', err);
      const endpoint = err.config?.url;
      const status = err.response?.status;
      const errorDetail = endpoint
        ? `${endpoint}${status ? ` (HTTP ${status})` : ' (network error)'}`
        : 'Failed to load records from backend';
      setSyncStatus(endpoint ? `Sync Error: ${errorDetail}` : 'Offline / Sync Error');
      showToast(`Sync failed: ${errorDetail}.`, 'error');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (id, pass, remember = false) => {
    try {
      const response = await axios.post('/api/auth/login', { id: id.trim(), password: pass });
      sessionStorage.removeItem('auth_token');
      localStorage.removeItem('auth_token');
      (remember ? localStorage : sessionStorage).setItem('auth_token', response.data.token);
      localStorage.removeItem('saved_login_id');
      localStorage.removeItem('saved_login_pass');
      setCurrentUser(response.data.user);
      showToast(`Welcome, ${response.data.user.name}!`);
      await fetchData(response.data.user.role);
      return true;
    } catch (error) {
      const message = error.response?.data?.error ||
        (error.request
          ? 'Unable to reach the server. Check your internet connection and try again.'
          : 'Unable to sign in. Please try again.');
      showToast(message, 'error');
      return false;
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('saved_login_id');
    localStorage.removeItem('saved_login_pass');
    localStorage.removeItem('auth_token');
    sessionStorage.removeItem('auth_token');
    setCurrentUser(null);
    setActiveTab('dashboard');
    showToast('Logged out successfully.', 'info');
  };

  useEffect(() => {
    localStorage.removeItem('saved_login_id');
    localStorage.removeItem('saved_login_pass');
    const token = sessionStorage.getItem('auth_token') || localStorage.getItem('auth_token');
    if (!token) {
      setLoading(false);
      return;
    }
    axios.get('/api/auth/me')
      .then(response => {
        setCurrentUser(response.data);
        return fetchData(response.data.role);
      })
      .catch(() => {
        handleLogout();
        setLoading(false);
      });
  }, []);

  const refreshData = async () => {
    setLoading(true);
    try {
      await axios.post('/api/refresh');
      return await fetchData();
    } catch (error) {
      setLoading(false);
      showToast(error.response?.data?.error || 'Backend refresh failed.', 'error');
      return false;
    }
  };

  const changePassword = async (currentPassword, newPassword) => {
    try {
      await axios.post('/api/auth/password', { currentPassword, newPassword });
      showToast('Password changed. Please sign in again.');
      handleLogout();
      return true;
    } catch (error) {
      showToast(error.response?.data?.error || 'Password update failed.', 'error');
      return false;
    }
  };

  const managePassword = async (role, id, password, resetToDefault = false) => {
    try {
      await axios.post(`/api/admin/passwords/${role}/${encodeURIComponent(id)}`, { password, resetToDefault });
      showToast(resetToDefault ? 'Password reset to the configured default.' : 'Password updated.');
      return true;
    } catch (error) {
      showToast(error.response?.data?.error || 'Password update failed.', 'error');
      return false;
    }
  };

  // Mark single attendance
  const markAttendance = async (date, studentId, status, targetType = 'students', hifz = false) => {
    try {
      const current = hifz ? hifzAttendance : attendance;
      const updatedDateAttendance = { ...(current[date] || {}), [studentId]: status };
      const newAttendance = { ...current, [date]: updatedDateAttendance };
      await axios.post(hifz ? '/api/hifz-attendance' : '/api/attendance', {
        date,
        records: { [studentId]: status },
        targetType
      });
      if (hifz) setHifzAttendance(newAttendance);
      else setAttendance(newAttendance);
      showToast(`Marked ${status}`);
      return true;
    } catch (e) {
      showToast(e.response?.data?.error || 'Error saving attendance', 'error');
      return false;
    }
  };

  // Mark all present
  const markAlumniHifzAttendance = async (date, records) => {
    try {
      await axios.post('/api/alumni-hifz-attendance', { date, records });
      setAlumniHifzAttendance(prev => ({
        ...prev,
        [date]: { ...(prev[date] || {}), ...records }
      }));
      showToast('Alumni Hifz attendance updated.');
      return true;
    } catch (error) {
      showToast(error.response?.data?.error || 'Failed to save alumni attendance.', 'error');
      return false;
    }
  };

  const markAllPresent = async (date, updates, targetType = 'students', hifz = false) => {
    try {
      const current = hifz ? hifzAttendance : attendance;
      const updatedDateAttendance = { ...(current[date] || {}), ...updates };
      await axios.post(hifz ? '/api/hifz-attendance' : '/api/attendance', {
        date,
        records: updates,
        targetType
      });
      const next = { ...current, [date]: updatedDateAttendance };
      if (hifz) setHifzAttendance(next);
      else setAttendance(next);
      showToast('All students marked Present');
      return true;
    } catch (e) {
      showToast(e.response?.data?.error || 'Error saving attendance', 'error');
      return false;
    }
  };

  // Submit Leave
  const submitLeave = async (leaveData) => {
    try {
      const res = await axios.post('/api/leaves', leaveData);
      setLeaves(prev => [...prev, res.data.leave]);
      showToast('Leave submitted successfully!');
    } catch (e) {
      showToast('Failed to submit leave', 'error');
    }
  };

  // Sorting helper for students by class (9,8,7,6,5,4,3,2,1,atfaal) and gender (Male then Female)
  const gradeOrder = { '9': 1, '8': 2, '7': 3, '6': 4, '5': 5, '4': 6, '3': 7, '2': 8, '1': 9, 'ATFAAL': 10 };
  const sortStudents = (list) => {
    if (!Array.isArray(list)) return [];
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
  };

  const updateLeaveStatus = async (id, status, rejReason = '') => {
    try {
      const res = await axios.put(`/api/leaves/${id}`, { status, rejReason });
      setLeaves(prev => prev.map(l => l.id === id ? res.data.leave : l));
      await fetchData();
      showToast(`Leave status updated to ${status}`);
      return true;
    } catch (e) {
      showToast(e.response?.data?.error || 'Failed to update leave status', 'error');
      return false;
    }
  };

  const deleteLeave = async (id) => {
    try {
      await axios.delete(`/api/leaves/${id}`);
      setLeaves(prev => prev.filter(l => l.id !== id));
      showToast('Leave request deleted!');
    } catch (e) {
      showToast('Failed to delete leave', 'error');
    }
  };

  // CRUD for Students
  const addStudent = async (student) => {
    try {
      const res = await axios.post('/api/students', student);
      setStudents(prev => [...prev, res.data.student]);
      showToast('Student added successfully!');
      return true;
    } catch (e) {
      showToast(e.response?.data?.error || 'Failed to add student', 'error');
      return false;
    }
  };

  const updateStudent = async (id, updated) => {
    try {
      const res = await axios.put(`/api/students/${id}`, updated);
      setStudents(prev => prev.map(s => (String(s.id) === String(id) || String(s.rollId) === String(id)) ? res.data.student : s));
      showToast('Student updated!');
      return true;
    } catch (e) {
      showToast(e.response?.data?.error || 'Failed to update student', 'error');
      return false;
    }
  };

  const deleteStudent = async (id) => {
    try {
      await axios.delete(`/api/students/${encodeURIComponent(id)}`);
      setStudents(prev => prev.filter(s => String(s.id) !== String(id) && String(s.rollId) !== String(id)));
      showToast('Student removed!');
      return true;
    } catch (e) {
      showToast(e.response?.data?.error || 'Failed to remove student', 'error');
      return false;
    }
  };

  // CRUD for Teachers
  const addTeacher = async (teacher) => {
    try {
      const res = await axios.post('/api/teachers', teacher);
      setTeachers(prev => [...prev, res.data.teacher]);
      showCloudSyncResult('Teacher', 'added', res.data.synced);
      return true;
    } catch (e) {
      showToast(e.response?.data?.error || 'Failed to add teacher', 'error');
      return false;
    }
  };

  const updateTeacher = async (id, updated) => {
    try {
      const res = await axios.put(`/api/teachers/${id}`, updated);
      setTeachers(prev => prev.map(t => String(t.id) === String(id) ? res.data.teacher : t));
      showCloudSyncResult('Teacher', 'updated', res.data.synced);
      return true;
    } catch (e) {
      showToast(e.response?.data?.error || 'Failed to update teacher', 'error');
      return false;
    }
  };

  const deleteTeacher = async (id) => {
    try {
      const res = await axios.delete(`/api/teachers/${id}`);
      setTeachers(prev => prev.filter(t => String(t.id) !== String(id)));
      showCloudSyncResult('Teacher', 'removed', res.data.synced);
      return true;
    } catch (e) {
      showToast(e.response?.data?.error || 'Failed to remove teacher', 'error');
      return false;
    }
  };

  const addMuhaffez = async (muhaffez) => {
    try {
      const response = await axios.post('/api/muhaffezin', muhaffez);
      setMuhaffezin(prev => [...prev, response.data.muhaffez]);
      showCloudSyncResult('Muhaffiz', 'added', response.data.synced);
      return true;
    } catch (error) {
      showToast(error.response?.data?.error || 'Failed to add Muhaffiz.', 'error');
      return false;
    }
  };

  const updateMuhaffez = async (id, updated) => {
    try {
      const response = await axios.put(`/api/muhaffezin/${encodeURIComponent(id)}`, updated);
      setMuhaffezin(prev => prev.map(item => String(item.id) === String(id) ? response.data.muhaffez : item));
      showCloudSyncResult('Muhaffiz', 'updated', response.data.synced);
      return true;
    } catch (error) {
      showToast(error.response?.data?.error || 'Failed to update Muhaffiz.', 'error');
      return false;
    }
  };

  const deleteMuhaffez = async (id) => {
    try {
      const response = await axios.delete(`/api/muhaffezin/${encodeURIComponent(id)}`);
      setMuhaffezin(prev => prev.filter(item => String(item.id) !== String(id)));
      showCloudSyncResult('Muhaffiz', 'removed', response.data.synced);
      return true;
    } catch (error) {
      showToast(error.response?.data?.error || 'Failed to remove Muhaffiz.', 'error');
      return false;
    }
  };

  const addAlumni = async (person) => {
    try {
      const response = await axios.post('/api/alumni', person);
      setAlumni(prev => [...prev, response.data.alumni]);
      showCloudSyncResult('Alumni', 'added', true);
      return true;
    } catch (error) {
      showToast(error.response?.data?.error || 'Failed to add alumni.', 'error');
      return false;
    }
  };

  const updateAlumni = async (id, updated) => {
    try {
      const response = await axios.put(`/api/alumni/${encodeURIComponent(id)}`, updated);
      setAlumni(prev => prev.map(person =>
        String(person.id) === String(id) || String(person.rollId) === String(id)
          ? response.data.alumni
          : person
      ));
      showToast('Alumni updated!');
      return true;
    } catch (error) {
      showToast(error.response?.data?.error || 'Failed to update alumni.', 'error');
      return false;
    }
  };

  const deleteAlumni = async (id) => {
    try {
      await axios.delete(`/api/alumni/${encodeURIComponent(id)}`);
      setAlumni(prev => prev.filter(person =>
        String(person.id) !== String(id) && String(person.rollId) !== String(id)
      ));
      showToast('Alumni removed!');
      return true;
    } catch (error) {
      showToast(error.response?.data?.error || 'Failed to remove alumni.', 'error');
      return false;
    }
  };

  const saveGallery = async (updatedFolders) => {
    try {
      setGallery(updatedFolders);
      await axios.post('/api/gallery', { folders: updatedFolders });
    } catch (e) {
      showToast('Error saving gallery', 'error');
    }
  };

  // Compute visible students based on role
  const visibleAlumni = useMemo(() => {
    if (!currentUser) return [];
    if (currentUser.role === 'admin') return alumni;
    if (currentUser.role === 'alumni') {
      return alumni.filter(person =>
        String(person.rollId || person.id) === String(currentUser.studentId || currentUser.id)
      );
    }
    if (currentUser.role === 'muhaffez') {
      const muhaffez = muhaffezin.find(item => String(item.id) === String(currentUser.id));
      const ids = new Set((muhaffez?.alumniIds || []).map(value => String(value ?? '').trim()));
      return alumni.filter(person =>
        ids.has(String(person.id ?? '').trim()) || ids.has(String(person.rollId ?? '').trim())
      );
    }
    return [];
  }, [currentUser, alumni, muhaffezin]);
  const getVisibleAlumni = useCallback(() => visibleAlumni, [visibleAlumni]);

  const visibleStudents = useMemo(() => {
    if (!currentUser) return [];
    let list = [];
    if (currentUser.role === 'admin') list = students;
    else if (currentUser.role === 'teacher') {
      const teacher = teachers.find(t => String(t.id) === String(currentUser.id));
      const assignedClasses = Array.isArray(teacher?.assignedClasses)
        ? teacher.assignedClasses
        : [teacher?.assignedClass].filter(Boolean);
      const classes = assignedClasses.map(String);
      list = classes.length ? students.filter(s => classes.includes(String(s.grade))) : students;
    } else if (currentUser.role === 'student') {
      list = students.filter(s => String(s.rollId || s.id) === String(currentUser.studentId || currentUser.id));
    } else if (currentUser.role === 'muhaffez') {
      const muhaffez = muhaffezin.find(item => String(item.id) === String(currentUser.id));
      const ids = new Set((muhaffez?.studentIds || []).map(value => String(value ?? '').trim()));
      list = students.filter(student =>
        ids.has(String(student.id ?? '').trim()) || ids.has(String(student.rollId ?? '').trim())
      );
    }
    return sortStudents(list);
  }, [currentUser, students, teachers, muhaffezin]);
  const getVisibleStudents = useCallback(() => visibleStudents, [visibleStudents]);

  return (
    <AppContext.Provider value={{
      currentUser,
      activeTab,
      setActiveTab,
      students,
      teachers,
      muhaffezin,
      alumni,
      attendance,
      hifzAttendance,
      alumniHifzAttendance,
      leaves,
      gallery,
      loading,
      syncStatus,
      currentDate,
      toasts,
      showToast,
      handleLogin,
      handleLogout,
      refreshData,
      reloadData: fetchData,
      changePassword,
      managePassword,
      markAttendance,
      markAllPresent,
      markAlumniHifzAttendance,
      submitLeave,
      updateLeaveStatus,
      deleteLeave,
      saveGallery,
      addStudent,
      updateStudent,
      deleteStudent,
      addTeacher,
      updateTeacher,
      deleteTeacher,
      addMuhaffez,
      updateMuhaffez,
      deleteMuhaffez,
      addAlumni,
      updateAlumni,
      deleteAlumni,
      getVisibleStudents,
      getVisibleAlumni
    }}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => useContext(AppContext);
