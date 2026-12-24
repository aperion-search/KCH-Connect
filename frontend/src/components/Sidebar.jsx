import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';

export default function Sidebar() {
  const { activeTab, setActiveTab, currentUser, handleLogout } = useApp();
  const [isDrawerOpen, setIsDrawerOpen] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  const navRef = useRef(null);
  const toggleRef = useRef(null);

  useEffect(() => {
    if (!isDrawerOpen) return undefined;
    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        setIsDrawerOpen(false);
        window.requestAnimationFrame(() => toggleRef.current?.focus());
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    navRef.current?.querySelector('button')?.focus();
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDrawerOpen]);

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: 'fa-chart-pie' }
  ];

  if (currentUser?.role === 'admin') {
    navItems.splice(1, 0,
      { id: 'attendance', label: 'Attendance', icon: 'fa-clipboard-user' },
      { id: 'hifz-attendance', label: 'Hifz Attendance', icon: 'fa-book-quran' },
      { id: 'alumni-hifz-attendance', label: 'Alumni Attendance', icon: 'fa-user-graduate' },
      { id: 'leaves', label: 'Leaves', icon: 'fa-envelope-open-text' },
      { id: 'announcements', label: 'Announcements', icon: 'fa-bullhorn' },
      { id: 'gallery', label: 'Gallery', icon: 'fa-images' },
      { id: 'management', label: 'Management', icon: 'fa-user-gear' }
    );
  } else if (currentUser?.role === 'teacher') {
    navItems.splice(1, 0,
      { id: 'attendance', label: 'Attendance', icon: 'fa-clipboard-user' },
      { id: 'leaves', label: 'Leaves', icon: 'fa-envelope-open-text' },
      { id: 'students', label: 'Students', icon: 'fa-users' },
      { id: 'announcements', label: 'Announcements', icon: 'fa-bullhorn' },
      { id: 'gallery', label: 'Gallery', icon: 'fa-images' }
    );
  } else if (currentUser?.role === 'muhaffez') {
    navItems.splice(1, 0,
      { id: 'attendance', label: 'My Attendance', icon: 'fa-clipboard-user' },
      { id: 'hifz-attendance', label: 'Hifz Attendance', icon: 'fa-book-quran' },
      { id: 'alumni-hifz-attendance', label: 'Alumni Attendance', icon: 'fa-user-graduate' },
      { id: 'leaves', label: 'Leaves', icon: 'fa-envelope-open-text' },
      { id: 'students', label: 'My Students', icon: 'fa-users' },
      { id: 'announcements', label: 'Announcements', icon: 'fa-bullhorn' }
    );
  } else if (currentUser?.role === 'alumni') {
    navItems.splice(1, 0,
      { id: 'alumni-hifz-attendance', label: 'My Hifz Attendance', icon: 'fa-user-graduate' },
      { id: 'leaves', label: 'Leaves', icon: 'fa-envelope-open-text' },
      { id: 'announcements', label: 'Announcements', icon: 'fa-bullhorn' },
      { id: 'gallery', label: 'Gallery', icon: 'fa-images' }
    );
  } else if (currentUser?.role === 'student') {
    navItems.splice(1, 0,
      { id: 'attendance', label: 'Attendance', icon: 'fa-clipboard-user' },
      { id: 'hifz-attendance', label: 'Hifz Attendance', icon: 'fa-book-quran' },
      { id: 'leaves', label: 'Leaves', icon: 'fa-envelope-open-text' },
      { id: 'announcements', label: 'Announcements', icon: 'fa-bullhorn' },
      { id: 'gallery', label: 'Gallery', icon: 'fa-images' }
    );
  }

  const handleNavClick = (id) => {
    setActiveTab(id);
    if (window.matchMedia('(max-width: 767px)').matches) closeDrawer();
  };

  const closeDrawer = () => {
    setIsDrawerOpen(false);
    window.requestAnimationFrame(() => toggleRef.current?.focus());
  };

  return (
    <>
      <button
        ref={toggleRef}
        onClick={() => setIsDrawerOpen(true)}
        aria-label="Open navigation menu"
        aria-expanded={isDrawerOpen}
        tabIndex={isDrawerOpen ? -1 : 0}
        className={`fixed top-3 left-4 z-[60] bg-madrasa-blue text-madrasa-lightgold p-2.5 rounded-xl shadow-lg border border-madrasa-gold/30 focus:outline-none focus:ring-2 focus:ring-madrasa-gold ${isDrawerOpen ? 'invisible' : ''}`}
      >
          <i className="fa-solid fa-bars text-xl"></i>
      </button>

      {isDrawerOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 transition-opacity md:hidden"
          onClick={closeDrawer}
        ></div>
      )}

      <nav className={`
        fixed inset-y-0 left-0 z-50
        bg-white border-r border-gray-200
        w-72 max-w-[85vw]
        flex flex-col justify-between
        shadow-2xl
        transform transition-transform duration-300 ease-in-out
        ${isDrawerOpen ? 'translate-x-0' : '-translate-x-full'}
        flex-shrink-0
      `} ref={navRef} aria-label="Main navigation" aria-hidden={!isDrawerOpen}>
        <div>
          <div className="h-16 flex items-center justify-between px-4 border-b border-gray-100 bg-madrasa-blue">
            <div className="flex items-center">
              <div className="flex items-center justify-center w-9 h-9 mr-2">
                <img
                  src="/logo.png"
                  alt="Logo"
                  className="w-full h-full object-contain drop-shadow-[0_0_8px_rgba(212,175,55,0.4)]"
                  onError={(e) => { e.target.style.display = 'none'; }}
                />
              </div>
              <span className="font-bold text-[11px] text-madrasa-lightgold uppercase leading-tight tracking-wider">
                Madrasa Wajihiyah
              </span>
            </div>
            <button
              onClick={closeDrawer}
              aria-label="Close navigation menu"
              tabIndex={isDrawerOpen ? 0 : -1}
              className="text-madrasa-lightgold hover:text-white p-2"
            >
              <i className="fa-solid fa-xmark text-xl"></i>
            </button>
          </div>

          <div className="mt-6 flex flex-col space-y-2 px-3">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  tabIndex={isDrawerOpen ? 0 : -1}
                  className={`flex items-center justify-start px-4 py-3 rounded-xl font-medium transition-colors ${
                    isActive
                      ? 'text-primary-600 bg-primary-50 font-semibold shadow-sm'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  <i className={`fa-solid ${item.icon} w-6 text-center text-lg`}></i>
                  <span className="ml-3">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 border-t border-gray-100 bg-gray-50/50">
          <div className="flex items-center justify-between text-sm text-gray-600 w-full">
            <div className="flex items-center overflow-hidden">
              <i className="fa-solid fa-circle-user w-6 text-center text-gray-400 text-lg"></i>
              <span className="ml-2 font-medium truncate">
                {currentUser?.name || 'User'}
              </span>
            </div>
            <button
              onClick={handleLogout}
              tabIndex={isDrawerOpen ? 0 : -1}
              className="text-red-500 hover:text-red-700 bg-red-50 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
              title="Sign Out"
            >
              <i className="fa-solid fa-power-off"></i>
            </button>
          </div>
        </div>
      </nav>
    </>
  );
}
