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
import { useSidebarState } from '../../hooks/useSidebarState.js';
import AiChatWidget from '../../tools/AiChatWidget.jsx';
import {
  LayoutDashboard,
  Home,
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
  Menu,
  MessageCircle,
  QrCode,
  ChevronRight,
  ChevronDown,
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
      { name: 'Lifestyle Plans', icon: Leaf, path: '/patient-dashboard/lifestyle' },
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

// Primary patient destinations; secondary health tools remain in the sidebar.
const BOTTOM_TABS = [
  { name: 'Home', icon: Home, path: '/patient-dashboard' },
  { name: 'Find Care', icon: Stethoscope, path: '/patient-dashboard/find-doctor' },
  { name: 'Visits', icon: CalendarCheck, path: '/patient-dashboard/appointments' },
  { name: 'Health', icon: Activity, path: '/patient-dashboard/tracking' },
  { name: 'Profile', icon: UserCircle, path: '/patient-dashboard/profile' },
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

function NotificationsPanel({ notifications, onMarkAllRead, onMarkRead, onClose, panelRef, navigate, hasMore, loadMore, loading, loadingMore, loadError, onRetry }) {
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
    <div id="patient-notification-panel" ref={panelRef} role="dialog" aria-label="Notifications"
      className="absolute right-0 top-full mt-2 w-full sm:w-[20rem] max-w-[20rem] bg-white rounded-2xl shadow-2xl border border-slate-200 z-[60] overflow-hidden overflow-y-auto"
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
        {loading && notifications.length === 0 && (
          <p className="text-sm text-slate-500 text-center py-8"><i className="fas fa-spinner fa-spin mr-2 text-forest-600"></i>Loading notifications…</p>
        )}
        {loadError && notifications.length === 0 && (
          <div className="text-center px-4 py-7">
            <p className="text-sm text-rose-700">{loadError}</p>
            <button type="button" onClick={onRetry} className="mt-2 text-xs font-bold text-forest-700 hover:underline">Try again</button>
          </div>
        )}
        {!loading && !loadError && notifications.length === 0 && (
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
        {loadError && notifications.length > 0 && (
          <div className="px-4 py-2 text-center text-xs text-rose-700">
            {loadError} <button type="button" onClick={onRetry} className="font-bold underline">Retry</button>
          </div>
        )}
        {hasMore && (
          <div className="px-4 py-3 text-center border-t border-slate-100">
            <button type="button" onClick={loadMore} disabled={loadingMore} className="min-h-10 text-xs font-bold text-forest-700 disabled:text-slate-400">
              {loadingMore ? <><i className="fas fa-spinner fa-spin mr-1.5"></i>Loading…</> : 'Load older notifications'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function PatientLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { notifications, unreadCount, markAllRead: markAllReadRemote, markRead, hasMore, loadMore, loading: notificationsLoading, loadingMore, loadError: notificationsError, refreshNotifications } = useNotifications();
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
  const [sidebarCollapsed, toggleSidebarCollapse] = useSidebarState('healnari_sidebar_collapsed');
  const [notifOpen, setNotifOpen] = useState(false);
  const [carePassOpen, setCarePassOpen] = useState(false);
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

  const markAllRead = async () => {
    const updated = await markAllReadRemote();
    toast(updated ? 'All notifications marked as read.' : 'Could not update notifications. Please try again.', updated ? 'success' : 'error');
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
    <div className="flex h-[100dvh] overflow-hidden font-sans bg-[#F6F4EC]">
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
        <ModuleAccentBar color={DEFAULT_ACCENT} className="rounded-none" />
        {/* Topbar */}
        <header className="h-16 border-b border-[#E5E9E3] bg-white/95 backdrop-blur-md flex items-center justify-between px-3 sm:px-4 md:px-6 shrink-0">
          {/* Mobile hamburger */}
          <button
            aria-label="Open navigation menu"
            className="md:hidden w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#244C40] hover:bg-[#EBF1EE] active:scale-95 transition-all mr-1.5"
            onClick={() => setMobileSidebarOpen(true)}
          >
            <Menu className="w-5 h-5" strokeWidth={2} />
          </button>

          {/* Page breadcrumb (desktop) */}
          <div className="hidden md:flex items-center text-sm text-slate-500">
            <span className="text-[#244C40] font-bold">Patient Portal</span>
            {location.pathname !== '/patient-dashboard' && (
              <>
                <ChevronRight className="w-3.5 h-3.5 mx-1.5 text-slate-400" />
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
              aria-label={discreet ? 'Disable Discreet Mode' : 'Enable Discreet Mode'}
              className={`hidden md:flex w-9 h-9 rounded-full transition-all items-center justify-center border text-sm ${discreet ? 'bg-[#EBF1EE] border-[#C8D9CE] text-[#244C40]' : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-[#EBF1EE] hover:border-[#C8D9CE] hover:text-[#244C40]'}`}
              title={discreet ? 'Disable Discreet Mode' : 'Enable Discreet Mode'}>
              {discreet ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>

            {/* Care Pass */}
            <button
              onClick={() => setCarePassOpen(true)}
              aria-label="Open Care Pass"
              className="min-w-[44px] min-h-[44px] sm:min-h-0 sm:h-9 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 border bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE] hover:bg-[#DCE7E1] active:scale-95"
              title="My Emergency Care Pass & Health QR"
            >
              <QrCode className="w-4 h-4 text-[#244C40] shrink-0" strokeWidth={2} />
              <span className="hidden sm:inline">Care Pass</span>
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                ref={notifBtnRef}
                aria-label="Open notifications"
                aria-expanded={notifOpen}
                aria-controls="patient-notification-panel"
                onClick={() => setNotifOpen(!notifOpen)}
                className="relative w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-slate-100 border border-slate-200 text-slate-600 hover:bg-[#EBF1EE] hover:text-[#244C40] transition-colors flex items-center justify-center"
              >
                <MessageCircle className="w-4 h-4" strokeWidth={2} />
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
                  hasMore={hasMore}
                  loadMore={loadMore}
                  loading={notificationsLoading}
                  loadingMore={loadingMore}
                  loadError={notificationsError}
                  onRetry={refreshNotifications}
                />
              )}
            </div>

            {/* Profile */}
            <button
              type="button"
              aria-label="Open your profile"
              className="flex items-center gap-2 md:gap-3 border-l border-slate-200 pl-2 md:pl-4 cursor-pointer group min-h-[44px] text-left"
              onClick={() => navigate('/patient-dashboard/profile')}>
              <div className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-[#EBF1EE] text-[#244C40] flex items-center justify-center font-bold text-xs group-hover:ring-2 group-hover:ring-[#244C40]/40 transition-all overflow-hidden border border-[#C8D9CE] shrink-0 shadow-2xs">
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
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 hidden lg:block" />
            </button>
          </div>
        </header>

        {/* Dynamic Content */}
        <main className={`flex-1 overflow-y-auto overscroll-contain min-w-0 w-full max-w-full p-3.5 sm:p-5 md:p-6 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] md:pb-6 transition-all duration-100 ${discreet ? 'discreet-blur' : ''}`}>
          {loadError && <DataErrorBanner message={loadError} onRetry={retryLoad} />}
          <PageTransition />
        </main>
      </div>

      {/* iOS/Android Styled Floating Frosted-Glass Mobile Bottom Dock */}
      <nav aria-label="Mobile quick navigation" className="md:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom,0.75rem))] inset-x-2 sm:inset-x-4 z-50 pointer-events-none">
        <div className="mobile-floating-dock pointer-events-auto rounded-2xl border border-[#E5E9E3] px-1 py-1.5 flex items-center justify-around gap-0.5">
          {BOTTOM_TABS.map(tab => {
            const TabIcon = tab.icon;
            return (
              <NavLink
                key={tab.path}
                to={tab.path}
                end={tab.path === '/patient-dashboard'}
                onClick={() => triggerHaptic(tab.isFab ? 'medium' : 'light')}
                className={({ isActive }) =>
                  `relative flex min-h-12 min-w-[44px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 transition-colors duration-200 ${isActive ? 'bg-[#EBF1EE] text-[#244C40] font-bold' : 'text-[#58685F] font-medium hover:bg-[#F2F6F4]'}`
                }
              >
                {({ isActive }) => (
                  <>
                    <TabIcon className="w-4 h-4 shrink-0" strokeWidth={isActive ? 2.25 : 1.85} />
                    <span className="text-[10.5px] leading-tight whitespace-nowrap">{tab.name}</span>
                  </>
                )}
              </NavLink>
            );
          })}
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
