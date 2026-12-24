import React, { useMemo, useRef, useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotifications, NOTIFICATION_STYLE, DEFAULT_NOTIFICATION_STYLE } from '../../context/NotificationsContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import { PageTransition } from '../../components/PageTransition.jsx';
import { ModuleAccentBar } from '../../components/ModuleAccentBar.jsx';
import { AppSidebar } from '../../components/AppSidebar.jsx';
import { useSidebarState } from '../../hooks/useSidebarState.js';
import { AdminScopeProvider } from '../../context/AdminScopeContext.jsx';
import { AdminAccessProvider, useAdminAccess } from '../../context/AdminAccessContext.jsx';
import { FacilityScopeSelector } from '../components/FacilityScopeSelector.jsx';
import {
  LayoutDashboard,
  TrendingUp,
  Sparkles,
  Stethoscope,
  UserCheck,
  Users,
  CalendarClock,
  ShieldAlert,
  LifeBuoy,
  Wallet,
  FileBarChart2,
  Globe,
  FileEdit,
  Tag,
  Megaphone,
  FileCode2,
  BookUser,
  ShieldCheck,
  Clock,
  Settings,
  KeyRound,
  Menu,
  MessageCircle,
  ChevronRight,
} from 'lucide-react';

import { triggerHaptic } from '../../lib/haptics.js';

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

const DEFAULT_ACCENT = '#244C40';

// Ergonomic 5 mobile bottom tabs for Admin
const ADMIN_BOTTOM_TABS = [
  { name: 'Dashboard', icon: LayoutDashboard, path: '/admin-dashboard',              end: true },
  { name: 'Doctors',   icon: Stethoscope,     path: '/admin-dashboard/doctors',      end: false },
  { name: 'Verify',    icon: UserCheck,       path: '/admin-dashboard/verification', end: false, isFab: true },
  { name: 'Patients',  icon: Users,           path: '/admin-dashboard/users',        end: false },
  { name: 'Revenue',   icon: Wallet,          path: '/admin-dashboard/revenue',      end: false },
];

const ADMIN_NAV_CATEGORIES = [
  {
    title: 'Overview',
    items: [
      { name: 'Dashboard',          icon: LayoutDashboard, path: '/admin-dashboard',           end: true, moduleKey: 'dashboard' },
      { name: 'Analytics',          icon: TrendingUp,      path: '/admin-dashboard/analytics', moduleKey: 'analytics' },
      { name: 'AI Product Control', icon: Sparkles,        path: '/admin-dashboard/ai',        badge: 'AI', badgeVariant: 'accent', moduleKey: 'settings' },
    ],
  },
  {
    title: 'Management',
    items: [
      { name: 'Doctors',              icon: Stethoscope,   path: '/admin-dashboard/doctors',         moduleKey: 'doctors' },
      { name: 'Doctor Verification',  icon: UserCheck,     path: '/admin-dashboard/verification',    moduleKey: 'verification' },
      { name: 'Patients',             icon: Users,         path: '/admin-dashboard/users',           moduleKey: 'patients' },
      { name: 'Appointments',         icon: CalendarClock, path: '/admin-dashboard/appointments',    moduleKey: 'appointments' },
      { name: 'Staff Oversight',      icon: ShieldAlert,   path: '/admin-dashboard/staff-oversight', moduleKey: 'staff_oversight' },
      { name: 'Support & Disputes',   icon: LifeBuoy,      path: '/admin-dashboard/support',         moduleKey: 'support' },
    ],
  },
  {
    title: 'Finance',
    items: [
      { name: 'Revenue & Payouts', icon: Wallet,        path: '/admin-dashboard/revenue', moduleKey: 'finance' },
      { name: 'Reports',           icon: FileBarChart2, path: '/admin-dashboard/reports', moduleKey: 'reports' },
    ],
  },
  {
    title: 'Platform',
    items: [
      { name: 'Content Management', icon: FileEdit,    path: '/admin-dashboard/cms',            moduleKey: 'cms' },
      { name: 'Specialties',        icon: Tag,         path: '/admin-dashboard/specialties',    moduleKey: 'specialties' },
      { name: 'Landing Page',       icon: Globe,       path: '/admin-dashboard/landing',        moduleKey: 'cms' },
      { name: 'Notifications',      icon: Megaphone,   path: '/admin-dashboard/communications', moduleKey: 'notifications' },
      { name: 'Message Templates',  icon: FileCode2,   path: '/admin-dashboard/templates',      moduleKey: 'notifications' },
      { name: 'Leads',              icon: BookUser,    path: '/admin-dashboard/leads',          moduleKey: 'notifications' },
      { name: 'Audit Logs',         icon: ShieldCheck, path: '/admin-dashboard/audit-logs',     moduleKey: 'audit_logs' },
      { name: 'Automations',        icon: Clock,       path: '/admin-dashboard/crons',          moduleKey: 'crons' },
      { name: 'Admin Roles',        icon: KeyRound,    path: '/admin-dashboard/admins',         moduleKey: 'admin_roles' },
      { name: 'Platform Settings',  icon: Settings,    path: '/admin-dashboard/settings',       moduleKey: 'settings' },
    ],
  },
];

/* ─── Notification Panel ─────────────────────── */
// AUDIT_REPORT.md FE-6 — this used to be 3 hardcoded fake alerts (including
// a fabricated "Dr. Sarah Mitchell requested payout of ₹5,600"), never
// backed by anything real. Now reads the same real notifications feed
// (NotificationsContext) every other role's layout uses.
function NotificationPanel({ isOpen, onClose, notifications, onMarkAllRead, onMarkRead, hasMore, loadMore, loading, loadingMore, loadError, onRetry }) {
  const unread = notifications.filter(n => !n.read).length;

  if (!isOpen) return null;
  return (
    <div id="admin-notification-panel" role="dialog" aria-label="Notifications" className="fixed right-2 top-[4.5rem] w-full sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-[20rem] max-w-[20rem] bg-white rounded-2xl border border-slate-200 shadow-xl z-[60] animate-fade-in overflow-hidden overflow-y-auto">
      <div className="px-5 py-4 border-b border-slate-100 flex justify-between items-center">
        <h3 className="font-bold text-slate-800 text-sm">Alerts {unread > 0 && <span className="bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full ml-1">{unread}</span>}</h3>
        {unread > 0 && <button onClick={onMarkAllRead} className="text-xs text-aubergine-600 font-bold hover:underline">Mark all read</button>}
      </div>
      <div className="divide-y divide-slate-50 max-h-80 overflow-y-auto">
        {loading && notifications.length === 0 && (
          <p className="text-sm text-slate-500 text-center py-8"><i className="fas fa-spinner fa-spin mr-2 text-forest-600"></i>Loading notifications…</p>
        )}
        {loadError && notifications.length === 0 && (
          <p className="text-sm text-rose-700 text-center px-4 py-7">{loadError}<button type="button" onClick={onRetry} className="block mx-auto mt-2 text-xs font-bold text-forest-700 underline">Try again</button></p>
        )}
        {!loading && !loadError && notifications.length === 0 && (
          <p className="text-sm text-slate-500 text-center py-8">You're all caught up.</p>
        )}
        {notifications.map(n => {
          const style = NOTIFICATION_STYLE[n.type] || DEFAULT_NOTIFICATION_STYLE;
          return (
            <div key={n.id} onClick={() => !n.read && onMarkRead(n.id)} className={`px-5 py-4 cursor-pointer hover:bg-slate-50 transition-colors ${!n.read ? 'bg-amber-50/30' : ''}`}>
              <div className="flex gap-3">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${style.color}`}>
                  <i className={`fas ${style.icon} text-xs`}></i>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-start gap-2">
                    <p className={`text-xs font-bold ${!n.read ? 'text-slate-800' : 'text-slate-600'}`}>{n.title}</p>
                    {!n.read && <div className="w-2 h-2 bg-amber-500 rounded-full flex-shrink-0 mt-0.5"></div>}
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed mt-0.5">{n.message}</p>
                  <p className="text-[10px] text-slate-400 mt-1">{timeAgo(n.created_at)}</p>
                </div>
              </div>
            </div>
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
      <div className="px-5 py-3 border-t border-slate-100">
        <button onClick={onClose} className="w-full text-xs text-center text-slate-400 hover:text-aubergine-600 font-medium transition-colors">Close</button>
      </div>
    </div>
  );
}

/* ─── Sidebar Content ────────────────────────── */
function AdminLayoutInner() {
  const { user, logout } = useAuth();
  const { access, can } = useAdminAccess();
  const navigate  = useNavigate();
  const location  = useLocation();
  const toast     = useToast();
  const { notifications, unreadCount, markAllRead: markAllReadRemote, markRead, hasMore, loadMore, loading: notificationsLoading, loadingMore, loadError: notificationsError, refreshNotifications } = useNotifications();

  const visibleNavCategories = useMemo(() => {
    return ADMIN_NAV_CATEGORIES.map((cat) => ({
      ...cat,
      items: cat.items.filter((item) => !item.moduleKey || can(item.moduleKey, 'view')),
    })).filter((cat) => cat.items.length > 0);
  }, [can]);

  const [drawerOpen, setDrawerOpen]       = useState(false);
  const [sidebarCollapsed, toggleSidebarCollapse] = useSidebarState('healnari_sidebar_collapsed');
  const [notifOpen, setNotifOpen]         = useState(false);
  const notifRef = useRef(null);
  const [dynamicCrumbs, setDynamicCrumbs] = useState({});

  React.useEffect(() => {
    if (!notifOpen) return undefined;
    const closeOnOutsidePointer = event => {
      if (!notifRef.current?.contains(event.target)) setNotifOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [notifOpen]);

  const handleLogout = () => {
    logout();
    toast('Admin session ended.', 'info');
    navigate('/');
  };

  React.useEffect(() => {
    const handler = (e) => setDynamicCrumbs(prev => ({...prev, [e.detail.id]: e.detail.label}));
    window.addEventListener('set-breadcrumb', handler);
    return () => window.removeEventListener('set-breadcrumb', handler);
  }, []);

  const markAllRead = async () => {
    const updated = await markAllReadRemote();
    toast(updated ? 'All notifications marked as read.' : 'Could not update notifications. Please try again.', updated ? 'success' : 'error');
  };

  // Breadcrumb
  const crumbs = ['Admin', ...location.pathname.split('/').filter(Boolean).slice(1)];

  return (
    <div className="flex h-[100dvh] overflow-hidden font-sans bg-[#F6F4EC]">
      <AppSidebar
        homePath="/admin-dashboard"
        roleLabel="Admin Console"
        categories={visibleNavCategories}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        mobileOpen={drawerOpen}
        onCloseMobile={() => setDrawerOpen(false)}
        user={{ name: user?.name || 'System Admin' }}
        userSubtitle={access?.roleName || user?.accessLevel || 'Super Admin'}
        onLogout={handleLogout}
        helpPath="/admin-dashboard/support"
      />

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <ModuleAccentBar color={DEFAULT_ACCENT} className="rounded-none" />
        {/* Topbar */}
        <header className="h-16 border-b border-[#E5E9E3] flex items-center justify-between px-3 sm:px-4 md:px-6 shrink-0 bg-white/95 backdrop-blur-md">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button 
              onClick={() => setDrawerOpen(true)} 
              aria-label="Open Admin Menu"
              className="md:hidden text-[#244C40] p-2 rounded-xl hover:bg-[#EBF1EE] transition-colors w-11 h-11 min-w-[44px] flex items-center justify-center"
            >
              <Menu className="w-5 h-5" strokeWidth={2} />
            </button>
            {/* Breadcrumb */}
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-400 font-medium truncate">
              {crumbs.map((c, i) => {
                const isLast = i === crumbs.length - 1;
                let label = dynamicCrumbs[c] || c;
                // If it's a UUID and we don't have a dynamic name yet, truncate it or hide it nicely
                if (!dynamicCrumbs[c] && /^[0-9a-f]{8}-[0-9a-f]{4}/i.test(c)) {
                  label = 'Detail';
                } else if (label === c) {
                  label = label.replace('-', ' ');
                }
                return (
                  <React.Fragment key={i}>
                    {i > 0 && <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />}
                    <span className={isLast ? 'text-slate-800 font-bold capitalize' : 'capitalize truncate max-w-[200px]'} title={dynamicCrumbs[c] || c}>{label}</span>
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {/* Multi-Facility & Practice Scope Switcher */}
            <FacilityScopeSelector />

            {/* Notifications */}
            <div className="relative" ref={notifRef}>
              <button
                onClick={() => setNotifOpen(!notifOpen)}
                aria-label="Notifications"
                aria-expanded={notifOpen}
                aria-controls="admin-notification-panel"
                className="relative w-11 h-11 sm:w-9 sm:h-9 rounded-full bg-slate-50 border border-slate-200 text-slate-600 hover:bg-[#EBF1EE] hover:text-[#244C40] transition-colors flex items-center justify-center">
                <MessageCircle className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-rose-500 text-white text-[9px] font-black rounded-full flex items-center justify-center border-2 border-white">
                    {unreadCount}
                  </span>
                )}
              </button>
              <NotificationPanel isOpen={notifOpen} onClose={() => setNotifOpen(false)} notifications={notifications} onMarkAllRead={markAllRead} onMarkRead={markRead} hasMore={hasMore} loadMore={loadMore} loading={notificationsLoading} loadingMore={loadingMore} loadError={notificationsError} onRetry={refreshNotifications} />
            </div>

            {/* Admin Avatar */}
            <div className="flex items-center gap-2 border-l border-slate-200 pl-2 sm:pl-3 min-h-[44px]">
              <div className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-[#EBF1EE] border border-[#C8D9CE] text-[#244C40] flex items-center justify-center font-black text-xs shrink-0">
                {user?.name?.charAt(0) || 'A'}
              </div>
              <div className="hidden lg:block text-xs">
                <p className="font-bold text-slate-800 leading-tight">{user?.name || 'Admin'}</p>
                <p className="text-[#244C40] font-semibold">{access?.roleName || user?.accessLevel || 'System'}</p>
              </div>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto overscroll-contain min-w-0 w-full max-w-full p-3.5 sm:p-5 md:p-8 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] md:pb-8">
          <PageTransition />
        </main>
      </div>

      {/* iOS/Android Styled Floating Frosted-Glass Mobile Bottom Dock for Admin */}
      <nav aria-label="Admin mobile navigation" className="md:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom,0.75rem))] inset-x-2 sm:inset-x-4 z-50 pointer-events-none">
        <div className="mobile-floating-dock pointer-events-auto rounded-2xl border border-[#E5E9E3] px-1 py-1.5 flex items-center justify-around gap-0.5">
          {ADMIN_BOTTOM_TABS.map(tab => {
            const TabIcon = tab.icon;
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
    </div>
  );
}

function AdminLayout() {
  return (
    <AdminScopeProvider>
      <AdminAccessProvider>
        <AdminLayoutInner />
      </AdminAccessProvider>
    </AdminScopeProvider>
  );
}

export default AdminLayout;
