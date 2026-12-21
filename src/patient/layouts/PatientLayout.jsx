import React, { useState, useEffect, useRef } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useClinicData } from '../../context/ClinicDataContext.jsx';
import { useNotifications, NOTIFICATION_STYLE, DEFAULT_NOTIFICATION_STYLE } from '../../context/NotificationsContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import { HealNariLogo } from '../../components/HealNariLogo.jsx';
import { PageTransition } from '../../components/PageTransition.jsx';
import { PatientCarePassModal } from '../../components/PatientCarePassModal.jsx';
import { DataErrorBanner } from '../../components/DataErrorBanner.jsx';
import { ModuleAccentBar } from '../../components/ModuleAccentBar.jsx';
import { AppSidebar } from '../../components/AppSidebar.jsx';
import AiChatWidget from '../../tools/AiChatWidget.jsx';
import {
  LayoutDashboard,
  Stethoscope,
  CalendarCheck,
  Sparkles,
  Activity,
  CircleDot,
  FileText,
  Pill,
  Leaf,
  Users,
  CreditCard,
  UserCircle,
  Eye,
  EyeOff,
} from 'lucide-react';

import { triggerHaptic } from '../../lib/haptics.js';

const DEFAULT_ACCENT = '#244C40';

const PATIENT_NAV_CATEGORIES = [
  {
    title: 'Main',
    items: [
      { name: 'Dashboard',       icon: LayoutDashboard, path: '/patient-dashboard',              end: true },
      { name: 'Find Doctors',    icon: Stethoscope,     path: '/patient-dashboard/find-doctor' },
      { name: 'My Appointments', icon: CalendarCheck,   path: '/patient-dashboard/appointments' },
      { name: 'AI Health Hub',   icon: Sparkles,        path: '/patient-dashboard/ai',           badge: 'AI', badgeVariant: 'accent' },
    ],
  },
  {
    title: 'My Health',
    items: [
      { name: 'Cycle Tracker',   icon: CircleDot, path: '/patient-dashboard/fertility' },
      { name: 'Health Tracking', icon: Activity,  path: '/patient-dashboard/tracking' },
      { name: 'Medical History', icon: FileText,  path: '/patient-dashboard/records' },
    ],
  },
  {
    title: 'Documents',
    items: [
      { name: 'Prescriptions',   icon: Pill, path: '/patient-dashboard/prescriptions' },
      { name: 'Lifestyle Plans', icon: Leaf, path: '/patient-dashboard/lifestyle', badge: 'Active' },
    ],
  },
  {
    title: 'Account',
    items: [
      { name: 'Care Circle',        icon: Users,      path: '/patient-dashboard/family' },
      { name: 'Billing & Payments', icon: CreditCard, path: '/patient-dashboard/billing' },
      { name: 'My Profile',         icon: UserCircle, path: '/patient-dashboard/profile' },
    ],
  },
];

// Bottom 5 ergonomic tabs shown on mobile with elevated Center Consult
const BOTTOM_TABS = [
  { name: 'Home',         icon: 'fa-house',          path: '/patient-dashboard' },
  { name: 'Appointments', icon: 'fa-calendar-check', path: '/patient-dashboard/appointments' },
  { name: 'Specialists',  icon: 'fa-user-doctor',    path: '/patient-dashboard/find-doctor', isFab: true },
  { name: 'Tracking',     icon: 'fa-heart-pulse',    path: '/patient-dashboard/tracking' },
  { name: 'Vault',        icon: 'fa-file-medical',   path: '/patient-dashboard/records' },
];

/** "2 hours ago" style relative timestamp for a notification's created_at. */
function timeAgo(iso) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function NotificationsPanel({ notifications, onMarkAllRead, onMarkRead, onClose, panelRef, navigate }) {
  const unread = notifications.filter(n => !n.read).length;

  const handleNotificationClick = (n) => {
    if (!n.read) onMarkRead(n.id);
    onClose();

    // Deep-link to appropriate patient screen based on notification type and data
    const appointmentId = n.data?.appointmentId;
    if (n.type === 'appointment_approved' || n.type === 'payment_due') {
      navigate('/patient-dashboard/appointments?tab=action_required');
    } else if (n.type === 'payment_success' || n.type === 'payment_confirmed') {
      navigate('/patient-dashboard/appointments?tab=upcoming');
    } else if (n.type === 'appointment_cancelled' || n.type === 'call_cancelled') {
      navigate('/patient-dashboard/appointments?tab=past');
    } else if (n.type === 'appointment_rescheduled' || n.type === 'appointment_reminder') {
      navigate('/patient-dashboard/appointments?tab=upcoming');
    } else if (n.type === 'refund_processed' || n.type === 'charge_recorded') {
      navigate('/patient-dashboard/billing');
    } else if (n.type === 'prescription_added' || n.type === 'refill_approved') {
      navigate('/patient-dashboard/prescriptions');
    } else if (n.type === 'lab_report_ready' || n.type === 'lab_report_request') {
      navigate('/patient-dashboard/records');
    } else {
      navigate('/patient-dashboard/appointments');
    }
  };

  return (
    <div ref={panelRef}
      className="absolute right-0 top-full mt-2 w-[calc(100vw-2rem)] max-w-[20rem] bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden"
      style={{ animation: 'slideUp 0.2s ease-out' }}>
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
        <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
          Notifications
          {unread > 0 && <span className="bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full">{unread}</span>}
        </h3>
        <div className="flex items-center gap-2">
          {unread > 0 && <button onClick={onMarkAllRead} className="text-xs text-aubergine-600 font-bold hover:underline">Mark all read</button>}
          <button onClick={onClose} aria-label="Close notifications panel" className="text-slate-500 hover:text-slate-600 ml-1"><i className="fas fa-xmark"></i></button>
        </div>
      </div>
      <div className="max-h-80 overflow-y-auto divide-y divide-slate-50">
        {notifications.length === 0 && (
          <p className="text-sm text-slate-500 text-center py-8">You're all caught up.</p>
        )}
        {notifications.map(n => {
          const style = NOTIFICATION_STYLE[n.type] || DEFAULT_NOTIFICATION_STYLE;
          return (
            <button
              key={n.id}
              type="button"
              onClick={() => handleNotificationClick(n)}
              className={`w-full text-left flex gap-3 p-4 hover:bg-slate-50 transition-colors ${!n.read ? 'bg-aubergine-50/30' : ''}`}
            >
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm flex-shrink-0 ${style.color}`}>
                <i className={`fas ${style.icon}`}></i>
              </div>
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-bold text-slate-800 ${!n.read ? '' : 'text-slate-600'}`}>{n.title}</p>
                <p className="text-xs text-slate-500 truncate">{n.message}</p>
                <p className="text-[10px] text-slate-500 mt-0.5">{timeAgo(n.created_at)}</p>
              </div>
              {!n.read && <div className="w-2 h-2 bg-aubergine-500 rounded-full mt-2 flex-shrink-0"></div>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PatientLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { notifications, unreadCount, markAllRead: markAllReadRemote, markRead } = useNotifications();
  const { loadError, retryLoad, patients, appointments } = useClinicData();
  const own = patients?.[0];

  const [avatarError, setAvatarError] = useState(false);
  const rawAvatarUrl = user?.avatarUrl || user?.avatar_url || user?.profile?.avatar_url || own?.avatarUrl || user?.photo;
  useEffect(() => {
    setAvatarError(false);
  }, [rawAvatarUrl]);
  const userAvatarUrl = !avatarError && rawAvatarUrl ? rawAvatarUrl : null;
  const userInitials = (user?.name || own?.name || 'Priya Sharma')
    .split(' ')
    .filter(Boolean)
    .map(n => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'PS';

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('healnari_sidebar_collapsed') === 'true');
  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('healnari_sidebar_collapsed', String(next));
      return next;
    });
  };
  const [notifOpen, setNotifOpen] = useState(false);
  const [carePassOpen, setCarePassOpen] = useState(false);
  const [hoveredColor, setHoveredColor] = useState(null);
  const notifRef = useRef(null);
  const notifBtnRef = useRef(null);

  // Close notification panel on outside click
  useEffect(() => {
    const handler = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target) && !notifBtnRef.current?.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Close mobile sidebar on route change
  useEffect(() => { setMobileSidebarOpen(false); }, [location.pathname]);

  const markAllRead = () => {
    markAllReadRemote();
    toast('All notifications marked as read.', 'success');
  };

  const [discreet, setDiscreet] = useState(localStorage.getItem('discreet_mode') === 'true');
  useEffect(() => {
    const handler = () => setDiscreet(localStorage.getItem('discreet_mode') === 'true');
    window.addEventListener('discreet_mode_changed', handler);
    return () => window.removeEventListener('discreet_mode_changed', handler);
  }, []);

  const toggleDiscreet = () => {
    const next = !discreet;
    localStorage.setItem('discreet_mode', next ? 'true' : 'false');
    window.dispatchEvent(new Event('discreet_mode_changed'));
    toast(next ? 'Discreet mode enabled.' : 'Discreet mode disabled.', 'info');
  };

  const handleLogout = () => {
    logout();
    toast('Signed out. See you soon!', 'info');
    navigate('/');
  };

  return (
    <div className="flex h-screen h-[100dvh] overflow-hidden font-sans bg-[#F6F4EC]">
      <AppSidebar
        homePath="/patient-dashboard"
        roleLabel="Patient Portal"
        categories={PATIENT_NAV_CATEGORIES}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        user={{ name: user?.name || own?.name || 'Care Member' }}
        userSubtitle="Care Member"
        avatarUrl={userAvatarUrl}
        onProfileClick={() => navigate('/patient-dashboard/profile')}
        onLogout={handleLogout}
        helpPath="/patient-dashboard/family"
        footerExtras={
          <button
            type="button"
            onClick={toggleDiscreet}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium transition-colors ${
              discreet
                ? 'bg-[#EBF1EE] text-[#244C40]'
                : 'text-[#58685F] hover:bg-[#F2F6F4] hover:text-[#26352F]'
            }`}
          >
            {discreet ? (
              <EyeOff className="w-[17px] h-[17px] shrink-0" strokeWidth={1.75} />
            ) : (
              <Eye className="w-[17px] h-[17px] shrink-0" strokeWidth={1.75} />
            )}
            <span className="truncate">{discreet ? 'Discreet Mode: ON' : 'Discreet Mode'}</span>
          </button>
        }
      />

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <ModuleAccentBar color={hoveredColor || DEFAULT_ACCENT} className="rounded-none" />
        {/* Topbar */}
        <header className="h-16 border-b border-[#E5E9E3] bg-white/95 backdrop-blur-md flex items-center justify-between px-3 sm:px-4 md:px-6 shrink-0">
          {/* Mobile hamburger */}
          <button
            aria-label="Open navigation menu"
            className="md:hidden w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-aubergine-700 hover:bg-aubergine-50 active:scale-95 transition-all mr-1.5 touch-target"
            onClick={() => setMobileSidebarOpen(true)}
          >
            <i className="fas fa-bars text-lg"></i>
          </button>

          {/* Page breadcrumb (desktop) */}
          <div className="hidden md:flex items-center text-sm text-slate-500">
            <span className="text-aubergine-700 font-bold">Patient Portal</span>
            {location.pathname !== '/patient-dashboard' && (
              <>
                <i className="fas fa-chevron-right text-[10px] mx-2 text-slate-300"></i>
                <span className="text-slate-600 font-semibold capitalize">
                  {location.pathname.split('/').pop().replace('-', ' ')}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 md:gap-3 ml-auto shrink-0">
            {/* Discreet mode (desktop only) */}
            <button
              onClick={() => {
                const next = !discreet;
                localStorage.setItem('discreet_mode', next ? 'true' : 'false');
                window.dispatchEvent(new Event('discreet_mode_changed'));
                toast(next ? 'Discreet mode on.' : 'Discreet mode off.', 'info');
              }}
              className={`hidden md:flex w-9 h-9 rounded-full transition-all items-center justify-center border text-sm ${discreet ? 'bg-aubergine-100 border-aubergine-200 text-aubergine-700' : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-aubergine-50 hover:border-aubergine-100 hover:text-aubergine-600'}`}
              title={discreet ? 'Disable Discreet Mode' : 'Enable Discreet Mode'}>
              <i className={`fas ${discreet ? 'fa-eye-slash' : 'fa-eye'}`}></i>
            </button>

            {/* Care Pass */}
            <button
              onClick={() => setCarePassOpen(true)}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 border bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE] hover:bg-[#DCE7E1] active:scale-95"
              title="My Emergency Care Pass & Health QR"
            >
              <i className="fas fa-id-card text-[#244C40] text-xs"></i>
              <span className="hidden sm:inline">Care Pass</span>
            </button>

            {/* Notifications */}
            <div className="relative">
              <button ref={notifBtnRef}
                onClick={() => setNotifOpen(!notifOpen)}
                className="relative w-9 h-9 rounded-full bg-slate-100 border border-slate-200 text-slate-600 hover:bg-aubergine-50 hover:text-aubergine-600 transition-colors flex items-center justify-center">
                <i className="fas fa-bell text-sm"></i>
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-rose-500 text-white rounded-full border-2 border-white text-[9px] font-black flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <NotificationsPanel
                  notifications={notifications}
                  onMarkAllRead={markAllRead}
                  onMarkRead={markRead}
                  onClose={() => setNotifOpen(false)}
                  panelRef={notifRef}
                  navigate={navigate}
                />
              )}
            </div>

            {/* Profile */}
            <div
              className="flex items-center gap-2 md:gap-3 border-l border-slate-200 pl-2 md:pl-4 cursor-pointer group"
              onClick={() => navigate('/patient-dashboard/profile')}>
              <div className="w-9 h-9 rounded-full bg-aubergine-100 text-aubergine-700 flex items-center justify-center font-bold text-xs group-hover:ring-2 group-hover:ring-aubergine-400 transition-all overflow-hidden border border-aubergine-200/80 shrink-0 shadow-2xs">
                {userAvatarUrl ? (
                  <img
                    src={userAvatarUrl}
                    alt={user?.name || 'Profile'}
                    className="w-full h-full object-cover"
                    style={{ imageRendering: '-webkit-optimize-contrast', transform: 'translateZ(0)' }}
                    loading="eager"
                    decoding="sync"
                    onError={() => setAvatarError(true)}
                  />
                ) : (
                  <span>{userInitials}</span>
                )}
              </div>
              <div className="hidden lg:block text-xs">
                <p className="font-bold text-slate-800 leading-tight">{user?.name || own?.name || 'Priya Sharma'}</p>
                <p className="text-slate-500">Care Member</p>
              </div>
              <i className="fas fa-chevron-down text-[10px] text-slate-500 hidden lg:block"></i>
            </div>
          </div>
        </header>

        {/* Dynamic Content */}
        <main className={`flex-1 overflow-y-auto min-w-0 w-full max-w-full p-3.5 sm:p-5 md:p-6 pb-28 md:pb-6 transition-all duration-100 ${discreet ? 'discreet-blur' : ''}`}>
          {loadError && <DataErrorBanner message={loadError} onRetry={retryLoad} />}
          <PageTransition />
        </main>
      </div>

      {/* iOS/Android Styled Floating Frosted-Glass Mobile Bottom Dock */}
      <nav className="md:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom,0.75rem))] inset-x-2 sm:inset-x-4 z-50 pointer-events-none">
        <div className="mobile-floating-dock pointer-events-auto rounded-3xl border border-white/60 px-1 py-1.5 flex items-center justify-around shadow-[0_12px_35px_rgba(42,22,71,0.18)] gap-1">
          {BOTTOM_TABS.map(tab => (
            <NavLink
              key={tab.path}
              to={tab.path}
              end={tab.path === '/patient-dashboard'}
              onClick={() => triggerHaptic(tab.isFab ? 'medium' : 'light')}
              className={({ isActive }) =>
                `relative flex flex-col items-center justify-center transition-all duration-200 ${
                  tab.isFab ? '-mt-6' : 'flex-1 py-1 px-0.5'
                } ${isActive ? 'text-aubergine-700 font-extrabold' : 'text-slate-500 font-medium'}`
              }
            >
              {({ isActive }) => (
                <>
                  {tab.isFab ? (
                    <div className="flex flex-col items-center group">
                      <div className="w-12 h-12 rounded-2xl bg-[#244C40] hover:bg-[#1B3B31] text-white flex items-center justify-center text-lg shadow-lg shadow-[#244C40]/25 ring-4 ring-white transition-transform active:scale-90">
                        <i className={`fas ${tab.icon}`}></i>
                      </div>
                      <span className="text-[10px] font-bold text-[#244C40] mt-1 tracking-tight whitespace-nowrap">
                        {tab.name}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className={`w-10 h-8 rounded-xl flex items-center justify-center transition-all ${
                        isActive ? 'bg-aubergine-100/90 text-aubergine-700 scale-105 shadow-2xs' : 'text-slate-500 active:scale-95'
                      }`}>
                        <i className={`fas ${tab.icon} text-[15px]`}></i>
                      </div>
                      <span className="text-[9px] sm:text-[10px] tracking-tight leading-none mt-0.5 whitespace-nowrap truncate w-full text-center">{tab.name}</span>
                      {isActive && (
                        <div className="w-1 h-1 rounded-full bg-aubergine-600 mt-0.5"></div>
                      )}
                    </>
                  )}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>

      <AiChatWidget context="patient" />
      <PatientCarePassModal
        isOpen={carePassOpen}
        onClose={() => setCarePassOpen(false)}
        patient={patients?.[0]}
        doctorName={appointments?.[0]?.doctorName || 'Dr. Sarah Mitchell'}
      />
    </div>
  );
}

export default PatientLayout;
