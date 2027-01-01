import React, { useState, useMemo, useRef, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../context/AppContext';
import axios from 'axios';
import CustomDropdown from './CustomDropdown';
import ExportSelector from './ExportSelector';

function strongPassword(password) {
  return /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9]/.test(password) &&
    !/\s/.test(password);
}

export default function Management() {
  const {
    students,
    teachers,
    showToast,
    addStudent,
    updateStudent,
    deleteStudent,
    addTeacher,
    updateTeacher,
    deleteTeacher,
    muhaffezin,
    alumni,
    addMuhaffez,
    updateMuhaffez,
    deleteMuhaffez,
    addAlumni,
    updateAlumni,
    deleteAlumni,
    managePassword,
    reloadData
  } = useApp();

  const [activeTab, setActiveTab] = useState('students');
  const [isEditing, setIsEditing] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [muhaffezForm, setMuhaffezForm] = useState({ id: '', name: '', phone: '', studentIds: [], alumniIds: [] });
  const [muhaffezStudentSearch, setMuhaffezStudentSearch] = useState('');
  const [alumniForm, setAlumniForm] = useState({ name: '', rollId: '', phone: '', email: '', gender: '', hifzStatus: '', arabicName: '', hdob: '', password: '', photo: '' });
  const [importType, setImportType] = useState('students');
  const [passwordDialog, setPasswordDialog] = useState(null);
  const [managedPassword, setManagedPassword] = useState('');
  const [savingManagedPassword, setSavingManagedPassword] = useState(false);

  const gradeOrder = { '9': 1, '8': 2, '7': 3, '6': 4, '5': 5, '4': 6, '3': 7, '2': 8, '1': 9, 'ATFAAL': 10 };
  const sortedStudents = useMemo(() => {
    return [...students].sort((a, b) => {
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
  }, [students]);

  const filteredStudents = useMemo(() => {
    let list = sortedStudents;
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      list = list.filter(s =>
        (s.name && s.name.toLowerCase().includes(term)) ||
        (s.rollId && s.rollId.toLowerCase().includes(term)) ||
        (s.grade && s.grade.toLowerCase().includes(term)) ||
        (s.phone && s.phone.includes(term)) ||
        (s.hifzStatus && s.hifzStatus.toLowerCase().includes(term))
      );
    }
    return list;
  }, [sortedStudents, searchTerm]);

  const filteredTeachers = useMemo(() => {
    let list = teachers;
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      list = list.filter(t =>
        (t.name && t.name.toLowerCase().includes(term)) ||
        (t.id && t.id.toLowerCase().includes(term)) ||
        (t.assignedClasses && t.assignedClasses.some(c => String(c).toLowerCase().includes(term))) ||
        (t.assignedClass && String(t.assignedClass).toLowerCase().includes(term))
      );
    }
    return list;
  }, [teachers, searchTerm]);

  const filteredAlumni = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return alumni.filter(item => !term || [item.id, item.rollId, item.name, item.phone, item.email, item.hifzStatus]
      .some(value => String(value || '').toLowerCase().includes(term)));
  }, [alumni, searchTerm]);

  const filteredMuhaffezin = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return muhaffezin.filter(item => !term || [item.id, item.name, item.phone, ...(item.studentIds || [])].some(value => String(value || '').toLowerCase().includes(term)));
  }, [muhaffezin, searchTerm]);

  const validMuhaffezStudentIds = useMemo(() => new Set(
    students.flatMap(student => [student.id, student.rollId])
      .map(value => String(value ?? '').trim())
      .filter(Boolean)
  ), [students]);
  const unmatchedMuhaffezStudentIds = muhaffezForm.studentIds.filter(id => !validMuhaffezStudentIds.has(String(id).trim()));
  const filteredMuhaffezStudents = useMemo(() => {
    const term = muhaffezStudentSearch.trim().toLowerCase();
    return sortedStudents.filter(student => !term || [
      student.name,
      student.rollId,
      student.id,
      student.grade
    ].some(value => String(value ?? '').toLowerCase().includes(term)));
  }, [sortedStudents, muhaffezStudentSearch]);

  // Student Management State
  const [studentForm, setStudentForm] = useState({
    name: '',
    rollId: '',
    grade: '',
    division: '',
    phone: '',
    gender: '',
    email: '',
    contactNos: '',
    arabicName: '',
    hdob: '',
    hifzStatus: '',
    password: '',
    photo: ''
  });

  const [selectedStudentForDetails, setSelectedStudentForDetails] = useState(null);
  const [studentDetailsPosition, setStudentDetailsPosition] = useState(null);
  const studentDetailsPanelRef = useRef(null);
  const studentDetailsAnchorRef = useRef(null);
  const [hoverStudentPreview, setHoverStudentPreview] = useState(null);
  const [hoverStudentPosition, setHoverStudentPosition] = useState(null);
  const hoverStudentAnchorRef = useRef(null);
  const hoverCloseTimeout = useRef(null);
  const [isModalEditOpen, setIsModalEditOpen] = useState(false);

  const positionStudentDetails = () => {
    const anchor = studentDetailsAnchorRef.current;
    const panel = studentDetailsPanelRef.current;
    if (!anchor || !panel) return;
    const anchorRect = anchor.getBoundingClientRect();
    const panelHeight = panel.scrollHeight;
    const availableHeight = Math.max(1, Math.min(panelHeight, anchorRect.top - 24));
    const width = Math.min(512, window.innerWidth - 32);
    setStudentDetailsPosition({
      top: Math.max(8, anchorRect.top - availableHeight - 8),
      left: Math.max(16, Math.min(anchorRect.left, window.innerWidth - width - 16)),
      maxHeight: availableHeight
    });
  };

  useLayoutEffect(() => {
    if (!selectedStudentForDetails) return undefined;
    positionStudentDetails();
    window.addEventListener('resize', positionStudentDetails);
    window.addEventListener('scroll', positionStudentDetails, true);
    return () => {
      window.removeEventListener('resize', positionStudentDetails);
      window.removeEventListener('scroll', positionStudentDetails, true);
    };
  }, [selectedStudentForDetails]);

  const openStudentDetails = (event, student, anchor = event.currentTarget) => {
    studentDetailsAnchorRef.current = anchor;
    setStudentDetailsPosition(null);
    setHoverStudentPreview(null);
    setSelectedStudentForDetails(student);
  };

  const showStudentPreview = (event, student) => {
    window.clearTimeout(hoverCloseTimeout.current);
    const rect = event.currentTarget.getBoundingClientRect();
    hoverStudentAnchorRef.current = event.currentTarget;
    const width = Math.min(320, window.innerWidth - 16);
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
    const belowFits = window.innerHeight - rect.bottom > 250;
    setHoverStudentPosition({ left, top: belowFits ? rect.bottom + 8 : Math.max(8, rect.top - 250), width });
    setHoverStudentPreview(student);
  };

  const hideStudentPreview = () => {
    window.clearTimeout(hoverCloseTimeout.current);
    hoverCloseTimeout.current = window.setTimeout(() => {
      setHoverStudentPreview(null);
      setHoverStudentPosition(null);
    }, 160);
  };

  // Teacher Management State
  const [teacherForm, setTeacherForm] = useState({
    id: '',
    name: '',
    phone: '',
    email: '',
    assignedClasses: [],
    password: ''
  });

  // Helper functions
  const resetStudentForm = () => {
    setStudentForm({
      name: '',
      rollId: '',
      grade: '',
      division: '',
      phone: '',
      gender: '',
      email: '',
      contactNos: '',
      arabicName: '',
      hdob: '',
      hifzStatus: '',
      password: '',
      photo: ''
    });
    setIsEditing(false);
    setEditingItem(null);
    setIsModalEditOpen(false);
  };

  const resetTeacherForm = () => {
    setTeacherForm({ id: '', name: '', phone: '', email: '', assignedClasses: [], password: '' });
    setIsEditing(false);
    setEditingItem(null);
  };

  const resetMuhaffezForm = () => {
    setMuhaffezForm({ id: '', name: '', phone: '', studentIds: [], alumniIds: [] });
    setMuhaffezStudentSearch('');
    setIsEditing(false);
    setEditingItem(null);
  };

  const resetAlumniForm = () => {
    setAlumniForm({ name: '', rollId: '', phone: '', email: '', gender: '', hifzStatus: '', arabicName: '', hdob: '', password: '', photo: '' });
    setIsEditing(false);
    setEditingItem(null);
  };

  const handleAlumniSubmit = async event => {
    event.preventDefault();
    if (!alumniForm.name || !alumniForm.rollId) {
      showToast('Alumni name and ID are required.', 'error');
      return;
    }
    if (!isEditing && !alumniForm.password) {
      showToast('Enter an initial password for the alumni account.', 'error');
      return;
    }
    const targetId = editingItem?.rollId || editingItem?.id || alumniForm.rollId;
    const payload = { ...alumniForm, id: targetId, rollId: alumniForm.rollId };
    delete payload.password;
    if (!isEditing) payload.initialPassword = alumniForm.password;
    const saved = isEditing
      ? await updateAlumni(targetId, payload)
      : await addAlumni(payload);
    if (saved) resetAlumniForm();
  };

  const handleAlumniEdit = person => {
    setAlumniForm({
      name: person.name || '',
      rollId: person.rollId || person.id || '',
      phone: person.phone || '',
      email: person.email || '',
      gender: person.gender || '',
      hifzStatus: person.hifzStatus || '',
      arabicName: person.arabicName || '',
      hdob: person.hdob || '',
      password: '',
      photo: person.photo || ''
    });
    setEditingItem(person);
    setIsEditing(true);
  };

  const handleAlumniDelete = async id => {
    if (deleteConfirm === id) {
      await deleteAlumni(id);
      setDeleteConfirm(null);
    } else {
      setDeleteConfirm(id);
      setTimeout(() => setDeleteConfirm(null), 3000);
    }
  };

  const handleMuhaffezSubmit = async (event) => {
    event.preventDefault();
    const ids = [...new Set(muhaffezForm.studentIds.map(value => String(value).trim()).filter(Boolean))];
    const alumniIds = [...new Set((muhaffezForm.alumniIds || []).map(value => String(value).trim()).filter(Boolean))];
    const payload = { ...muhaffezForm, studentIds: ids, alumniIds };
    const saved = isEditing
      ? await updateMuhaffez(editingItem.id, payload)
      : await addMuhaffez(payload);
    if (saved) resetMuhaffezForm();
  };

  const handlePasswordReset = async (role, id) => {
    if (!window.confirm(`Reset ${role} ${id} to the configured default password?`)) return;
    await managePassword(role, id, '', true);
  };

  const handleManagedPasswordSubmit = async event => {
    event.preventDefault();
    if (!passwordDialog || !strongPassword(managedPassword)) {
      showToast('Include uppercase and lowercase letters, a number, and a symbol; do not include spaces.', 'error');
      return;
    }

    setSavingManagedPassword(true);
    try {
      const saved = await managePassword(passwordDialog.role, passwordDialog.id, managedPassword, false);
      if (saved) {
        setPasswordDialog(null);
        setManagedPassword('');
      }
    } finally {
      setSavingManagedPassword(false);
    }
  };

  const openPasswordDialog = (role, id) => {
    setManagedPassword('');
    setPasswordDialog({ role, id });
  };

  const handleManagementSectionChange = section => {
    setActiveTab(section);
    setSearchTerm('');
    if (section === 'students') resetStudentForm();
    else if (section === 'teachers') resetTeacherForm();
    else if (section === 'muhaffezin') resetMuhaffezForm();
    else resetAlumniForm();
  };

  const handleImportFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const reader = new FileReader();
      const dataUrl = await new Promise((resolve, reject) => {
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await axios.post(`/api/import/${importType}`, { filename: file.name, content: String(dataUrl).split(',')[1] });
      showToast(`${importType} imported successfully.`);
      await reloadData();
    } catch (error) {
      showToast(error.response?.data?.error || 'Import failed.', 'error');
    } finally {
      event.target.value = '';
    }
  };

  // Student CRUD operations
  const handleStudentSubmit = async (e) => {
    e.preventDefault();

    if (!studentForm.name || !studentForm.rollId) {
      showToast('Name and Roll/ITS ID are required.', 'error');
      return;
    }
    if (!isEditing && !studentForm.password) {
      showToast('Enter an initial password for the student.', 'error');
      return;
    }

    const targetId = editingItem?.id || editingItem?.rollId || studentForm.rollId;

    const studentData = {
      ...studentForm,
      id: targetId,
      rollId: studentForm.rollId
    };
    delete studentData.password;
    if (!isEditing) studentData.initialPassword = studentForm.password;

    const saved = isEditing
      ? await updateStudent(targetId, studentData)
      : await addStudent(studentData);
    if (!saved) return;

    resetStudentForm();
    setIsModalEditOpen(false);
  };

  const handleStudentPhotoUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const reader = new FileReader();
      const base64Data = await new Promise((resolve, reject) => {
        reader.onload = (event) => resolve(event.target.result);
        reader.onerror = (error) => reject(error);
        reader.readAsDataURL(file);
      });

      const res = await axios.post('/api/upload', {
        image: base64Data,
        filename: file.name
      });
      setStudentForm(prev => ({ ...prev, photo: res.data.url }));
      showToast('Photo uploaded successfully!');
    } catch (err) {
      showToast('Failed to upload photo.', 'error');
    }
  };

  const handleStudentEdit = (student) => {
    setStudentForm({
      name: student.name || '',
      rollId: student.rollId || '',
      grade: student.grade || '',
      division: student.division || '',
      phone: student.phone || '',
      gender: student.gender || '',
      email: student.email || '',
      contactNos: student.contactNos || '',
      arabicName: student.arabicName || '',
      hdob: student.hdob || '',
      hifzStatus: student.hifzStatus || '',
      password: '',
      photo: student.photo || ''
    });
    setEditingItem(student);
    setIsEditing(true);
    setIsModalEditOpen(true);
  };

  const handleResetPassword = async (student) => handlePasswordReset('student', student.rollId || student.id);

  const handleStudentDelete = async (id) => {
    if (deleteConfirm === id) {
      await deleteStudent(id);
      setDeleteConfirm(null);
    } else {
      setDeleteConfirm(id);
      setTimeout(() => setDeleteConfirm(null), 3000);
    }
  };

  // Teacher CRUD operations
  const handleTeacherSubmit = async (e) => {
    e.preventDefault();

    if (!teacherForm.name || !teacherForm.id) {
      showToast('Teacher Name and ID are required.', 'error');
      return;
    }
    if (!isEditing && !teacherForm.password) {
      showToast('Enter an initial password for the teacher.', 'error');
      return;
    }

    const { password, ...teacherFields } = teacherForm;
    const teacherData = {
      ...teacherFields,
      assignedClasses: teacherForm.assignedClasses || []
    };
    if (!isEditing) teacherData.initialPassword = password;

    const saved = isEditing && activeTab === 'teachers'
      ? await updateTeacher(editingItem.id || teacherForm.id, teacherData)
      : await addTeacher(teacherData);
    if (saved) resetTeacherForm();
  };

  const handleTeacherEdit = (teacher) => {
    setTeacherForm({
      ...teacher,
      phone: teacher.phone || '',
      email: teacher.email || '',
      assignedClasses: teacher.assignedClasses || (teacher.assignedClass ? [teacher.assignedClass] : []),
      password: ''
    });
    setEditingItem(teacher);
    setIsEditing(true);
    const appScroll = document.getElementById('app-scroll');
    appScroll?.scrollTo({ top: appScroll.scrollHeight, behavior: 'smooth' });
  };

  const handleTeacherDelete = async (id) => {
    if (deleteConfirm === id) {
      await deleteTeacher(id);
      setDeleteConfirm(null);
    } else {
      setDeleteConfirm(id);
      setTimeout(() => setDeleteConfirm(null), 3000);
    }
  };

  // Render forms based on active tab
  const renderForm = () => {
    if (activeTab === 'students') {
      return (
        <form onSubmit={handleStudentSubmit} className="space-y-4">
          <div className="flex items-center gap-4 mb-4">
            {studentForm.photo ? (
              <div className="relative group">
                <img src={studentForm.photo} alt="Student" className="w-16 h-16 rounded-full object-cover border border-madrasa-gold shadow" />
                <button
                  type="button"
                  onClick={() => setStudentForm(prev => ({ ...prev, photo: '' }))}
                  className="absolute -top-1 -right-1 bg-red-600 text-white w-6 h-6 rounded-full flex items-center justify-center text-xs hover:bg-red-700 shadow"
                  title="Remove photo"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
            ) : (
              <div className="w-16 h-16 rounded-full bg-madrasa-gold/20 flex items-center justify-center text-madrasa-gold font-bold text-xl border border-madrasa-gold shadow">
                {studentForm.name ? studentForm.name.charAt(0) : 'S'}
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Student Photo</label>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleStudentPhotoUpload}
                  className="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100 cursor-pointer"
                />
                {studentForm.photo && (
                  <button
                    type="button"
                    onClick={() => setStudentForm(prev => ({ ...prev, photo: '' }))}
                    className="px-2.5 py-1 bg-red-50 text-red-600 text-xs font-bold rounded-lg hover:bg-red-100 transition"
                  >
                    Delete Photo
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Student Name *</label>
              <input
                type="text"
                required
                value={studentForm.name}
                onChange={(e) => setStudentForm({...studentForm, name: e.target.value})}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Roll/ITS ID *</label>
              <input
                type="text"
                required
                value={studentForm.rollId}
                onChange={(e) => setStudentForm({...studentForm, rollId: e.target.value})}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
              />
            </div>
          </div>
          {!isEditing && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Initial password for sign-in *</label>
              <input
                type="password"
                required
                autoComplete="new-password"
                value={studentForm.password}
                onChange={event => setStudentForm({ ...studentForm, password: event.target.value })}
                className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:border-transparent focus:ring-2 focus:ring-primary-500"
              />
              <p className="mt-1 text-xs text-gray-500">Use this password with the student’s ITS ID to sign in.</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Class/Grade</label>
              <input
                type="text"
                value={studentForm.grade}
                onChange={(e) => setStudentForm({...studentForm, grade: e.target.value})}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Division</label>
              <input
                type="text"
                value={studentForm.division}
                onChange={(e) => setStudentForm({...studentForm, division: e.target.value})}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Phone</label>
              <input
                type="tel"
                value={studentForm.phone}
                onChange={(e) => setStudentForm({...studentForm, phone: e.target.value})}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input
                type="email"
                value={studentForm.email}
                onChange={(e) => setStudentForm({...studentForm, email: e.target.value})}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Gender</label>
              <CustomDropdown
                options={['Male', 'Female', 'Other']}
                value={studentForm.gender}
                onChange={value => setStudentForm({ ...studentForm, gender: value })}
                placeholder="Select gender..."
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Hifz Status</label>
              <CustomDropdown
                options={['Marhala 1', 'Marhala 2', 'Marhala 3', 'Marhala 4', 'Marhala 5', 'Marhala 6', 'Marhala 7']}
                value={studentForm.hifzStatus}
                onChange={value => setStudentForm({ ...studentForm, hifzStatus: value })}
                placeholder="Select Marhala..."
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Contact Nos</label>
              <input
                type="text"
                value={studentForm.contactNos}
                onChange={(e) => setStudentForm({...studentForm, contactNos: e.target.value})}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Arabic Name</label>
              <input
                type="text"
                value={studentForm.arabicName}
                onChange={(e) => setStudentForm({...studentForm, arabicName: e.target.value})}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm font-kanz"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Date of Birth</label>
              <input
                type="date"
                value={studentForm.hdob}
                onChange={(e) => setStudentForm({...studentForm, hdob: e.target.value})}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm font-kanz"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              className="px-6 py-2.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors font-medium cursor-pointer text-sm flex-1 sm:flex-none"
            >
              {isEditing ? 'Update Student' : 'Add Student'}
            </button>
            {isEditing && (
              <button
                type="button"
                onClick={resetStudentForm}
                className="px-6 py-2.5 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors font-medium cursor-pointer text-sm flex-1 sm:flex-none"
              >Cancel</button>
            )}
          </div>
        </form>
      );
    } else if (activeTab === 'teachers') {
      return (
        <form onSubmit={handleTeacherSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Teacher ID *</label>
              <input
                type="text"
                required
                disabled={isEditing}
                value={teacherForm.id}
                onChange={(e) => setTeacherForm({...teacherForm, id: e.target.value})}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Teacher Name *</label>
              <input
                type="text"
                required
                value={teacherForm.name}
                onChange={(e) => setTeacherForm({...teacherForm, name: e.target.value})}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Contact number</label>
              <input type="tel" value={teacherForm.phone || ''} onChange={event => setTeacherForm({ ...teacherForm, phone: event.target.value })} className="w-full px-4 py-2 border border-gray-200 rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <input type="email" value={teacherForm.email || ''} onChange={event => setTeacherForm({ ...teacherForm, email: event.target.value })} className="w-full px-4 py-2 border border-gray-200 rounded-lg text-sm" />
            </div>
          </div>
          {!isEditing && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Initial password for sign-in *</label>
              <input
                type="password"
                required
                autoComplete="new-password"
                value={teacherForm.password}
                onChange={event => setTeacherForm({ ...teacherForm, password: event.target.value })}
                className="w-full rounded-lg border border-gray-200 px-4 py-2 text-sm focus:border-transparent focus:ring-2 focus:ring-primary-500"
              />
              <p className="mt-1 text-xs text-gray-500">Use this password with the Teacher ID to sign in.</p>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Assigned Classes (Select multiple)</label>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 pt-1">
              {['9', '8', '7', '6', '5', '4', '3', '2', '1', 'ATFAAL'].map(cls => {
                const isSelected = (teacherForm.assignedClasses || []).includes(cls);
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => {
                      const current = teacherForm.assignedClasses || [];
                      const updated = isSelected
                        ? current.filter(c => c !== cls)
                        : [...current, cls];
                      setTeacherForm({ ...teacherForm, assignedClasses: updated });
                    }}
                    className={`py-1.5 px-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-primary-600 text-white border-primary-600'
                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    Class {cls}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              className="px-6 py-2.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors font-medium cursor-pointer text-sm flex-1 sm:flex-none"
            >
              {isEditing ? 'Update Teacher' : 'Add Teacher'}
            </button>
            {isEditing && (
              <button
                type="button"
                onClick={resetTeacherForm}
                className="px-6 py-2.5 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors font-medium cursor-pointer text-sm flex-1 sm:flex-none"
              >Cancel</button>
            )}
          </div>
        </form>
      );
    }
    return activeTab === 'alumni' ? (
      <form onSubmit={handleAlumniSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="text-sm font-medium text-gray-700">Alumni Name *
            <input required value={alumniForm.name} onChange={event => setAlumniForm({ ...alumniForm, name: event.target.value })} className="mt-1 w-full px-4 py-2 border border-gray-200 rounded-lg" />
          </label>
          <label className="text-sm font-medium text-gray-700">Alumni Login ID *
            <input required disabled={isEditing} value={alumniForm.rollId} onChange={event => setAlumniForm({ ...alumniForm, rollId: event.target.value })} className="mt-1 w-full px-4 py-2 border border-gray-200 rounded-lg" />
          </label>
          {!isEditing && (
            <label className="text-sm font-medium text-gray-700 sm:col-span-2">Initial password *
              <input type="password" required value={alumniForm.password} onChange={event => setAlumniForm({ ...alumniForm, password: event.target.value })} className="mt-1 w-full px-4 py-2 border border-gray-200 rounded-lg" />
            </label>
          )}
          <label className="text-sm font-medium text-gray-700">Phone
            <input type="tel" value={alumniForm.phone} onChange={event => setAlumniForm({ ...alumniForm, phone: event.target.value })} className="mt-1 w-full px-4 py-2 border border-gray-200 rounded-lg" />
          </label>
          <label className="text-sm font-medium text-gray-700">Email
            <input type="email" value={alumniForm.email} onChange={event => setAlumniForm({ ...alumniForm, email: event.target.value })} className="mt-1 w-full px-4 py-2 border border-gray-200 rounded-lg" />
          </label>
          <label className="text-sm font-medium text-gray-700">Gender
            <input value={alumniForm.gender} onChange={event => setAlumniForm({ ...alumniForm, gender: event.target.value })} className="mt-1 w-full px-4 py-2 border border-gray-200 rounded-lg" />
          </label>
          <label className="text-sm font-medium text-gray-700">Hifz status
            <CustomDropdown options={['Marhala 1', 'Marhala 2', 'Marhala 3', 'Marhala 4', 'Marhala 5', 'Marhala 6', 'Marhala 7']} value={alumniForm.hifzStatus} onChange={value => setAlumniForm({ ...alumniForm, hifzStatus: value })} placeholder="Select Marhala..." />
          </label>
          <label className="text-sm font-medium text-gray-700">Arabic name
            <input value={alumniForm.arabicName} onChange={event => setAlumniForm({ ...alumniForm, arabicName: event.target.value })} className="mt-1 w-full px-4 py-2 border border-gray-200 rounded-lg font-kanz" />
          </label>
          <label className="text-sm font-medium text-gray-700">Date of birth
            <input type="date" value={alumniForm.hdob} onChange={event => setAlumniForm({ ...alumniForm, hdob: event.target.value })} className="mt-1 w-full px-4 py-2 border border-gray-200 rounded-lg font-kanz" />
          </label>
        </div>
        <div className="flex gap-3">
          <button type="submit" className="px-6 py-2.5 bg-primary-600 text-white rounded-lg font-medium">{isEditing ? 'Update Alumni' : 'Add Alumni'}</button>
          {isEditing && <button type="button" onClick={resetAlumniForm} className="px-6 py-2.5 bg-gray-200 text-gray-700 rounded-lg font-medium">Cancel</button>}
        </div>
      </form>
    ) : (
      <form onSubmit={handleMuhaffezSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="text-sm font-medium text-gray-700">Muhaffiz ID *
            <input required disabled={isEditing} value={muhaffezForm.id} onChange={event => setMuhaffezForm({ ...muhaffezForm, id: event.target.value })} className="mt-1 w-full px-4 py-2 border border-gray-200 rounded-lg" />
          </label>
          <label className="text-sm font-medium text-gray-700">Name *
            <input required value={muhaffezForm.name} onChange={event => setMuhaffezForm({ ...muhaffezForm, name: event.target.value })} className="mt-1 w-full px-4 py-2 border border-gray-200 rounded-lg" />
          </label>
          <label className="text-sm font-medium text-gray-700">Contact number
            <input type="tel" value={muhaffezForm.phone} onChange={event => setMuhaffezForm({ ...muhaffezForm, phone: event.target.value })} className="mt-1 w-full px-4 py-2 border border-gray-200 rounded-lg" />
          </label>
        </div>
        <div>
          <label htmlFor="muhaffez-student-search" className="block text-sm font-medium text-gray-700">Allotted students</label>
          <input
            id="muhaffez-student-search"
            type="search"
            value={muhaffezStudentSearch}
            onChange={event => setMuhaffezStudentSearch(event.target.value)}
            placeholder="Search by name, ITS ID, or class"
            className="mt-1 w-full px-4 py-2 border border-gray-200 rounded-lg"
          />
          <p className="mt-1 text-xs text-gray-500">{muhaffezForm.studentIds.length} student(s) selected</p>
        </div>
        {unmatchedMuhaffezStudentIds.length > 0 && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
            <p>These saved IDs do not match current students. Remove them, then select the correct students below.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {unmatchedMuhaffezStudentIds.map(id => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMuhaffezForm(current => ({
                    ...current,
                    studentIds: current.studentIds.filter(value => String(value).trim() !== String(id).trim())
                  }))}
                  className="rounded border border-amber-400 px-2 py-1 text-xs hover:bg-amber-100"
                >
                  Remove {id}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="max-h-64 overflow-y-auto rounded-lg border border-gray-200">
          {filteredMuhaffezStudents.map(student => {
            const studentIds = [student.id, student.rollId].map(value => String(value ?? '').trim()).filter(Boolean);
            const assignmentId = String(student.rollId || student.id).trim();
            const selected = muhaffezForm.studentIds.some(id => studentIds.includes(String(id).trim()));
            return (
              <label key={assignmentId} className="flex cursor-pointer items-center gap-3 border-b border-gray-100 px-3 py-2 last:border-b-0 hover:bg-gray-50">
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={event => setMuhaffezForm(current => {
                    const selectedIds = current.studentIds.filter(id => !studentIds.includes(String(id).trim()));
                    if (event.target.checked) selectedIds.push(assignmentId);
                    return { ...current, studentIds: selectedIds };
                  })}
                  className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-gray-800">{student.name}</span>
                  <span className="text-xs text-gray-500">ITS ID: {student.rollId || student.id} · Class: {student.grade || '-'}</span>
                </span>
              </label>
            );
          })}
          {filteredMuhaffezStudents.length === 0 && <p className="p-3 text-sm text-gray-500">No students match this search.</p>}
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">Allotted alumni students</label>
          <p className="mt-1 text-xs text-gray-500">{(muhaffezForm.alumniIds || []).length} alumni selected</p>
        </div>
        <div className="max-h-64 overflow-y-auto rounded-lg border border-gray-200">
          {alumni.map(person => {
            const personIds = [person.id, person.rollId].map(value => String(value ?? '').trim()).filter(Boolean);
            const assignmentId = String(person.rollId || person.id).trim();
            const selected = (muhaffezForm.alumniIds || []).some(id => personIds.includes(String(id).trim()));
            return (
              <label key={assignmentId} className="flex cursor-pointer items-center gap-3 border-b border-gray-100 px-3 py-2 last:border-b-0 hover:bg-gray-50">
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={event => setMuhaffezForm(current => {
                    const selectedIds = (current.alumniIds || []).filter(id => !personIds.includes(String(id).trim()));
                    if (event.target.checked) selectedIds.push(assignmentId);
                    return { ...current, alumniIds: selectedIds };
                  })}
                  className="rounded border-gray-300 text-primary-600 focus:ring-primary-500"
                />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-gray-800">{person.name}</span>
                  <span className="text-xs text-gray-500">Alumni ID: {person.rollId || person.id}</span>
                </span>
              </label>
            );
          })}
          {alumni.length === 0 && <p className="p-3 text-sm text-gray-500">No alumni records found.</p>}
        </div>
        <p className="text-xs text-gray-500">Select the student records here so their ITS IDs are saved correctly.</p>
        <div className="flex gap-3">
          <button type="submit" className="px-6 py-2.5 bg-primary-600 text-white rounded-lg font-medium">{isEditing ? 'Update Muhaffiz' : 'Add Muhaffiz'}</button>
          {isEditing && <button type="button" onClick={resetMuhaffezForm} className="px-6 py-2.5 bg-gray-200 rounded-lg">Cancel</button>}
        </div>
      </form>
    );
  };

  const renderTable = () => {
    if (activeTab === 'students') {
      return (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
              <tr className="border-b border-gray-100 text-xs uppercase tracking-wider text-gray-500 bg-white">
                <th className="px-4 sm:px-6 py-3 font-medium">Student Name & Contact</th>
                <th className="px-4 sm:px-6 py-3 font-medium">Roll ID</th>
                <th className="px-4 sm:px-6 py-3 font-medium">Class</th>
                <th className="px-4 sm:px-6 py-3 font-medium">Hifz Status</th>
                <th className="px-4 sm:px-6 py-3 font-medium text-center">Contact / Call / WhatsApp</th>
                <th className="px-4 sm:px-6 py-3 font-medium text-center w-36">Password actions</th>
                <th className="px-4 sm:px-6 py-3 font-medium text-center w-32">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filteredStudents.map((student) => (
                <tr key={student.id || student.rollId} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-4 sm:px-6 py-3">
                    <div className="flex items-center gap-3">
                      {student.photo ? (
                        <img src={student.photo} alt={student.name} className="w-10 h-10 rounded-full object-cover flex-shrink-0 border border-madrasa-gold/30 shadow-sm" />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-madrasa-gold/10 flex items-center justify-center text-madrasa-gold font-bold text-sm flex-shrink-0 border border-madrasa-gold/20">
                          {student.name.charAt(0)}
                        </div>
                      )}
                      <div>
                        <button
                          type="button"
                          className="font-medium text-left text-gray-900 text-sm sm:text-base hover:text-primary-600 focus:outline-none focus:underline transition"
                          onMouseEnter={event => showStudentPreview(event, student)}
                          onMouseLeave={hideStudentPreview}
                          onFocus={event => showStudentPreview(event, student)}
                          onBlur={hideStudentPreview}
                          onClick={event => openStudentDetails(event, student)}
                          aria-haspopup="dialog"
                          title="Hover or focus for a preview; click for full details"
                        >
                          {student.name}
                        </button>
                        <p className="text-xs text-gray-400">{student.phone || student.contactNos || 'No Phone'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 sm:px-6 py-3">
                    <p className="text-sm text-gray-600 font-medium">{student.rollId}</p>
                  </td>
                  <td className="px-4 sm:px-6 py-3">
                    <span className="px-2.5 py-1 bg-madrasa-gold/10 text-gray-800 text-xs rounded-full font-medium">
                      {student.grade}
                    </span>
                  </td>
                  <td className="px-4 sm:px-6 py-3">
                    <span className="px-2.5 py-1 bg-purple-50 text-purple-700 text-xs rounded-full font-semibold">
                      {student.hifzStatus || 'Not Set'}
                    </span>
                  </td>
                  <td className="px-4 sm:px-6 py-3 text-center">
                    <div className="flex items-center justify-center gap-2">
                      {student.phone ? (
                        <>
                          <a
                            href={`tel:${student.phone}`}
                            className="p-2 bg-green-50 text-green-700 rounded-lg hover:bg-green-100 transition-colors shadow-sm"
                            title={`Call ${student.phone}`}
                          >
                            <i className="fa-solid fa-phone text-sm"></i>
                          </a>
                          <a
                            href={`https://wa.me/${student.phone.replace(/[^0-9]/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 bg-emerald-50 text-emerald-700 rounded-lg hover:bg-emerald-100 transition-colors shadow-sm"
                            title={`WhatsApp ${student.phone}`}
                          >
                            <i className="fa-brands fa-whatsapp text-sm"></i>
                          </a>
                        </>
                      ) : (
                        <span className="text-xs text-gray-400">No phone</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 sm:px-6 py-3 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <button type="button" onClick={() => openPasswordDialog('student', student.rollId || student.id)} className="text-xs text-primary-700 underline">Set password</button>
                      <button
                        onClick={() => handleResetPassword(student)}
                        className="text-xs text-primary-600 hover:text-primary-800 font-bold underline cursor-pointer"
                        title="Reset to configured student default"
                      >
                        Reset to default
                      </button>
                    </div>
                  </td>
                  <td className="px-4 sm:px-6 py-3">
                    <div className="flex justify-center gap-1 sm:gap-2">
                      <button
                        onClick={() => handleStudentEdit(student)}
                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                        title="Edit"
                      >
                        <i className="fa-solid fa-pencil text-sm"></i>
                      </button>
                      <button
                        onClick={() => handleStudentDelete(student.id || student.rollId)}
                        className={`p-2 rounded-lg transition-colors cursor-pointer ${
                          deleteConfirm === (student.id || student.rollId)
                            ? 'text-red-600 bg-red-50'
                            : 'text-red-600 hover:bg-red-50'
                        }`}
                        title={deleteConfirm === (student.id || student.rollId) ? "Click again to confirm" : "Delete"}
                      >
                        {deleteConfirm === (student.id || student.rollId) ? (
                          <i className="fa-solid fa-check text-sm"></i>
                        ) : (
                          <i className="fa-solid fa-trash-can text-sm"></i>
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    } else if (activeTab === 'teachers') {
      return (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[500px]">
            <thead>
              <tr className="border-b border-gray-100 text-xs uppercase tracking-wider text-gray-500 bg-white">
                <th className="px-4 sm:px-6 py-3 font-medium">Teacher ID</th>
                <th className="px-4 sm:px-6 py-3 font-medium">Name</th>
                <th className="px-4 sm:px-6 py-3 font-medium">Assigned Classes</th>
                <th className="px-4 sm:px-6 py-3 font-medium">Password actions</th>
                <th className="px-4 sm:px-6 py-3 font-medium text-center w-32">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filteredTeachers.map((teacher) => (
                <tr key={teacher.id} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-4 sm:px-6 py-3">
                    <p className="font-medium text-gray-900 text-sm sm:text-base">{teacher.id}</p>
                  </td>
                  <td className="px-4 sm:px-6 py-3">
                    <p className="text-sm text-gray-600">{teacher.name}</p>
                  </td>
                  <td className="px-4 sm:px-6 py-3">
                    <div className="flex flex-wrap gap-1">
                      {(teacher.assignedClasses || (teacher.assignedClass ? [teacher.assignedClass] : [])).length > 0 ? (
                        (teacher.assignedClasses || [teacher.assignedClass]).map(c => (
                          <span key={c} className="px-2 py-0.5 bg-primary-50 text-primary-700 rounded text-xs font-medium">
                            Class {c}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-gray-400">None</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 sm:px-6 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <button type="button" onClick={() => openPasswordDialog('teacher', teacher.id)} className="text-xs text-primary-700 underline">Set password</button>
                      <button onClick={() => handlePasswordReset('teacher', teacher.id)} className="text-xs text-primary-700 underline">Reset to default</button>
                    </div>
                  </td>
                  <td className="px-4 sm:px-6 py-3">
                    <div className="flex justify-center gap-1 sm:gap-2">
                      <button
                        onClick={() => handleTeacherEdit(teacher)}
                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                        title="Edit"
                      >
                        <i className="fa-solid fa-pencil text-sm"></i>
                      </button>
                      <button
                        onClick={() => handleTeacherDelete(teacher.id)}
                        className={`p-2 rounded-lg transition-colors cursor-pointer ${
                          deleteConfirm === teacher.id
                            ? 'text-red-600 bg-red-50'
                            : 'text-red-600 hover:bg-red-50'
                        }`}
                        title={deleteConfirm === teacher.id ? "Click again to confirm" : "Delete"}
                      >
                        {deleteConfirm === teacher.id ? (
                          <i className="fa-solid fa-check text-sm"></i>
                        ) : (
                          <i className="fa-solid fa-trash-can text-sm"></i>
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    } else if (activeTab === 'alumni') {
      return (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[700px]">
            <thead>
              <tr className="border-b border-gray-100 text-xs uppercase tracking-wider text-gray-500 bg-white">
                <th className="px-4 py-3 font-medium">Alumni ID</th>
                <th className="px-4 py-3 font-medium">Name & Contact</th>
                <th className="px-4 py-3 font-medium">Hifz Status</th>
                <th className="px-4 py-3 font-medium">Password actions</th>
                <th className="px-4 py-3 text-center font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filteredAlumni.map(person => (
                <tr key={person.id || person.rollId}>
                  <td className="px-4 py-3 font-medium">{person.rollId || person.id}</td>
                  <td className="px-4 py-3">{person.name}<div className="text-xs text-gray-500">{person.phone || person.email || 'No contact details'}</div></td>
                  <td className="px-4 py-3"><span className="rounded-full bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-700">{person.hifzStatus || 'Not Set'}</span></td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <button type="button" onClick={() => openPasswordDialog('alumni', person.rollId || person.id)} className="text-xs text-primary-700 underline">Set password</button>
                      <button type="button" onClick={() => handlePasswordReset('alumni', person.rollId || person.id)} className="text-xs text-primary-700 underline">Reset to default</button>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-center gap-2">
                      <button type="button" onClick={() => handleAlumniEdit(person)} className="p-2 text-blue-600" aria-label={`Edit ${person.name}`}><i className="fa-solid fa-pencil" /></button>
                      <button type="button" onClick={() => handleAlumniDelete(person.rollId || person.id)} className="p-2 text-red-600" aria-label={`Delete ${person.name}`}><i className="fa-solid fa-trash-can" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[700px]">
          <thead>
            <tr className="border-b border-gray-100 text-xs uppercase tracking-wider text-gray-500 bg-white">
              <th className="px-4 py-3 font-medium">Muhaffiz ID</th>
              <th className="px-4 py-3 font-medium">Name & Contact</th>
              <th className="px-4 py-3 font-medium">Allotted ITS IDs / Alumni IDs</th>
              <th className="px-4 py-3 font-medium">Password actions</th>
              <th className="px-4 py-3 font-medium text-center">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {filteredMuhaffezin.map(item => (
              <tr key={item.id}>
                <td className="px-4 py-3 font-medium">{item.id}</td>
                <td className="px-4 py-3">{item.name}<div className="text-xs text-gray-500">{item.phone || 'No contact number'}</div></td>
                <td className="px-4 py-3 text-xs max-w-xs break-words">
                  <div>Students: {(item.studentIds || []).join(', ') || 'None'}</div>
                  <div className="mt-1">Alumni: {(item.alumniIds || []).join(', ') || 'None'}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-col items-start gap-1">
                    <button type="button" onClick={() => openPasswordDialog('muhaffez', item.id)} className="text-xs text-primary-700 underline">Set password</button>
                    <button onClick={() => handlePasswordReset('muhaffez', item.id)} className="text-xs text-primary-700 underline">Reset to default</button>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-center gap-2">
                    <button
                      onClick={() => {
                        setMuhaffezForm({ id: item.id, name: item.name, phone: item.phone || '', studentIds: (item.studentIds || []).map(String), alumniIds: (item.alumniIds || []).map(String) });
                        setMuhaffezStudentSearch('');
                        setEditingItem(item);
                        setIsEditing(true);
                      }}
                      className="text-blue-600 p-2"
                      aria-label={`Edit ${item.name}`}
                    ><i className="fa-solid fa-pencil" /></button>
                    <button onClick={() => deleteMuhaffez(item.id)} className="text-red-600 p-2" aria-label={`Delete ${item.name}`}><i className="fa-solid fa-trash-can" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="animate-fade-in max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">System Management</h1>
          <p className="text-gray-500 mt-1 text-sm">Manage students, alumni, teachers, Hifz status, and passwords</p>
          <p className="mt-2 max-w-2xl text-xs text-gray-500">Current passwords are stored as secure hashes and cannot be viewed. Admins can set a new password or reset an account to its configured default.</p>
        </div>
        <div className="w-full sm:w-72">
          <label className="mb-1 block text-xs font-semibold text-gray-500">Management section</label>
          <CustomDropdown
            options={[
              { value: 'students', label: `Students (${students.length})` },
              { value: 'teachers', label: `Teachers (${teachers.length})` },
              { value: 'muhaffezin', label: `Muhaffizin (${muhaffezin.length})` },
              { value: 'alumni', label: `Alumni (${alumni.length})` }
            ]}
            value={activeTab}
            onChange={handleManagementSectionChange}
            searchable
            searchPlaceholder="Search management sections..."
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-5">
        <ExportSelector
          title="Export Data"
          defaultType={activeTab === 'teachers' ? 'teachers' : activeTab === 'muhaffezin' ? 'muhaffezin' : activeTab === 'alumni' ? 'alumni' : 'students'}
          types={['students', 'teachers', 'muhaffezin', 'alumni', 'attendance', 'hifz-attendance', 'alumni-hifz-attendance', 'leaves', 'gallery', 'announcements']}
        />
        <CustomDropdown
          options={[
            { value: 'students', label: 'Students' },
            { value: 'teachers', label: 'Teachers' },
            { value: 'muhaffezin', label: 'Muhaffizin' },
            { value: 'alumni', label: 'Alumni' }
          ]}
          value={importType}
          onChange={setImportType}
          className="w-48"
          searchable
          searchPlaceholder="Search import type..."
        />
        <label className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-semibold text-gray-700 cursor-pointer bg-white">
          Import Excel / CSV
          <input type="file" accept=".xlsx,.csv" onChange={handleImportFile} className="sr-only" />
        </label>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 mb-8 overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-gray-100 flex flex-col sm:flex-row justify-between items-start sm:items-center bg-gray-50/50 gap-3">
          <h2 className="font-semibold text-gray-800 text-base capitalize">
            {activeTab === 'students' ? `Students Directory (${filteredStudents.length})` : activeTab === 'teachers' ? `Teachers Directory (${filteredTeachers.length})` : activeTab === 'alumni' ? `Alumni Directory (${filteredAlumni.length})` : `Muhaffizin Directory (${filteredMuhaffezin.length})`}
          </h2>
          <div className="relative w-full sm:w-64">
            <i className="fa-solid fa-search absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 text-sm"></i>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={`Search ${activeTab}...`}
              className="pl-9 pr-4 py-1.5 border border-gray-200 rounded-lg text-sm w-full bg-white outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
        </div>
        {renderTable()}
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
        <h2 className="font-semibold text-gray-800 mb-4 text-base">
          {isEditing
            ? `Edit ${activeTab === 'students' ? 'Student' : activeTab === 'teachers' ? 'Teacher' : activeTab === 'alumni' ? 'Alumni' : 'Muhaffiz'}`
            : `Add New ${activeTab === 'students' ? 'Student' : activeTab === 'teachers' ? 'Teacher' : activeTab === 'alumni' ? 'Alumni' : 'Muhaffiz'}`}
        </h2>
        {renderForm()}
      </div>

      {hoverStudentPreview && hoverStudentPosition && createPortal(
        <section
          role="dialog"
          aria-label={`${hoverStudentPreview.name} details preview`}
          onMouseEnter={() => window.clearTimeout(hoverCloseTimeout.current)}
          onMouseLeave={hideStudentPreview}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              setHoverStudentPreview(null);
              setHoverStudentPosition(null);
            }
          }}
          style={{ position: 'fixed', left: hoverStudentPosition.left, top: hoverStudentPosition.top, width: hoverStudentPosition.width }}
          className="z-[65] max-h-[240px] overflow-y-auto rounded-xl border border-gray-200 bg-white p-4 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-gray-900">{hoverStudentPreview.name}</h3>
              <p className="text-xs text-gray-500">ITS ID: {hoverStudentPreview.rollId || hoverStudentPreview.id || '-'}</p>
            </div>
            <button type="button" onClick={() => { setHoverStudentPreview(null); setHoverStudentPosition(null); }} aria-label="Close preview" className="text-gray-500 hover:text-gray-900">×</button>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div><dt className="text-gray-500">Class / Division</dt><dd className="font-medium text-gray-900">{hoverStudentPreview.grade || '-'}{hoverStudentPreview.division ? ` / ${hoverStudentPreview.division}` : ''}</dd></div>
            <div><dt className="text-gray-500">Gender</dt><dd className="font-medium text-gray-900">{hoverStudentPreview.gender || '-'}</dd></div>
            <div><dt className="text-gray-500">Contact</dt><dd className="break-words font-medium text-gray-900">{hoverStudentPreview.phone || hoverStudentPreview.contactNos || '-'}</dd></div>
            <div><dt className="text-gray-500">Hifz</dt><dd className="font-medium text-gray-900">{hoverStudentPreview.hifzStatus || '-'}</dd></div>
            <div className="col-span-2"><dt className="text-gray-500">Email</dt><dd className="break-words font-medium text-gray-900">{hoverStudentPreview.email || '-'}</dd></div>
          </dl>
          <button type="button" onClick={event => openStudentDetails(event, hoverStudentPreview, hoverStudentAnchorRef.current)} className="mt-3 text-xs font-semibold text-primary-700 hover:underline">
            View full details
          </button>
        </section>,
        document.body
      )}

      {passwordDialog && createPortal(
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !savingManagedPassword) {
              setPasswordDialog(null);
              setManagedPassword('');
            }
          }}
          onKeyDown={event => {
            if (event.key === 'Escape' && !savingManagedPassword) {
              setPasswordDialog(null);
              setManagedPassword('');
            }
          }}
        >
          <section role="dialog" aria-modal="true" aria-labelledby="managed-password-title" className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <header className="border-b border-gray-100 bg-slate-50 px-6 py-5">
              <p className="text-xs font-bold uppercase tracking-wider text-primary-700">Admin password management</p>
              <h2 id="managed-password-title" className="mt-1 text-xl font-bold text-gray-900">Set a new password</h2>
              <p className="mt-1 text-sm text-gray-600">{passwordDialog.role} · {passwordDialog.id}</p>
            </header>
            <form onSubmit={handleManagedPasswordSubmit} className="space-y-5 px-6 py-5">
              <label className="block text-sm font-semibold text-gray-800">
                New password
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  autoFocus
                  value={managedPassword}
                  onChange={event => setManagedPassword(event.target.value)}
                  className="mt-2 block w-full rounded-xl border border-gray-300 px-4 py-3 font-normal text-gray-900 outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-100"
                />
              </label>
              <p className="text-xs leading-5 text-gray-500">Include uppercase and lowercase letters, a number, and a symbol. Spaces are not allowed.</p>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => { setPasswordDialog(null); setManagedPassword(''); }}
                  disabled={savingManagedPassword}
                  className="rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingManagedPassword || !strongPassword(managedPassword)}
                  className="rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {savingManagedPassword ? 'Saving…' : 'Save password'}
                </button>
              </div>
            </form>
          </section>
        </div>,
        document.body
      )}

      {/* Student Details Popup Modal */}
      {selectedStudentForDetails && (
        createPortal(
        <div
          className="fixed inset-0 z-[70] bg-black/15 backdrop-blur-[2px]"
          onMouseDown={event => { if (event.target === event.currentTarget) setSelectedStudentForDetails(null); }}
        >
          <div
            ref={studentDetailsPanelRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Student details for ${selectedStudentForDetails.name}`}
            className="absolute w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl animate-fade-in"
            style={studentDetailsPosition || { top: 16, left: 16, maxHeight: 'calc(100dvh - 2rem)', visibility: 'hidden' }}
          >
            <div className="flex justify-between items-center pb-4 border-b border-gray-100 mb-4">
              <h3 className="text-xl font-bold text-gray-900">Student Full Details</h3>
              <button onClick={() => setSelectedStudentForDetails(null)} className="text-gray-400 hover:text-gray-700 p-2 text-lg"><i className="fa-solid fa-xmark"></i></button>
            </div>
            <div className="flex flex-col items-center mb-6">
              {selectedStudentForDetails.photo ? (
                <img src={selectedStudentForDetails.photo} alt={selectedStudentForDetails.name} className="w-24 h-24 rounded-full object-cover border-2 border-madrasa-gold shadow-md mb-3" />
              ) : (
                <div className="w-24 h-24 rounded-full bg-madrasa-gold/20 flex items-center justify-center text-madrasa-gold font-bold text-4xl border-2 border-madrasa-gold shadow-md mb-3">
                  {selectedStudentForDetails.name.charAt(0)}
                </div>
              )}
              <h4 className="text-2xl font-bold text-gray-900">{selectedStudentForDetails.name}</h4>
              <p className="text-sm font-semibold text-primary-600">Roll / ITS ID: {selectedStudentForDetails.rollId}</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm bg-gray-50 p-4 rounded-xl border border-gray-100 mb-6">
              <div><label className="text-gray-400 block mb-1">Class / Grade</label><p className="font-medium text-gray-900">{selectedStudentForDetails.grade || '-'}</p></div>
              <div><label className="text-gray-400 block mb-1">Division</label><p className="font-medium text-gray-900">{selectedStudentForDetails.division || '-'}</p></div>
              <div><label className="text-gray-400 block mb-1">Gender</label><p className="font-medium text-gray-900">{selectedStudentForDetails.gender || '-'}</p></div>
              <div><label className="text-gray-400 block mb-1">Phone</label><p className="font-medium text-gray-900">{selectedStudentForDetails.phone || '-'}</p></div>
              <div><label className="text-gray-400 block mb-1">Email</label><p className="font-medium text-gray-900">{selectedStudentForDetails.email || '-'}</p></div>
              <div><label className="text-gray-400 block mb-1">Hifz Status</label><span className="px-2.5 py-0.5 bg-purple-100 text-purple-700 text-xs rounded-full font-bold">{selectedStudentForDetails.hifzStatus || 'Not Set'}</span></div>
              <div><label className="text-gray-400 block mb-1">Date of Birth</label><p className="font-medium text-gray-900 font-kanz">{selectedStudentForDetails.hdob || '-'}</p></div>
              <div className="col-span-full"><label className="text-gray-400 block mb-1">Arabic Name</label><p className="text-xl font-bold text-gray-900 font-kanz">{selectedStudentForDetails.arabicName || '-'}</p></div>
            </div>
            <div className="flex justify-end gap-3">
              <button onClick={() => { const s = selectedStudentForDetails; setSelectedStudentForDetails(null); handleStudentEdit(s); }} className="px-5 py-2.5 bg-primary-600 text-white font-bold rounded-xl text-sm hover:bg-primary-700 transition">Edit Student</button>
              <button onClick={() => setSelectedStudentForDetails(null)} className="px-5 py-2.5 bg-gray-200 text-gray-700 font-bold rounded-xl text-sm hover:bg-gray-300 transition">Close</button>
            </div>
          </div>
        </div>,
        document.body
        )
      )}

      {/* Student/Teacher Edit Modal Popup */}
      {isModalEditOpen && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl animate-fade-in p-6 border border-gray-200">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100 mb-4">
              <h3 className="text-xl font-bold text-gray-900">Edit {activeTab === 'students' ? 'Student' : 'Teacher'}</h3>
              <button onClick={() => resetStudentForm()} className="text-gray-400 hover:text-gray-700 p-2 text-lg"><i className="fa-solid fa-xmark"></i></button>
            </div>
            {renderForm()}
          </div>
        </div>
      )}
    </div>
  );
}
