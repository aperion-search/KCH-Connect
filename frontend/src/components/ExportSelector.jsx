import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import CustomDropdown from './CustomDropdown';
import { useApp } from '../context/AppContext';

const fieldOptions = {
  students: ['id', 'rollId', 'name', 'grade', 'division', 'phone', 'email', 'gender', 'hifzStatus'],
  teachers: ['id', 'name', 'phone', 'email', 'assignedClasses'],
  muhaffezin: ['id', 'name', 'phone', 'studentIds'],
  alumni: ['id', 'rollId', 'name', 'phone', 'email', 'gender', 'hifzStatus'],
  attendance: ['date', 'studentId', 'status'],
  'hifz-attendance': ['date', 'studentId', 'status'],
  leaves: ['id', 'sId', 'type', 'reason', 'start', 'end', 'status', 'submittedAt'],
  gallery: ['id', 'name', 'date'],
  announcements: ['id', 'title', 'message', 'date', 'author']
};

export default function ExportSelector({
  title,
  types,
  defaultType,
  directMonthly = false,
  month: selectedMonth,
  classify: selectedClassify = 'All'
}) {
  const { currentUser, showToast, students } = useApp();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState(defaultType || types[0]);
  const [format, setFormat] = useState('xlsx');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [classify, setClassify] = useState('All');
  const [fields, setFields] = useState([]);
  const [attendanceExportLayout, setAttendanceExportLayout] = useState('detailed');
  const [exporting, setExporting] = useState(false);
  const showMonthExport = type === 'attendance' || type === 'hifz-attendance';
  const monthlySummary = showMonthExport && attendanceExportLayout === 'monthly';
  const options = fieldOptions[type] || [];

  if (currentUser?.role !== 'admin') return null;

  const download = async (monthlyOverride = monthlySummary, monthOverride = month, classifyOverride = classify) => {
    setExporting(true);
    try {
      const monthly = monthlyOverride;
      const query = new URLSearchParams();
      if (fields.length) query.set('fields', fields.join(','));
      query.set('format', format);
      if (fromDate) query.set('fromDate', fromDate);
      if (toDate) query.set('toDate', toDate);
      if (classifyOverride !== 'All') query.set('classify', classifyOverride);
      let url = `/api/download/data/${encodeURIComponent(type)}?${query.toString()}`;
      if (monthly) url = `/api/download/attendance/monthly?month=${encodeURIComponent(monthOverride || month)}&type=${encodeURIComponent(type)}&classify=${encodeURIComponent(classifyOverride)}`;
      const response = await axios.get(url, { responseType: 'blob' });
      const blob = response.data instanceof Blob
        ? response.data
        : new Blob([response.data], { type: response.headers['content-type'] });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = monthly ? `${type}-${monthOverride || month}.xlsx` : `${type}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setOpen(false);
    } catch (error) {
      showToast(error.response?.data?.error || 'Export failed.', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="relative">
      {directMonthly ? (
        <button
          type="button"
          disabled={exporting}
          onClick={() => download(true, selectedMonth, selectedClassify)}
          className="admin-export-trigger px-4 py-2 rounded-lg bg-primary-600 text-white font-semibold text-sm hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:cursor-wait disabled:opacity-60"
        >
          {exporting ? 'Preparing export…' : title}
        </button>
      ) : (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(value => !value)}
          className="admin-export-trigger px-4 py-2 rounded-lg bg-primary-600 text-white font-semibold text-sm hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          {title}
        </button>
      )}
      {open && (
        createPortal(
          <div
            className="fixed inset-0 z-[90] bg-slate-950/25 backdrop-blur-[2px]"
            onMouseDown={event => {
              if (event.target === event.currentTarget) setOpen(false);
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-label={title}
              className="admin-export-dialog absolute right-4 top-20 max-h-[calc(100dvh-6rem)] w-[min(92vw,24rem)] overflow-y-auto rounded-2xl border border-white/60 p-5 shadow-2xl sm:right-8 sm:top-24"
            >
            <header className="flex items-center justify-between">
              <h2 className="font-bold text-gray-900">{title}</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close export options" className="text-gray-500 p-1">×</button>
            </header>
            <label className="block text-sm font-medium text-gray-700">
              Data to export
              <CustomDropdown options={types} value={type} onChange={next => { setType(next); setFields([]); }} className="mt-1" />
            </label>
            {showMonthExport && (
              <label className="block text-sm font-medium text-gray-700">
                Export layout
                <select
                  value={attendanceExportLayout}
                  onChange={event => setAttendanceExportLayout(event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
                >
                  <option value="detailed">Detailed records (date and status)</option>
                  <option value="monthly">Monthly calendar</option>
                </select>
              </label>
            )}
            {monthlySummary && (
              <label className="block text-sm font-medium text-gray-700">
                Month
                <input type="month" value={month} onChange={event => setMonth(event.target.value)} className="block mt-1 w-full border border-gray-300 rounded-lg px-3 py-2" />
              </label>
            )}
            {((
              ['attendance', 'hifz-attendance'].includes(type) && !monthlySummary
            ) || type === 'leaves') && (
              <div className="grid grid-cols-2 gap-3">
                <label className="text-sm font-medium text-gray-700">From
                  <input type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} className="mt-1 w-full border border-gray-300 rounded-lg px-2 py-2" />
                </label>
                <label className="text-sm font-medium text-gray-700">To
                  <input type="date" value={toDate} onChange={event => setToDate(event.target.value)} className="mt-1 w-full border border-gray-300 rounded-lg px-2 py-2" />
                </label>
              </div>
            )}
            {['students', 'attendance', 'hifz-attendance', 'leaves'].includes(type) && (
              <label className="block text-sm font-medium text-gray-700">
                Classify
                <CustomDropdown
                  options={['All', ...new Set(students.map(student => String(student.grade || '')).filter(Boolean))]}
                  value={classify}
                  onChange={setClassify}
                  className="mt-1"
                />
              </label>
            )}
            {options.length > 0 && !monthlySummary && (
              <fieldset>
                <legend className="text-sm font-medium text-gray-700 mb-2">Fields (leave all unchecked to include all available fields)</legend>
                <div className="grid grid-cols-2 gap-2 max-h-32 overflow-y-auto">
                  {options.map(field => (
                    <label key={field} className="flex items-center gap-2 text-xs text-gray-700">
                      <input
                        type="checkbox"
                        checked={fields.includes(field)}
                        onChange={event => setFields(current => event.target.checked ? [...current, field] : current.filter(item => item !== field))}
                      />
                      {field}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <label className="block text-sm font-medium text-gray-700">
              Format
              <CustomDropdown
                options={monthlySummary ? ['xlsx'] : ['xlsx', 'csv']}
                value={monthlySummary ? 'xlsx' : format}
                onChange={setFormat}
                className="mt-1"
              />
            </label>
            <button type="button" disabled={exporting} onClick={download} className="w-full px-4 py-2.5 bg-green-700 text-white rounded-lg font-bold disabled:opacity-60">
              {exporting ? 'Preparing export…' : 'Download'}
            </button>
          </section>
          </div>,
          document.body
        )
      )}
    </div>
  );
}
