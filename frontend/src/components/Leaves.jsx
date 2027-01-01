import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../context/AppContext';
import axios from 'axios';
import CustomDropdown from './CustomDropdown';

export default function Leaves() {
  const {
    currentUser,
    currentDate,
    leaves,
    showToast,
    getVisibleStudents,
    students,
    alumni,
    submitLeave,
    updateLeaveStatus,
    deleteLeave
  } = useApp();

  const [showForm, setShowForm] = useState(false);
  const [classify, setClassify] = useState('All');
  const [classifiedLeaves, setClassifiedLeaves] = useState(leaves);
  const [rejectingLeave, setRejectingLeave] = useState(null);
  const [rejectionDialogPosition, setRejectionDialogPosition] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [submittingRejection, setSubmittingRejection] = useState(false);
  const rejectionAnchorRef = useRef(null);
  const rejectionDialogRef = useRef(null);
  const [newLeave, setNewLeave] = useState({
    sId: '',
    type: '',
    reason: '',
    start: '',
    end: '',
    status: 'Pending'
  });

  const visibleStudents = getVisibleStudents();
  const userRole = currentUser?.role;

  useEffect(() => {
    if (userRole === 'student' && visibleStudents.length === 1) {
      setNewLeave(prev => ({ ...prev, sId: visibleStudents[0].id }));
    }
  }, [userRole, visibleStudents]);

  useEffect(() => {
    let active = true;
    axios.get(`/api/leaves?classify=${encodeURIComponent(classify)}`)
      .then(response => { if (active) setClassifiedLeaves(response.data || []); })
      .catch(error => {
        if (active) showToast(error.response?.data?.error || 'Failed to load leave applications.', 'error');
      });
    return () => { active = false; };
  }, [classify]);

  const resetForm = () => {
    setNewLeave({
      sId: userRole === 'student' && visibleStudents.length === 1 ? visibleStudents[0].id : '',
      type: '',
      reason: '',
      start: '',
      end: '',
      status: 'Pending'
    });
    setShowForm(false);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (userRole === 'student' && visibleStudents.length === 1 && newLeave.sId === visibleStudents[0].id) {
    } else if (!newLeave.sId) {
      showToast('Please select a student.', 'error');
      return;
    }

    if (!newLeave.start || !newLeave.end || !newLeave.type || !newLeave.reason) {
      showToast('Please fill in all required fields.', 'error');
      return;
    }

    if (new Date(newLeave.start) > new Date(newLeave.end)) {
      showToast('Start date cannot be after end date.', 'error');
      return;
    }

    const leaveData = {
      ...newLeave,
      status: 'Pending',
      submittedAt: new Date().toISOString()
    };

    await submitLeave(leaveData);
    resetForm();
  };

  const getStatusBadge = (status) => {
    const statusConfig = {
      Pending: 'bg-yellow-50 text-yellow-800 border-yellow-200',
      Approved: 'bg-green-50 text-green-800 border-green-200',
      Rejected: 'bg-red-50 text-red-800 border-red-200'
    };

    return (
      <span className={`px-2.5 py-1 rounded-full text-xs font-medium border ${statusConfig[status] || 'bg-gray-50 text-gray-800 border-gray-200'}`}>{
        status
      }</span>
    );
  };

  const visibleStudentIds = new Set(visibleStudents.flatMap(student => [student.id, student.rollId].filter(Boolean).map(String)));
  const filteredLeaves = classifiedLeaves.filter(leave => {
    if (userRole === 'admin') return true;
    return visibleStudentIds.has(String(leave.sId));
  });
  const sortedLeaves = [...filteredLeaves].sort((a, b) => {
    const pendingOrder = Number(b.status === 'Pending') - Number(a.status === 'Pending');
    if (pendingOrder) return pendingOrder;
    const submittedA = Date.parse(a.submittedAt || '') || 0;
    const submittedB = Date.parse(b.submittedAt || '') || 0;
    return submittedB - submittedA;
  });
  const rejectingStudent = rejectingLeave && [...students, ...alumni].find(student =>
    [student.id, student.rollId].map(String).includes(String(rejectingLeave.sId))
  );

  const positionRejectionDialog = () => {
    const anchor = rejectionAnchorRef.current;
    const dialog = rejectionDialogRef.current;
    if (!anchor || !dialog) return;
    const anchorRect = anchor.getBoundingClientRect();
    const maxHeight = Math.max(1, Math.min(dialog.scrollHeight, anchorRect.top - 16, window.innerHeight - 16));
    const width = Math.min(512, window.innerWidth - 32);
    setRejectionDialogPosition({
      top: Math.max(8, anchorRect.top - maxHeight - 8),
      left: Math.max(16, Math.min(anchorRect.left + anchorRect.width - width, window.innerWidth - width - 16)),
      maxHeight
    });
  };

  useLayoutEffect(() => {
    if (!rejectingLeave) return undefined;
    positionRejectionDialog();
    window.addEventListener('resize', positionRejectionDialog);
    window.addEventListener('scroll', positionRejectionDialog, true);
    return () => {
      window.removeEventListener('resize', positionRejectionDialog);
      window.removeEventListener('scroll', positionRejectionDialog, true);
    };
  }, [rejectingLeave]);

  const submitRejection = async event => {
    event.preventDefault();
    const reason = rejectionReason.trim();
    if (!reason) {
      showToast('Add a reason before rejecting this leave request.', 'error');
      return;
    }

    setSubmittingRejection(true);
    try {
      const updated = await updateLeaveStatus(rejectingLeave.id, 'Rejected', reason);
      if (updated) {
        setRejectingLeave(null);
        setRejectionReason('');
      }
    } finally {
      setSubmittingRejection(false);
    }
  };

  return (
    <div className="animate-fade-in">
      <div className="flex justify-between items-end mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Leave Applications</h1>
        </div>
        {userRole !== 'student' && (
          <div className="w-44">
            <label className="block text-xs font-semibold text-gray-500 mb-1">Classify</label>
            <CustomDropdown
              options={['All', ...new Set(visibleStudents.map(student => String(student.grade || '')).filter(Boolean))]}
              value={classify}
              onChange={setClassify}
            />
          </div>
        )}
      </div>

      {/* Parent Leave Form */}
      {userRole === 'student' && (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 mb-8">
          <h2 className="text-lg font-bold text-gray-900 mb-4">Submit a Leave Application</h2>
          <form onSubmit={handleSubmit} className="space-y-4 max-w-lg">
            {visibleStudents.length === 1 && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Student</label>
                <div className="px-4 py-2 bg-gray-50 rounded-lg border border-gray-200 text-gray-700 font-medium">
                  {visibleStudents[0].name}
                </div>
                <input type="hidden" name="sId" value={newLeave.sId} />
              </div>
            )}

            {visibleStudents.length > 1 && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Student</label>
                <CustomDropdown
                  options={[{ value: '', label: 'Select Student...' }, ...visibleStudents.map(student => ({ value: student.id, label: `${student.name} (ITS: ${student.rollId})` }))]}
                  value={newLeave.sId}
                  onChange={value => setNewLeave({ ...newLeave, sId: value })}
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={newLeave.start}
                  onChange={(e) => setNewLeave({...newLeave, start: e.target.value})}
                  min={currentDate}
                  className="w-full px-4 py-2 border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">End Date</label>
                <input
                  type="date"
                  required
                  value={newLeave.end}
                  onChange={(e) => setNewLeave({...newLeave, end: e.target.value})}
                  min={newLeave.start || currentDate}
                  className="w-full px-4 py-2 border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Leave Category</label>
              <CustomDropdown
                options={['Medical', 'Travelling', 'Family Function', 'Other']}
                value={newLeave.type}
                placeholder="Select category..."
                onChange={value => setNewLeave({ ...newLeave, type: value })}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Short Reason</label>
              <textarea
                required
                rows="2"
                value={newLeave.reason}
                onChange={(e) => setNewLeave({...newLeave, reason: e.target.value})}
                className="w-full px-4 py-2 border border-gray-200 rounded-lg outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Please explain briefly..."
              />
            </div>

            <button
              type="submit"
              className="bg-primary-600 text-white font-medium px-6 py-2.5 rounded-lg hover:bg-primary-700 w-full sm:w-auto transition-colors cursor-pointer"
            >
              Submit Application
            </button>
          </form>
        </div>
      )}

      {/* Leaves List */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-50 bg-gray-50/50 flex justify-between items-center">
          <h2 className="font-semibold text-gray-800 text-sm sm:text-base">
            Applications Status
          </h2>
          {userRole === 'student' && (
            <button
              onClick={() => setShowForm(!showForm)}
              className="text-sm bg-primary-50 text-primary-600 border border-primary-200 px-4 py-2 rounded-lg hover:bg-primary-100 transition-colors cursor-pointer"
            >
              {showForm ? 'Cancel' : '+ New Application'}
            </button>
          )}
        </div>

        {filteredLeaves.length > 0 ? (
          <ul className="divide-y divide-gray-50">
            {sortedLeaves.map(leave => {
              const student = students.find(s => String(s.id) === String(leave.sId) || String(s.rollId) === String(leave.sId));
              const alumniStudent = alumni.find(person => String(person.id) === String(leave.sId) || String(person.rollId) === String(leave.sId));
              return (
                <li key={leave.id} className="px-6 py-4 hover:bg-gray-50/50 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <div className="w-10 h-10 rounded-full bg-madrasa-gold/10 flex items-center justify-center text-madrasa-gold font-bold text-sm">
                          {student?.name.charAt(0) || '?'}
                        </div>
                        <div>
                          <p className="font-medium text-gray-900">{student?.name || 'Unknown Student'}</p>
                          <p className="text-sm text-gray-500">
                            Roll: {student?.rollId || alumniStudent?.rollId || leave.sId}
                            {' | '}{student?.grade ? `Class ${student.grade}` : alumniStudent ? 'Alumni' : 'Class -'}
                            {' | '}{leave.type} | {leave.start} to {leave.end}
                          </p>
                        </div>
                      </div>
                      <p className="text-sm text-gray-600 ml-13 sm:ml-0 mt-1 sm:mt-0">{leave.reason}</p>
                      {leave.status === 'Rejected' && leave.rejReason && (
                        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                          <span className="font-semibold">Rejection reason:</span> {leave.rejReason}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-4">
                      <span className="text-sm text-gray-500">
                        Applied: {new Date(leave.submittedAt).toLocaleDateString()}
                      </span>
                      <span className="text-sm text-gray-500">
                        Status: {getStatusBadge(leave.status)}
                      </span>
                      {(userRole === 'admin' || userRole === 'teacher') && (
                        <div className="flex gap-2 items-center flex-wrap">
                          {leave.status !== 'Approved' && (
                            <button
                              onClick={() => updateLeaveStatus(leave.id, 'Approved')}
                              className="px-2.5 py-1 bg-green-50 text-green-600 rounded-lg text-xs font-medium hover:bg-green-100 transition-colors cursor-pointer"
                            >
                              Approve
                            </button>
                          )}
                          {leave.status !== 'Rejected' && (
                            <button
                              onClick={event => {
                                rejectionAnchorRef.current = event.currentTarget;
                                setRejectionDialogPosition(null);
                                setRejectingLeave(leave);
                                setRejectionReason('');
                              }}
                              className="px-2.5 py-1.5 bg-red-50 text-red-700 rounded-lg text-xs font-semibold hover:bg-red-100 transition-colors cursor-pointer"
                            >
                              Reject
                            </button>
                          )}
                          {userRole === 'admin' && (
                            <button
                              onClick={() => {
                                if (window.confirm('Are you sure you want to delete this leave request?')) {
                                  deleteLeave(leave.id);
                                }
                              }}
                              className="px-2.5 py-1 bg-gray-100 text-red-600 rounded-lg text-xs font-medium hover:bg-red-50 transition-colors cursor-pointer"
                              title="Delete Leave"
                            >
                              <i className="fa-solid fa-trash-can"></i>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="p-12 text-center">
            <div className="bg-gray-50 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-400 text-2xl">
              <i className="fa-solid fa-file-signature"></i>
            </div>
            <h3 className="text-lg font-medium text-gray-900 mb-1">No applications</h3>
            <p className="text-gray-500">No leave applications found</p>
          </div>
        )}
      </div>
      {rejectingLeave && (
        createPortal(
        <div
          className="fixed inset-0 z-[100] bg-slate-950/30 backdrop-blur-[2px]"
          onMouseDown={event => {
            if (event.target === event.currentTarget && !submittingRejection) setRejectingLeave(null);
          }}
        >
          <section
            ref={rejectionDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-leave-title"
            className="leave-rejection-dialog absolute w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-white/60 shadow-2xl"
            style={rejectionDialogPosition || { top: 8, left: 16, maxHeight: 'calc(100dvh - 1rem)', visibility: 'hidden' }}
          >
            <header className="flex items-start justify-between gap-4 border-b border-gray-100 bg-gradient-to-r from-red-50 to-white px-6 py-5">
              <div>
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-red-100 text-red-700">
                  <i className="fa-solid fa-comment-dots" aria-hidden="true"></i>
                </span>
                <h2 id="reject-leave-title" className="mt-3 text-xl font-bold text-gray-900">Reject leave request</h2>
                <p className="mt-1 text-sm text-gray-600">Give the student a clear reason for this decision.</p>
                <p className="mt-3 rounded-lg border border-red-100 bg-white/80 px-3 py-2 text-base font-bold text-gray-900">
                  Student: {rejectingStudent?.name || 'Unknown student'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectingLeave(null)}
                disabled={submittingRejection}
                aria-label="Close rejection dialog"
                className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </header>
            <form onSubmit={submitRejection} className="space-y-5 px-6 py-5">
              <div className="rounded-xl bg-gray-50 p-4 text-sm">
                <p className="mt-1 text-gray-600">{rejectingLeave.type} · {rejectingLeave.start} to {rejectingLeave.end}</p>
              </div>
              <label className="block text-sm font-semibold text-gray-800">
                Reason for rejection <span className="text-red-600">*</span>
                <textarea
                  autoFocus
                  required
                  minLength={3}
                  maxLength={1000}
                  rows={4}
                  value={rejectionReason}
                  onChange={event => setRejectionReason(event.target.value)}
                  placeholder="Explain why this leave request cannot be approved..."
                  className="mt-2 block w-full resize-y rounded-xl border border-gray-300 px-4 py-3 font-normal text-gray-900 outline-none transition focus:border-red-400 focus:ring-4 focus:ring-red-100"
                />
              </label>
              <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => setRejectingLeave(null)}
                  disabled={submittingRejection}
                  className="rounded-xl border border-gray-200 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRejection || rejectionReason.trim().length < 3}
                  className="rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submittingRejection ? 'Submitting…' : 'Reject request'}
                </button>
              </div>
            </form>
          </section>
        </div>,
        document.body
        )
      )}
    </div>
  );
}