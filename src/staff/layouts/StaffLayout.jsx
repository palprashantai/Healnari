import React, { useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarCheck,
  Users,
  Wallet,
  Building2,
  Clock,
  CalendarDays,
  CheckSquare,
  Menu,
  ChevronDown,
  ShieldAlert,
  MessageCircle,
  ListOrdered,
  FileText,
  Stethoscope,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotifications } from '../../context/NotificationsContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import { AppSidebar } from '../../components/AppSidebar.jsx';
import { ModuleAccentBar } from '../../components/ModuleAccentBar.jsx';
import { PageTransition } from '../../components/PageTransition.jsx';
import { useSidebarState } from '../../hooks/useSidebarState.js';
import { StaffScopeProvider, useStaffScope } from '../context/StaffScopeContext.jsx';

export function StaffUnauthorized({ moduleName = 'this module' }) {
  const navigate = useNavigate();
  return (
    <div className="bg-white rounded-2xl border border-[#E5E9E3] p-8 sm:p-10 text-center max-w-lg mx-auto my-8 shadow-xs">
      <div className="w-12 h-12 rounded-2xl bg-[#FBF0F0] text-[#9E3A38] border border-[#ECCACA] flex items-center justify-center mx-auto mb-4">
        <ShieldAlert className="w-6 h-6" />
      </div>
      <h2 className="text-xl font-extrabold text-[#26352F] font-display">Access Restricted</h2>
      <p className="text-sm text-[#58685F] mt-2 leading-relaxed">
        Your assigned clinic role does not grant permission to access <strong>{moduleName}</strong>. Contact your clinic doctor if your responsibilities change.
      </p>
      <button onClick={() => navigate('/staff-dashboard')} className="btn-primary mt-5">
        Return to Staff Dashboard
      </button>
    </div>
  );
}

export function StaffModuleGuard({ moduleKey, actionKey = 'view', moduleName, children }) {
  const { can, isLoading, activeTeam } = useStaffScope();
  if (isLoading) {
    return <div className="p-8 text-sm text-[#58685F]">Verifying clinic permissions…</div>;
  }
  if (!activeTeam || !can(moduleKey, actionKey)) {
    return <StaffUnauthorized moduleName={moduleName || moduleKey.replaceAll('_', ' ')} />;
  }
  return children;
}

function StaffLayoutInner() {
  const { user, logout } = useAuth();
  const notifCtx = useNotifications();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { teams, activeTeam, switchTeam, can, isLoading } = useStaffScope();
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef(null);

  React.useEffect(() => {
    if (!notifOpen) return undefined;
    const closeOnOutsidePointer = event => {
      if (!notifRef.current?.contains(event.target)) setNotifOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [notifOpen]);

  const [collapsed, toggleCollapse] = useSidebarState('staff_sidebar_collapsed');
  const [mobileOpen, setMobileOpen] = useState(false);

  const categories = useMemo(() => {
    const clinicItems = [
      { name: 'Dashboard', icon: LayoutDashboard, path: '/staff-dashboard', end: true },
    ];
    if (can('doctor_queue', 'view') || can('appointments', 'view')) {
      clinicItems.push({ name: 'Doctor Live Queue', icon: ListOrdered, path: '/staff-dashboard/queue' });
    }
    if (can('appointments', 'view')) {
      clinicItems.push({ name: 'Appointments', icon: CalendarCheck, path: '/staff-dashboard/appointments' });
    }
    if (can('vitals', 'view') || can('consultations', 'view') || can('prescriptions', 'view') || can('lifestyle_plans', 'view')) {
      clinicItems.push({ name: 'Clinical Prep & Rx', icon: Stethoscope, path: '/staff-dashboard/clinical' });
    }
    if (can('patients', 'view') || can('patient_registration', 'view')) {
      clinicItems.push({ name: 'Patients', icon: Users, path: '/staff-dashboard/patients' });
    }
    if (can('billing', 'view') || can('payments', 'view') || can('receipts', 'view')) {
      clinicItems.push({ name: 'Billing & Payments', icon: Wallet, path: '/staff-dashboard/billing' });
    }
    if (can('staff_management', 'view')) {
      clinicItems.push({ name: 'Clinic Operations', icon: Building2, path: '/staff-dashboard/team' });
    }

    const selfItems = [
      { name: 'Attendance & Shift', icon: Clock, path: '/staff-dashboard/attendance' },
      { name: 'My Leaves', icon: CalendarDays, path: '/staff-dashboard/leaves' },
      { name: 'My Tasks', icon: CheckSquare, path: '/staff-dashboard/tasks' },
      { name: 'My Payslips', icon: FileText, path: '/staff-dashboard/payslips' },
    ];

    return [
      { title: 'Clinic Workspace', items: clinicItems },
      { title: 'My HRMS', items: selfItems },
    ];
  }, [activeTeam, can]);

  const bottomTabs = useMemo(() => {
    const primaryClinicTab = can('appointments', 'view')
      ? { name: 'Schedule', icon: CalendarCheck, path: '/staff-dashboard/appointments' }
      : can('billing', 'view')
        ? { name: 'Billing', icon: Wallet, path: '/staff-dashboard/billing' }
        : can('patients', 'view')
          ? { name: 'Patients', icon: Users, path: '/staff-dashboard/patients' }
          : { name: 'Payslips', icon: FileText, path: '/staff-dashboard/payslips' };

    return [
      { name: 'Home', icon: LayoutDashboard, path: '/staff-dashboard', end: true },
      primaryClinicTab,
      { name: 'Clock In', icon: Clock, path: '/staff-dashboard/attendance', isFab: true },
      { name: 'Leaves', icon: CalendarDays, path: '/staff-dashboard/leaves' },
      { name: 'Tasks', icon: CheckSquare, path: '/staff-dashboard/tasks' },
    ];
  }, [activeTeam, can]);

  const handleLogout = () => {
    logout();
    toast('Signed out cleanly.', 'info');
    navigate('/');
  };

  return (
    <div className="flex h-[100dvh] overflow-hidden font-sans bg-[#F6F4EC]">
      <AppSidebar
        homePath="/staff-dashboard"
        roleLabel={activeTeam?.role_name || activeTeam?.designation || 'Clinic Staff'}
        categories={categories}
        collapsed={collapsed}
        onToggleCollapse={toggleCollapse}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        user={{ name: user?.name || 'Team Member' }}
        userSubtitle={
          activeTeam
            ? activeTeam.role_name || activeTeam.designation || 'Clinic Staff'
            : 'Clinic Staff'
        }
        avatarUrl={user?.avatarUrl}
        onLogout={handleLogout}
      />

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <ModuleAccentBar color="#244C40" className="rounded-none" />
        <header className="h-16 border-b border-[#E5E9E3] bg-white/95 backdrop-blur-md flex items-center justify-between px-3 sm:px-6 shrink-0 gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              aria-label="Open staff menu"
              onClick={() => setMobileOpen(true)}
              className="md:hidden w-11 h-11 rounded-xl flex items-center justify-center text-[#244C40] hover:bg-[#EBF1EE] shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#789985] truncate">
                {activeTeam ? (activeTeam.role_name || activeTeam.designation) : 'HealNari Staff'}
              </p>
              <p className="text-sm font-bold text-[#26352F] truncate capitalize">
                {location.pathname === '/staff-dashboard'
                  ? 'Role Overview'
                  : location.pathname.split('/').pop().replaceAll('-', ' ')}
              </p>
            </div>
          </div>

          {/* Notifications & Multi-Clinic Team Switcher */}
          <div className="flex items-center gap-2 shrink-0 relative">
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                aria-controls="staff-notification-panel"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative w-11 h-11 sm:w-10 sm:h-10 rounded-xl border border-[#E5E9E3] bg-white text-[#26352F] hover:bg-[#F6F4EC] flex items-center justify-center shrink-0"
              >
                <MessageCircle className="w-4 h-4" />
                {(notifCtx?.unreadCount || 0) > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#244C40] text-white text-[10px] font-bold flex items-center justify-center">
                    {notifCtx.unreadCount > 9 ? '9+' : notifCtx.unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div id="staff-notification-panel" role="dialog" aria-label="Notifications" className="fixed right-2 top-[4.5rem] w-full sm:absolute sm:right-0 sm:top-full sm:mt-2 sm:w-[20rem] max-w-[20rem] bg-white rounded-2xl border border-[#E5E9E3] shadow-xl z-[60] overflow-hidden overflow-y-auto">
                  <div className="px-4 py-2.5 border-b border-[#E5E9E3] flex items-center justify-between bg-[#FCFBF8]">
                    <span className="text-xs font-extrabold text-[#26352F]">Notifications</span>
                    {(notifCtx?.unreadCount || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => notifCtx?.markAllRead?.()}
                        className="text-[11px] font-bold text-[#244C40] hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#F0EFE9]">
                    {(notifCtx?.notifications || []).length === 0 && notifCtx?.loading ? (
                      <p className="p-4 text-xs text-[#58685F] text-center"><i className="fas fa-spinner fa-spin mr-1.5 text-[#244C40]"></i>Loading notifications…</p>
                    ) : (notifCtx?.notifications || []).length === 0 && notifCtx?.loadError ? (
                      <div className="p-4 text-xs text-rose-700 text-center">{notifCtx.loadError}<button type="button" onClick={notifCtx.refreshNotifications} className="block mx-auto mt-2 font-bold text-[#244C40] underline">Try again</button></div>
                    ) : (notifCtx?.notifications || []).length === 0 ? (
                      <p className="p-4 text-xs text-[#718078] text-center">No notifications yet.</p>
                    ) : (
                      (notifCtx?.notifications || []).slice(0, 8).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            if (!n.read) notifCtx?.markRead?.(n.id);
                            setNotifOpen(false);
                            if (n.data?.path && String(n.data.path).startsWith('/staff-dashboard')) {
                              navigate(n.data.path);
                            }
                          }}
                          className={`w-full text-left px-4 py-2.5 hover:bg-[#F6F4EC] transition-colors ${!n.read ? 'bg-[#F8FAF9]' : ''}`}
                        >
                          <p className="text-xs font-bold text-[#26352F]">{n.title}</p>
                          <p className="text-[11px] text-[#58685F] line-clamp-2 mt-0.5">{n.message}</p>
                        </button>
                      ))
                    )}
                    {notifCtx?.hasMore && (
                      <button type="button" onClick={notifCtx.loadMore} disabled={notifCtx.loadingMore} className="w-full min-h-10 px-4 text-xs font-bold text-[#244C40] hover:bg-[#F6F4EC] disabled:text-[#8D9B93]">
                        {notifCtx.loadingMore ? 'Loading…' : 'Load older notifications'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {!isLoading && teams.length > 0 && (
              <div className="relative flex items-center">
                <Building2 className="w-4 h-4 text-[#244C40] absolute left-3 pointer-events-none" />
                <select
                  aria-label="Active Clinic Team"
                  value={activeTeam?.doctor_id || ''}
                  onChange={(e) => switchTeam(e.target.value)}
                  className="h-10 pl-9 pr-8 rounded-xl border border-[#C8D9CE] bg-[#EBF1EE] text-xs font-bold text-[#244C40] appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#244C40]/30 max-w-[128px] min-[360px]:max-w-[168px] sm:max-w-[260px] truncate"
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.doctor_id}>
                      {t.doctorName} ({t.designation})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#244C40] absolute right-2.5 pointer-events-none" />
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto overscroll-contain min-w-0 w-full max-w-full p-3.5 sm:p-5 md:p-6 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] md:pb-6">
          <PageTransition />
        </main>
      </div>

      {/* Responsive Mobile Bottom Dock */}
      <nav className="md:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom,0.75rem))] inset-x-2 sm:inset-x-4 z-50 pointer-events-none">
        <div className="mobile-floating-dock pointer-events-auto rounded-3xl border border-[#E5E9E3] px-1.5 py-1.5 flex items-center justify-around shadow-[0_10px_28px_rgba(22,46,39,0.14)] gap-1">
          {bottomTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.path}
                to={tab.path}
                end={tab.end}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center transition-all ${
                    tab.isFab ? '-mt-6' : 'flex-1 py-1 min-h-[44px]'
                  } ${isActive ? 'text-[#244C40] font-bold' : 'text-[#58685F] font-medium'}`
                }
              >
                {({ isActive }) =>
                  tab.isFab ? (
                    <div className="flex flex-col items-center">
                      <div className="w-12 h-12 rounded-2xl bg-[#244C40] text-white flex items-center justify-center shadow-lg ring-4 ring-white">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] font-bold text-[#244C40] mt-1">{tab.name}</span>
                    </div>
                  ) : (
                    <>
                      <div className={`w-11 h-8 rounded-xl flex items-center justify-center ${isActive ? 'bg-[#EBF1EE] text-[#244C40]' : ''}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] leading-tight mt-0.5 truncate max-w-[64px]">{tab.name}</span>
                    </>
                  )
                }
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function StaffLayout() {
  return (
    <StaffScopeProvider>
      <StaffLayoutInner />
    </StaffScopeProvider>
  );
}
