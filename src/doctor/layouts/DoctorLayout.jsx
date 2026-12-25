import React, { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useClinicData } from '../../context/ClinicDataContext.jsx';
import { useNotifications, NOTIFICATION_STYLE, DEFAULT_NOTIFICATION_STYLE } from '../../context/NotificationsContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { DoctorShareModal } from '../../components/DoctorShareModal.jsx';
import { HealNariLogo } from '../../components/HealNariLogo.jsx';
import { PageTransition } from '../../components/PageTransition.jsx';
import { DataErrorBanner } from '../../components/DataErrorBanner.jsx';
import { ModuleAccentBar } from '../../components/ModuleAccentBar.jsx';
import { AppSidebar } from '../../components/AppSidebar.jsx';
import { NotificationPopover } from '../../components/NotificationPopover.jsx';
import { useSidebarState } from '../../hooks/useSidebarState.js';
import AiChatWidget from '../../tools/AiChatWidget.jsx';
import { getProviderCapabilities } from '../../lib/providerCapabilities.js';
import {
  LayoutDashboard,
  Sparkles,
  TrendingUp,
  CalendarCheck,
  Clock,
  UserPlus,
  Users,
  FileText,
  Leaf,
  Video,
  FlaskConical,
  Megaphone,
  Wallet,
  UserCog,
  UserCircle,
  Brain,
  HeartHandshake,
  Menu,
  Search,
  AlertTriangle,
  Bell,
  Share2,
  ChevronRight,
  X,
} from 'lucide-react';

import { triggerHaptic } from '../../lib/haptics.js';

const DEFAULT_ACCENT = '#244C40';

const DOCTOR_ICON_MAP = {
  'fa-chart-pie': LayoutDashboard,
  'fa-wand-magic-sparkles': Sparkles,
  'fa-chart-line': TrendingUp,
  'fa-calendar-check': CalendarCheck,
  'fa-clock': Clock,
  'fa-user-plus': UserPlus,
  'fa-users': Users,
  'fa-file-prescription': FileText,
  'fa-seedling': Leaf,
  'fa-om': HeartHandshake,
  'fa-brain': Brain,
  'fa-video': Video,
  'fa-flask': FlaskConical,
  'fa-bullhorn': Megaphone,
  'fa-file-invoice-dollar': Wallet,
  'fa-user-nurse': UserCog,
  'fa-circle-user': UserCircle,
};

const NAV_CATEGORIES = [
  {
    title: 'Core',
    items: [
      { name: 'Dashboard',        icon: 'fa-chart-pie',           path: '/doctor-dashboard',              end: true,  color: '#244C40' },
      { name: 'AI Clinical Tools',icon: 'fa-wand-magic-sparkles', path: '/doctor-dashboard/ai',          end: false, color: '#244C40', badge: 'AI' },
      { name: 'Analytics & Growth',icon: 'fa-chart-line',         path: '/doctor-dashboard/analytics',    end: false, color: '#244C40' },
    ]
  },
  {
    title: 'Scheduling',
    items: [
      { name: 'Appointments',     icon: 'fa-calendar-check',      path: '/doctor-dashboard/appointments', end: false, color: '#244C40' },
      { name: 'My Schedule',      icon: 'fa-clock',               path: '/doctor-dashboard/schedule',     end: false, color: '#244C40' },
      { name: 'Patient Requests', icon: 'fa-user-plus',           path: '/doctor-dashboard/requests',     end: false, color: '#244C40' },
    ]
  },
  {
    title: 'Clinical',
    items: [
      { name: 'Patients & EMR',   icon: 'fa-users',               path: '/doctor-dashboard/patients',     end: false, color: '#244C40' },
      { name: 'Prescriptions',    icon: 'fa-file-prescription',   path: '/doctor-dashboard/prescriptions',end: false, color: '#244C40' },
      { name: 'Telemedicine',     icon: 'fa-video',               path: '/doctor-dashboard/telemedicine', end: false, color: '#244C40' },
      { name: 'Lab & Reports',    icon: 'fa-flask',               path: '/doctor-dashboard/reports',      end: false, color: '#244C40' },
    ]
  },
  {
    title: 'Practice Management',
    items: [
      { name: 'Communication',    icon: 'fa-bullhorn',            path: '/doctor-dashboard/communications',end:false, color: '#244C40' },
      { name: 'Earnings',         icon: 'fa-file-invoice-dollar', path: '/doctor-dashboard/billing',      end: false, color: '#244C40' },
      { name: 'Staff Management', icon: 'fa-user-nurse',          path: '/doctor-dashboard/staff',        end: false, color: '#244C40' },
      { name: 'My Profile',       icon: 'fa-circle-user',         path: '/doctor-dashboard/profile',      end: false, color: '#244C40' },
    ]
  }
];

const DOCTOR_BOTTOM_TABS = [
  { name: 'Overview',     icon: 'fa-chart-pie',         path: '/doctor-dashboard', end: true },
  { name: 'Queue',        icon: 'fa-calendar-check',    path: '/doctor-dashboard/appointments' },
  { name: 'Telemed',      icon: 'fa-video',             path: '/doctor-dashboard/telemedicine', isFab: true },
  { name: 'Patients',     icon: 'fa-users',             path: '/doctor-dashboard/patients' },
  { name: 'Prescribe',    icon: 'fa-file-prescription', path: '/doctor-dashboard/prescriptions' },
];

/** "10 min ago" style relative timestamp for a notification's created_at. */
function timeAgo(iso) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}

/* ─── Notification Panel ─────────────────────── */
// System / informational feed only — urgent clinical items (labs needing a decision)
// live exclusively in the Clinical Alerts drawer so the same event isn't triaged twice.
function NotificationPanel({ isOpen, onClose, anchorRef, notifications, onMarkAll, onMarkOne, hasMore, loadMore, navigate, loading, loadingMore, loadError, onRetry }) {
  const unread = notifications.filter(n => !n.read).length;

  const handleNotificationClick = (n) => {
    if (!n.read) onMarkOne(n.id);
    onClose();

    if (navigate) {
      if (n.type === 'appointment_requested' || n.type === 'new_lead') {
        navigate('/doctor-dashboard/requests');
      } else if (['appointment_approved', 'appointment_rescheduled', 'appointment_cancelled', 'payment_success'].includes(n.type)) {
        navigate('/doctor-dashboard/appointments');
      } else if (n.type === 'telemedicine_ready' || n.type === 'incoming_call') {
        navigate('/doctor-dashboard/telemedicine');
      } else if (n.type === 'lab_report_uploaded' || n.type === 'lab_alert') {
        navigate('/doctor-dashboard/reports');
      } else {
        navigate('/doctor-dashboard/appointments');
      }
    }
  };

  return (
    <NotificationPopover
      isOpen={isOpen}
      onClose={onClose}
      anchorRef={anchorRef}
      id="doctor-notification-panel"
      ariaLabel="Notifications"
      className="bg-white/98 backdrop-blur-xl"
    >
      <div className="px-5 py-4 border-b border-slate-100 flex justify-between items-center bg-white/95 shrink-0">
        <h3 className="font-bold text-slate-800 text-sm">Notifications {unread > 0 && <span className="bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full ml-1">{unread}</span>}</h3>
        <div className="flex items-center gap-3">
          {unread > 0 && <button onClick={onMarkAll} className="text-xs text-aubergine-600 font-bold hover:underline">Mark all read</button>}
          <button type="button" onClick={onClose} aria-label="Close notifications" className="sm:hidden w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
      <div className="divide-y divide-slate-50 flex-1 min-h-0 sm:max-h-80 overflow-y-auto overscroll-contain">
        {loading && notifications.length === 0 && (
          <p className="text-xs text-slate-500 text-center py-8"><i className="fas fa-spinner fa-spin mr-2 text-forest-600"></i>Loading notifications…</p>
        )}
        {loadError && notifications.length === 0 && (
          <p className="text-xs text-rose-700 text-center px-4 py-7">{loadError}<button type="button" onClick={onRetry} className="block mx-auto mt-2 font-bold text-forest-700 underline">Try again</button></p>
        )}
        {!loading && !loadError && notifications.length === 0 && (
          <p className="text-xs text-slate-500 text-center py-8">You're all caught up.</p>
        )}
        {notifications.map(n => {
          const style = NOTIFICATION_STYLE[n.type] || DEFAULT_NOTIFICATION_STYLE;
          return (
            <button
              key={n.id}
              type="button"
              onClick={() => handleNotificationClick(n)}
              className={`w-full text-left px-5 py-4 hover:bg-slate-50 transition-colors ${!n.read ? 'bg-aubergine-50/30' : ''}`}
            >
              <div className="flex gap-3">
                <div className={`w-8 h-8 rounded-full ${style.color} flex items-center justify-center flex-shrink-0`}>
                  <i className={`fas ${style.icon} text-xs`}></i>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-start gap-2">
                    <p className={`text-xs font-bold ${!n.read ? 'text-slate-800' : 'text-slate-600'}`}>{n.title}</p>
                    {!n.read && <div className="w-2 h-2 bg-aubergine-600 rounded-full flex-shrink-0 mt-0.5"></div>}
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed mt-0.5">{n.message}</p>
                  <p className="text-[10px] text-slate-500 mt-1">{timeAgo(n.created_at)}</p>
                </div>
              </div>
            </button>
          );
        })}
        {loadError && notifications.length > 0 && <p className="px-4 py-2 text-center text-xs text-rose-700">{loadError} <button type="button" onClick={onRetry} className="font-bold underline">Retry</button></p>}
        {hasMore && (
          <div className="px-5 py-3 text-center border-t border-slate-50">
            <button onClick={loadMore} disabled={loadingMore} className="min-h-10 text-xs text-forest-700 font-bold hover:underline disabled:text-slate-400">
              {loadingMore ? 'Loading…' : 'Load Older Notifications'}
            </button>
          </div>
        )}
      </div>
      <div className="px-5 py-3 border-t border-slate-100 shrink-0 bg-white">
        <button onClick={onClose} className="w-full text-xs text-center text-slate-500 hover:text-aubergine-600 font-medium transition-colors">Close</button>
      </div>
    </NotificationPopover>
  );
}

/* ─── Sidebar Content ────────────────────────── */
function DoctorLayout() {
  const { user, logout } = useAuth();
  const capabilities = useMemo(() => getProviderCapabilities(user), [user]);
  const navigate  = useNavigate();
  const location  = useLocation();
  const toast     = useToast();
  const { patients, loadError, retryLoad } = useClinicData();
  const { notifications, unreadCount, markAllRead, markRead, hasMore, loadMore, loading: notificationsLoading, loadingMore, loadError: notificationsError, refreshNotifications } = useNotifications();

  const [drawerOpen, setDrawerOpen]       = useState(false);
  const [sidebarCollapsed, toggleSidebarCollapse] = useSidebarState('healnari_sidebar_collapsed');
  const [notifOpen, setNotifOpen]         = useState(false);
  const notifRef = useRef(null);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [search, setSearch]               = useState('');
  const [searchResults, setSearchResults] = useState([]);

  const doctorSidebarCategories = useMemo(() => (
    capabilities.navCategories.map((cat) => ({
      title: cat.title,
      items: cat.items.map((item) => ({
        name: item.name,
        path: item.path,
        end: item.end,
        badge: item.badge,
        badgeVariant: item.badge === 'AI' ? 'accent' : undefined,
        icon: DOCTOR_ICON_MAP[item.icon] || LayoutDashboard,
      })),
    }))
  ), [capabilities.navCategories]);

  const handleLogout = () => {
    logout();
    toast('Signed out. See you soon!', 'info');
    navigate('/');
  };

  // Patients actually opened this session, most-recent first — feeds the "Switch Patient"
  // shortcut so it's a real recency list rather than a second copy of the full directory
  // the search box already covers.
  const [recentPatients, setRecentPatients] = useState(['Priya Sharma']);
  const trackRecent = (name) => setRecentPatients(prev => [name, ...prev.filter(p => p !== name)].slice(0, 5));

  const formatDob = (iso) => iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

  // Builds the 2-identifier banner shape from a real roster record, so the name,
  // MRN, DOB, and allergy list shown here always match the patient's own EMR.
  const toActivePatient = (patient) => {
    if (!patient) return {
      name: 'No Patient Selected', dob: '—', mrn: '—', age: '—', bloodGroup: '—',
      allergies: [], alerts: []
    };
    return {
      name: patient.name,
      dob: formatDob(patient.dob),
      mrn: patient.mrn,
      age: `${patient.age}F`,
      bloodGroup: patient.blood,
      allergies: patient.allergies && patient.allergies.length ? patient.allergies : ['None recorded'],
      alerts: [patient.alert || 'No active clinical flags'],
    };
  };

  // Measures the combined height of the topbar + patient-context bar so the Clinical
  // Alert drawer can anchor below it precisely, even if the bar wraps to two lines on
  // a narrower viewport, instead of assuming a fixed pixel offset.
  const chromeRef = useRef(null);
  const [chromeHeight, setChromeHeight] = useState(112);
  useLayoutEffect(() => {
    const el = chromeRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setChromeHeight(el.offsetHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The full patient-context bar (allergy/risk chips, DOB, blood group) only earns its
  // space on screens actually scoped to one patient; elsewhere it collapses to one line.
  const PATIENT_SCOPED_PREFIXES = ['/doctor-dashboard/patients', '/doctor-dashboard/prescriptions', '/doctor-dashboard/telemedicine', '/doctor-dashboard/reports'];
  const isPatientScoped = PATIENT_SCOPED_PREFIXES.some(p => location.pathname.startsWith(p));

  const handleSearch = (val) => {
    setSearch(val);
    if (!val.trim()) { setSearchResults([]); return; }
    const q = val.toLowerCase();
    setSearchResults(patients.filter(p => p.name.toLowerCase().includes(q) || p.mrn.toLowerCase().includes(q)));
  };

  const [docAvatarError, setDocAvatarError] = useState(false);
  const rawDocAvatar = user?.avatarUrl || user?.avatar_url || user?.profile?.avatar_url || user?.photo;
  useEffect(() => { setDocAvatarError(false); }, [rawDocAvatar]);
  const docAvatarUrl = !docAvatarError && rawDocAvatar ? rawDocAvatar : null;

  // Active Patient context for 2-Identifier Banner — seeded from the real roster.
  const [activePatient, setActivePatient] = useState(() => toActivePatient(patients.find(p => p.name === 'Priya Sharma') || patients[0]));

  useEffect(() => {
    if (activePatient.name === 'No Patient Selected' && patients.length > 0) {
      setActivePatient(toActivePatient(patients[0]));
    }
  }, [patients, activePatient.name]);

  const [activePatientMenu, setActivePatientMenu] = useState(false);
  const [alertDrawerOpen, setAlertDrawerOpen]     = useState(false);
  const [shareOpen, setShareOpen]                 = useState(false);

  // Clinical Alerts is reserved for values that need an immediate decision. Routine
  // pending labs (urgent: false) surface instead in the Pending Lab Reports card on the
  // dashboard, so a result isn't triaged in two unrelated places at once. Drawn from
  // each patient's own urgent lab reports and refill requests, so it can't reference
  // anyone outside the real roster.
  const urgentAlerts = patients.flatMap(p =>
    p.reports.filter(r => r.urgent).map(r => ({
      id: r.id,
      patient: p.name,
      test: r.testName,
      received: r.date,
      values: Object.entries(r.results).filter(([, v]) => v.status !== 'normal').map(([k, v]) => `${k}: ${v.value}`).join(', ') || 'See full report',
    }))
  );

  // Breadcrumb
  const crumbs = ['Doctor', ...location.pathname.split('/').filter(Boolean).slice(1)];

  return (
    <div className="flex h-[100dvh] overflow-hidden font-sans bg-[#F6F4EC]">
      <AppSidebar
        homePath="/doctor-dashboard"
        roleLabel={capabilities.specialtyBadge || 'Doctor Portal'}
        categories={doctorSidebarCategories}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        mobileOpen={drawerOpen}
        onCloseMobile={() => setDrawerOpen(false)}
        user={{ name: capabilities.displayName }}
        userSubtitle={capabilities.specialtyLabel}
        avatarUrl={docAvatarUrl}
        onProfileClick={() => navigate('/doctor-dashboard/profile')}
        onLogout={handleLogout}
        helpPath="/doctor-dashboard/communications"
      />

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden relative min-w-0">
        <ModuleAccentBar color={DEFAULT_ACCENT} className="rounded-none" />
        {/* Topbar */}
        <header className="h-16 border-b border-[#E5E9E3] flex items-center justify-between px-3 sm:px-4 md:px-6 shrink-0 bg-white/95 backdrop-blur-md z-40 relative">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              aria-label="Open doctor menu"
              onClick={() => setDrawerOpen(true)}
              className="md:hidden w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#244C40] hover:bg-[#EBF1EE] active:scale-95 transition-all"
            >
              <Menu className="w-5 h-5" strokeWidth={2} />
            </button>
            {/* Breadcrumb */}
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 font-medium">
              {crumbs.map((c, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <ChevronRight className="w-3 h-3 text-slate-400" />}
                  <span className={i === crumbs.length - 1 ? 'text-[#244C40] font-bold capitalize' : 'capitalize'}>{c.replace('-', ' ')}</span>
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {/* Mobile Patient Search Trigger */}
            <button
              type="button"
              onClick={() => setMobileSearchOpen((v) => !v)}
              aria-label="Search patients"
              className="md:hidden w-11 h-11 min-w-[44px] rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] text-[#244C40] hover:bg-[#EBF1EE] flex items-center justify-center transition-colors"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Desktop Patient Search */}
            <div className="relative hidden md:block group">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-[#244C40] transition-colors pointer-events-none" />
              <input type="text" value={search} onChange={e => handleSearch(e.target.value)}
                placeholder="Search patients by Name or MRN..."
                className="pl-10 pr-4 py-2 bg-slate-50 hover:bg-slate-100/50 border border-slate-200/60 rounded-full text-[13px] focus:bg-white focus:border-[#244C40] focus:ring-4 focus:ring-[#EBF1EE] transition-all outline-none w-44 lg:w-64 shadow-inner" />
              {searchResults.length > 0 && (
                <div className="absolute top-full left-0 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                  {searchResults.map(p => (
                    <button key={p.id} onClick={() => {
                      setActivePatient(toActivePatient(p));
                      trackRecent(p.name);
                      setSearch('');
                      setSearchResults([]);
                      toast(`Active chart switched to ${p.name}`, 'info');
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm hover:bg-[#EBF1EE] flex items-center justify-between transition-colors">
                      <span className="font-bold text-slate-800">{p.name}</span>
                      <span className="text-xs text-slate-500 font-mono">{p.mrn}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Non-modal Clinical Alerts Toggle */}
            <button
              onClick={() => setAlertDrawerOpen(!alertDrawerOpen)}
              aria-label="Toggle Clinical Alerts"
              className={`relative min-w-[44px] min-h-[44px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 border ${alertDrawerOpen ? 'bg-rose-600 text-white border-rose-600' : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'}`}>
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Clinical Alerts</span>
              {urgentAlerts.length > 0 && (
                <span className="bg-rose-600 text-white text-[10px] px-1.5 py-0.2 rounded-full font-black">{urgentAlerts.length}</span>
              )}
            </button>

            {/* Notifications */}
            <div className="relative">
              <button
                ref={notifRef}
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                aria-label="Notifications"
                aria-expanded={notifOpen}
                aria-controls="doctor-notification-panel"
                className="relative w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-slate-100 border border-slate-200 text-slate-600 hover:bg-[#EBF1EE] hover:text-[#244C40] transition-colors flex items-center justify-center">
                <Bell className="w-4 h-4" strokeWidth={2} />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center border-2 border-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              <NotificationPanel isOpen={notifOpen} onClose={() => setNotifOpen(false)} anchorRef={notifRef} notifications={notifications} onMarkAll={markAllRead} onMarkOne={markRead} hasMore={hasMore} loadMore={loadMore} navigate={navigate} loading={notificationsLoading} loadingMore={loadingMore} loadError={notificationsError} onRetry={refreshNotifications} />
            </div>

            {/* Share Profile & Booking Link Button */}
            <button
              onClick={() => setShareOpen(true)}
              aria-label="Share booking link"
              title="Share Profile & Booking Link"
              className="min-w-[44px] min-h-[44px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 border bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE] hover:bg-[#DCE7E1] active:scale-95"
            >
              <Share2 className="w-4 h-4 text-[#244C40] shrink-0" />
              <span className="hidden lg:inline">Share Link</span>
            </button>



            {/* Doctor Avatar */}
            <button type="button" aria-label="Open doctor profile" className="flex items-center gap-2 border-l border-slate-200 pl-2 sm:pl-3 cursor-pointer group min-h-[44px] text-left" onClick={() => navigate('/doctor-dashboard/profile')}>
              <div className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-[#EBF1EE] text-[#244C40] flex items-center justify-center font-black text-xs group-hover:ring-2 group-hover:ring-[#244C40]/40 transition-all overflow-hidden border border-[#C8D9CE] shrink-0 shadow-2xs">
                {docAvatarUrl ? (
                  <img
                    src={docAvatarUrl}
                    alt={capabilities.displayName}
                    className="w-full h-full object-cover"
                    style={{ imageRendering: '-webkit-optimize-contrast', transform: 'translateZ(0)' }}
                    loading="eager"
                    decoding="sync"
                    onError={() => setDocAvatarError(true)}
                  />
                ) : (
                  <span>{user?.name?.split(' ').filter(Boolean).map(n => n[0]).join('').slice(0, 2).toUpperCase() || 'DR'}</span>
                )}
              </div>
              <div className="hidden lg:block text-xs">
                <p className="font-bold text-slate-800 leading-tight">{capabilities.displayName}</p>
                <p className="text-slate-500">{capabilities.specialtyBadge}</p>
              </div>
            </button>
          </div>
        </header>

        {/* Expandable Mobile Patient Search Panel */}
        {mobileSearchOpen && (
          <div className="md:hidden bg-white border-b border-[#E5E9E3] px-3 py-2.5 z-30 shadow-sm">
            <div className="relative flex items-center gap-2">
              <Search className="w-4 h-4 text-[#58685F] shrink-0" />
              <input
                type="text"
                autoFocus
                value={search}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search patients by Name or MRN..."
                className="flex-1 bg-[#F6F4EC] border border-[#E5E9E3] rounded-xl px-3 py-2 text-base text-[#26352F] focus:outline-none focus:border-[#244C40]"
              />
              <button
                type="button"
                aria-label="Close patient search"
                onClick={() => { setMobileSearchOpen(false); setSearch(''); setSearchResults([]); }}
                className="w-10 h-10 rounded-xl flex items-center justify-center text-[#58685F] hover:bg-[#F2F6F4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {searchResults.length > 0 && (
              <div className="mt-2 max-h-48 overflow-y-auto divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-xl bg-white">
                {searchResults.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setActivePatient(toActivePatient(p));
                      trackRecent(p.name);
                      setSearch('');
                      setSearchResults([]);
                      setMobileSearchOpen(false);
                      toast(`Active chart switched to ${p.name}`, 'info');
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-sm hover:bg-[#EBF1EE] flex items-center justify-between"
                  >
                    <span className="font-bold text-[#26352F]">{p.name}</span>
                    <span className="text-xs text-[#58685F] font-mono">{p.mrn}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Persistent 2-Identifier Patient Header Bar (Clinical Safety).
            Displayed exclusively on screens scoped to a patient chart (/patients, /prescriptions, /reports).
            Hidden on /telemedicine and general overview/queue pages so it does not distract from queue workflows. */}
        {isPatientScoped && !location.pathname.startsWith('/doctor-dashboard/telemedicine') && (() => {
          const hasRealAllergy = activePatient.allergies && activePatient.allergies.length > 0 && !activePatient.allergies.some(a => a.toLowerCase().includes('none') || a === '—');
          const hasRealFlag = activePatient.alerts && activePatient.alerts.length > 0 && !activePatient.alerts.some(f => f.toLowerCase().includes('no active') || f.toLowerCase().includes('none') || f === '—');

          return (
            <div className={`bg-[#162E27] text-slate-100 px-3 sm:px-4 md:px-6 flex items-center justify-between gap-3 text-xs z-10 border-b border-[#244C40] shadow-xs transition-all w-full min-w-0 overflow-x-auto hide-scrollbar ${isPatientScoped ? 'py-2' : 'py-1.5'}`}>
              <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 overflow-hidden">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-2 py-0.5 rounded-md shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                  <span className="hidden sm:inline">Active EMR</span>
                </span>
                <div className="flex items-center gap-1.5 sm:gap-2.5 font-bold min-w-0 overflow-hidden">
                  <span className="text-white text-xs sm:text-sm tracking-tight font-black whitespace-nowrap truncate">{activePatient.name}</span>
                  <span className="text-slate-400 font-mono text-[11px] whitespace-nowrap shrink-0">[{activePatient.mrn}]</span>
                  {isPatientScoped && (
                    <div className="hidden sm:flex items-center gap-2 min-w-0 text-slate-400 text-xs font-medium">
                      <span>•</span>
                      <span>DOB: <strong className="text-slate-200 font-semibold">{activePatient.dob}</strong> ({activePatient.age})</span>
                      <span>•</span>
                      <span>Blood: <strong className="text-slate-200 font-semibold">{activePatient.bloodGroup}</strong></span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2.5 min-w-0 shrink-0">
                {isPatientScoped && (
                  <>
                    {/* Allergy Display: Semantic red badge ONLY when real allergy exists */}
                    {hasRealAllergy ? (
                      <div className="flex items-center gap-1.5 bg-rose-950/90 border border-rose-500/50 px-2 py-0.5 rounded-md text-rose-300 font-bold text-[11px] whitespace-nowrap">
                        <i className="fas fa-hand-dots text-rose-400 text-[10px]"></i>
                        <span>Allergies: {activePatient.allergies.join(', ')}</span>
                      </div>
                    ) : (
                      <div className="hidden md:flex items-center gap-1 text-slate-400 text-xs whitespace-nowrap font-medium">
                        <span className="text-slate-500">Allergies:</span>
                        <span>None recorded</span>
                      </div>
                    )}

                    {/* Risk Flag: Semantic amber badge ONLY when real alert exists */}
                    {hasRealFlag ? (
                      <div className="flex items-center gap-1.5 bg-amber-950/90 border border-amber-500/50 px-2 py-0.5 rounded-md text-amber-300 font-bold text-[11px] whitespace-nowrap">
                        <i className="fas fa-triangle-exclamation text-amber-400 text-[10px]"></i>
                        <span>Flag: {activePatient.alerts[0]}</span>
                      </div>
                    ) : (
                      <div className="hidden lg:flex items-center gap-1 text-slate-400 text-xs whitespace-nowrap font-medium">
                        <span className="text-slate-500">Flags:</span>
                        <span>None</span>
                      </div>
                    )}
                  </>
                )}

                {/* Quick Switch */}
                <div className="relative">
                  <button onClick={() => setActivePatientMenu(!activePatientMenu)} className="bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-bold px-2.5 py-1 rounded-lg text-xs transition-colors flex items-center gap-1.5 border border-slate-700 shrink-0">
                    <i className="fas fa-clock-rotate-left text-[10px] text-slate-400"></i> <span className="hidden sm:inline">Recent</span>
                  </button>
                {activePatientMenu && (
                  <div className="absolute right-0 top-full mt-1 w-64 bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 z-50 overflow-hidden animate-fade-in">
                    <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Recently Opened Charts
                    </div>
                    {recentPatients.map(name => {
                      const p = patients.find(x => x.name === name);
                      if (!p) return null;
                      return (
                        <button key={name} onClick={() => {
                          setActivePatient(toActivePatient(p));
                          trackRecent(p.name);
                          setActivePatientMenu(false);
                          toast(`Switched active context to ${p.name}`, 'info');
                        }}
                        className="w-full px-3 py-2 text-left text-xs hover:bg-aubergine-50 flex justify-between items-center transition-colors">
                          <span className="font-bold text-slate-700">{p.name}</span>
                          <span className="text-[10px] text-slate-500">Select</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

        {/* Expandable Clinical Alert Drawer (Non-Modal for Zero Interruptive Context Switching) —
            urgent items only; routine pending labs live in the dashboard's own card. */}
        {alertDrawerOpen && (
          <div className="top-16 absolute right-0 bottom-0 w-full sm:w-96 max-w-full bg-white border-l border-slate-200 shadow-2xl z-40 flex flex-col animate-fade-in">
            <div className="p-4 bg-rose-900 text-white flex justify-between items-center shrink-0">
              <div className="flex items-center gap-2">
                <i className="fas fa-triangle-exclamation text-rose-300"></i>
                <h3 className="font-bold text-sm">Urgent Clinical Alerts (CDSS)</h3>
              </div>
              <button onClick={() => setAlertDrawerOpen(false)} className="text-white/80 hover:text-white p-1">
                <i className="fas fa-xmark"></i>
              </button>
            </div>
            <div className="p-4 flex-1 overflow-y-auto space-y-3">
              {urgentAlerts.map(lab => (
                <div key={lab.id} className="p-4 rounded-xl border transition-all bg-rose-50 border-rose-200">
                  <div className="flex justify-between items-start mb-1">
                    <span className="font-bold text-slate-800 text-sm">{lab.patient}</span>
                    <span className="text-[10px] text-slate-500 font-medium">{lab.received}</span>
                  </div>
                  <p className="text-xs font-bold text-rose-700">{lab.test}</p>
                  <p className="text-xs text-slate-600 mt-1 bg-white/70 p-2 rounded-lg border border-slate-200/60 font-mono">{lab.values}</p>
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => toast(`Contacting ${lab.patient} via secure SMS/Call...`, 'success')} className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-bold py-1.5 rounded-lg text-xs transition-colors">
                      <i className="fas fa-phone mr-1"></i> Contact Patient
                    </button>
                    <button onClick={() => toast(`Alert acknowledged for ${lab.patient}`, 'info')} className="px-3 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold py-1.5 rounded-lg text-xs transition-colors">
                      Acknowledge
                    </button>
                  </div>
                </div>
              ))}
              {urgentAlerts.length === 0 && (
                <div className="text-center py-10 text-slate-500">
                  <i className="fas fa-circle-check text-2xl mb-2 block text-emerald-400"></i>
                  <p className="text-xs font-medium">No urgent values right now.</p>
                  <p className="text-[11px] text-slate-400 mt-1">Routine pending labs are in the dashboard's Lab Reports card.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto overscroll-contain min-w-0 w-full max-w-full p-3.5 sm:p-5 md:p-6 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] md:pb-6">
          {loadError && <DataErrorBanner message={loadError} onRetry={retryLoad} />}
          <PageTransition />
        </main>
      </div>

      {/* iOS/Android Styled Floating Frosted-Glass Mobile Bottom Dock for Doctors/Providers */}
      <nav aria-label="Doctor mobile navigation" className="md:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom,0.75rem))] inset-x-2 sm:inset-x-4 z-50 pointer-events-none">
        <div className="mobile-floating-dock pointer-events-auto rounded-2xl border border-[#E5E9E3] px-1 py-1.5 flex items-center justify-around gap-0.5">
          {capabilities.bottomTabs.map(tab => {
            const TabIcon = DOCTOR_ICON_MAP[tab.icon] || LayoutDashboard;
            return (
              <NavLink
                key={tab.path}
                to={tab.path}
                end={tab.end}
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

      <AiChatWidget context="doctor" activePatient={activePatient} />

      {/* Share Profile & Booking Modal */}
      <DoctorShareModal isOpen={shareOpen} onClose={() => setShareOpen(false)} doctor={user} />
    </div>
  );
}

export default DoctorLayout;

