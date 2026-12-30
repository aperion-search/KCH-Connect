import React, { lazy, Suspense, useState } from 'react';
import { useApp } from './context/AppContext';
import Sidebar from './components/Sidebar';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import Attendance from './components/Attendance';
import Leaves from './components/Leaves';
import Announcements from './components/Announcements';
import Management from './components/Management';
import Gallery from './components/Gallery';
import Students from './components/Students';

const AppLanding = lazy(() => import('./components/AppLanding'));

export default function App() {
  const { currentUser, activeTab, setActiveTab, loading, toasts, syncStatus, currentDate, handleLogout, refreshData } = useApp();
  const [syncing, setSyncing] = useState(false);

  const handleSync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await refreshData();
    } finally {
      setSyncing(false);
    }
  };

  // Toast notifications component
  const ToastContainer = () => (
    <div id="toast-container" className="fixed top-4 right-4 z-[110] flex flex-col gap-2 pointer-events-none">
      {toasts.map(toast => (
        <div
          key={toast.id}
          className={`flex items-center p-4 border rounded-lg shadow-lg transform transition-all duration-300 animate-fade-in ${
            toast.type === 'error' ? 'bg-red-600 border-red-700' : toast.type === 'info' ? 'bg-blue-600 border-blue-700' : 'bg-gray-900 border-gray-800'
          } text-white max-w-sm w-full mx-4`}
        >
          <span className="text-sm font-medium">{toast.message}</span>
        </div>
      ))}
    </div>
  );

  if (window.location.pathname === '/app') {
    return (
      <Suspense fallback={<div className="min-h-screen animate-pulse bg-slate-50 p-8"><div className="mx-auto max-w-5xl space-y-4"><div className="h-10 w-1/2 rounded bg-slate-200" /><div className="h-64 rounded-2xl bg-slate-200" /><div className="h-32 rounded-2xl bg-slate-200" /></div></div>}>
        <AppLanding />
      </Suspense>
    );
  }

  if (!currentUser) {
    return (
      <>
        <Login />
        <ToastContainer />
      </>
    );
  }

  return (
    <div className="h-screen w-full flex flex-col overflow-hidden bg-gradient-to-br from-slate-100 via-blue-50 to-amber-50 text-gray-800">
      <div className="flex flex-1 h-full relative overflow-hidden">
        <Sidebar />

        <main className="flex-1 flex flex-col h-full relative overflow-hidden bg-gradient-to-br from-blue-50/40 via-transparent to-amber-50/50">
          <header className="bg-madrasa-blue h-16 border-b border-madrasa-gold/30 flex items-center justify-between px-4 sm:px-6 z-20 shadow-md flex-shrink-0">
            <div className="flex min-w-0 items-center pl-14 sm:pl-0">
              <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-madrasa-blue p-1 sm:mr-2">
                <img src="/logo.png" alt="Logo" className="w-full h-full object-contain" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-madrasa-lightgold">KCH Connect</p>
                <p className="hidden truncate text-[10px] text-madrasa-gold/80 sm:block">Madrasa Wajihiyah Khachroad</p>
              </div>
            </div>
            <div className="flex flex-shrink-0 items-center gap-2 sm:gap-4">
              <span className="hidden text-xs font-medium text-madrasa-lightgold/80 lg:block" aria-live="polite">{syncStatus}</span>
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing || loading}
                className="inline-flex items-center gap-2 rounded-lg border border-madrasa-gold/40 bg-madrasa-gold px-3 py-2 text-xs font-bold text-madrasa-blue transition hover:bg-yellow-400 disabled:cursor-wait disabled:opacity-70 sm:px-4 sm:text-sm"
                aria-label="Sync and refresh application data"
              >
                <i className={`fa-solid fa-rotate-right ${syncing ? 'animate-spin' : ''}`} aria-hidden="true"></i>
                <span>{syncing ? 'Syncing…' : 'Sync'}</span>
              </button>
              <button
                onClick={handleLogout}
                className="rounded-lg bg-red-900/40 px-3 py-2 text-xs font-bold text-red-200 transition hover:bg-red-800/60 sm:text-sm"
                aria-label="Sign out"
              >
                <i className="fa-solid fa-power-off" aria-hidden="true"></i>
                <span className="ml-2 hidden sm:inline">Sign out</span>
              </button>
            </div>
          </header>

          {/* Content Area */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-8 w-full max-w-6xl mx-auto pb-8 flex flex-col justify-between">
            <div className="flex-1">
              {loading ? (
                <div className="flex items-center justify-center h-full">
                  <i className="fa-solid fa-spinner fa-spin text-4xl text-primary-600"></i>
                </div>
              ) : (
                <>
                  {activeTab === 'dashboard' && <Dashboard />}
                  {activeTab === 'attendance' && <Attendance />}
                  {activeTab === 'hifz-attendance' && <Attendance hifz />}
                  {activeTab === 'alumni-hifz-attendance' && <Attendance alumni />}
                  {activeTab === 'leaves' && <Leaves />}
                  {activeTab === 'announcements' && <Announcements />}
                  {activeTab === 'management' && <Management />}
                  {activeTab === 'gallery' && <Gallery />}
                  {activeTab === 'students' && <Students />}
                </>
              )}
            </div>

            {/* Footer */}
            <footer className="mt-12 pt-6 border-t border-gray-200 text-center text-xs text-gray-500 pb-16 sm:pb-2">
              <p className="font-bold text-gray-700">KCH Connect — Madrasa Wajihiyah Khachroad</p>
              <p className="mt-1 text-gray-600">Designed & Powered by - <span className="font-bold text-gray-900">Burhanuddin Badnagarwala</span></p>
            </footer>
          </div>
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}
