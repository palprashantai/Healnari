import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  UserPlus,
  ShieldCheck,
  Clock,
  CalendarDays,
  Search,
  Eye,
  Pencil,
  Mail,
  Trash2,
  Building2,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  UserCheck,
  UserX,
  CheckCircle2,
  History,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import { ConfirmModal } from '../../components/Modal.jsx';
import { DashboardSkeleton } from '../../components/ui/Skeletons.jsx';
import { apiFetch } from '../../lib/apiClient.js';
import { todayLocalStr } from '../../lib/dateUtils.js';
import { LIFECYCLE_STATUS_STYLE, ROLE_TEMPLATES } from '../../lib/staffRbac.js';
import { StaffWizardModal } from '../components/staff/StaffWizardModal.jsx';
import { RolePermissionsPanel } from '../components/staff/RolePermissionsPanel.jsx';
import { AttendanceAndShiftsPanel } from '../components/staff/AttendanceAndShiftsPanel.jsx';
import { LeavesTasksAuditPanel } from '../components/staff/LeavesTasksAuditPanel.jsx';

const PAGE_SIZE = 8;

export default function DoctorStaff() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [rawStaff, setRawStaff] = useState([]);
  const [roles, setRoles] = useState([]);
  const [rawLeaves, setRawLeaves] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [activity, setActivity] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [summary, setSummary] = useState({ total: 0, active: 0, inactive: 0, pendingInvitations: 0, presentToday: 0, onLeaveToday: 0, canManageAccess: false });
  const [attendanceRows, setAttendanceRows] = useState([]);
  const [monthAttendanceRows, setMonthAttendanceRows] = useState([]);

  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('overview'); // overview | directory | roles | attendance | shifts | leaves | audit
  const [attendanceDate, setAttendanceDate] = useState(() => todayLocalStr());

  // Directory filters, search, sort & pagination
  const [search, setSearch] = useState('');
  const [filterDept, setFilterDept] = useState('ALL');
  const [filterRole, setFilterRole] = useState('ALL');
  const [filterLifecycle, setFilterLifecycle] = useState('ALL');
  const [sortBy, setSortBy] = useState('name');
  const [sortDir, setSortDir] = useState('asc');
  const [page, setPage] = useState(1);

  // Modals
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [removeTarget, setRemoveTarget] = useState(null);

  const monthKey = attendanceDate.slice(0, 7);

  const loadAll = useCallback(async () => {
    try {
      const [s, rl, l, i, m, a, tk, sum, att, mAtt] = await Promise.all([
        apiFetch('/staff'),
        apiFetch('/staff/roles'),
        apiFetch('/staff/leaves'),
        apiFetch('/staff/invitations'),
        apiFetch('/staff/memberships'),
        apiFetch('/staff/activity?limit=60'),
        apiFetch('/staff/tasks'),
        apiFetch('/staff/summary'),
        apiFetch(`/staff/attendance?date=${attendanceDate}`),
        apiFetch(`/staff/attendance?month=${monthKey}`),
      ]);
      setRawStaff(s || []);
      setRoles(rl || []);
      setRawLeaves(l || []);
      setInvitations(i || []);
      setMemberships(m || []);
      setActivity(a || []);
      setTasks(tk || []);
      setSummary(sum || {});
      setAttendanceRows(att || []);
      setMonthAttendanceRows(mAtt || []);
    } catch (err) {
      toast(err.message || 'Failed to load Clinic HRMS', 'error');
    } finally {
      setLoading(false);
    }
  }, [attendanceDate, monthKey, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const membershipByEmail = useMemo(
    () => new Map(memberships.map((m) => [String(m.staff_email || '').toLowerCase(), m])),
    [memberships],
  );

  const staff = useMemo(
    () =>
      rawStaff.map((s) => {
        const mem = s.email ? membershipByEmail.get(s.email.toLowerCase()) : null;
        const life = s.lifecycle_status || (s.status === 'On Duty' ? 'Active' : 'Deactivated');
        const loginStatus = mem
          ? mem.status === 'active'
            ? 'Active'
            : 'Revoked'
          : life === 'Invited'
            ? 'Pending Invite'
            : 'Not Invited';
        return {
          ...s,
          lifecycle_status: life,
          loginStatus,
          joinedLabel: s.joined_on
            ? new Date(s.joined_on).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
            : '—',
          avatar: (s.name || 'S').split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2),
        };
      }),
    [rawStaff, membershipByEmail],
  );

  const departments = useMemo(
    () => Array.from(new Set(staff.map((s) => s.department).filter(Boolean))),
    [staff],
  );

  const filteredDirectory = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = staff.filter((s) => {
      if (filterDept !== 'ALL' && s.department !== filterDept) return false;
      if (filterRole !== 'ALL' && s.role_key !== filterRole) return false;
      if (filterLifecycle !== 'ALL' && s.lifecycle_status !== filterLifecycle) return false;
      if (q) {
        const hay = `${s.name} ${s.email || ''} ${s.employee_code || ''} ${s.role || ''} ${s.department || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const av = String(a[sortBy] || '').toLowerCase();
      const bv = String(b[sortBy] || '').toLowerCase();
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
    return list;
  }, [staff, search, filterDept, filterRole, filterLifecycle, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredDirectory.length / PAGE_SIZE));
  const paginatedStaff = filteredDirectory.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, filterDept, filterRole, filterLifecycle]);

  const toggleSort = (col) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  // API Handlers
  const handleWizardSubmit = async (payload) => {
    if (editTarget) {
      await apiFetch(`/staff/${editTarget.id}`, { method: 'PUT', body: payload });
      toast('Staff HRMS profile updated.', 'success');
      setEditTarget(null);
    } else {
      const res = await apiFetch('/staff', { method: 'POST', body: payload });
      if (res?.invitationSent) toast(`Invitation link emailed to ${payload.email}.`, 'success');
      else if (res?.invitationWarning) toast(res.invitationWarning, 'warning');
      else toast(`${payload.name} saved as Draft.`, 'info');
    }
    await loadAll();
  };

  const handleSendInvite = async (staffId) => {
    try {
      await apiFetch(`/staff/${staffId}/send-invitation`, { method: 'POST' });
      await loadAll();
      toast('Secure 7-day invitation sent.', 'success');
    } catch (err) {
      toast(err.message || 'Unable to send invitation', 'error');
    }
  };

  const handleRemove = async () => {
    try {
      await apiFetch(`/staff/${removeTarget.id}`, { method: 'DELETE' });
      await loadAll();
      toast(`${removeTarget.name} deactivated and sessions revoked.`, 'info');
    } catch (err) {
      toast(err.message || 'Unable to deactivate staff', 'error');
    }
    setRemoveTarget(null);
  };

  const handleSaveAttendance = async (member, status, checkInTime, checkOutTime) => {
    try {
      await apiFetch('/staff/attendance', {
        method: 'POST',
        body: {
          staffId: member.id,
          attendanceDate,
          status,
          checkInTime: status === 'Present' || status === 'Half Day' ? checkInTime : undefined,
          checkOutTime: status === 'Present' ? checkOutTime : undefined,
        },
      });
      await loadAll();
      toast(`${member.name} marked ${status}.`, 'success');
    } catch (err) {
      toast(err.message || 'Unable to save attendance', 'error');
    }
  };

  const handleBulkPresent = async () => {
    try {
      await apiFetch('/staff/attendance/bulk', { method: 'POST', body: { attendanceDate, status: 'Present' } });
      await loadAll();
      toast('Marked active team Present.', 'success');
    } catch (err) {
      toast(err.message || 'Bulk attendance failed', 'error');
    }
  };

  const handleReviewCorrection = async (attendanceId, decision) => {
    try {
      await apiFetch(`/staff/attendance/${attendanceId}/correction`, { method: 'PUT', body: { decision } });
      await loadAll();
      toast(`Correction ${decision.toLowerCase()}.`, 'success');
    } catch (err) {
      toast(err.message || 'Unable to review correction', 'error');
    }
  };

  const handleUpdateShift = async (staffId, shiftPatch) => {
    try {
      await apiFetch(`/staff/${staffId}`, { method: 'PUT', body: shiftPatch });
      await loadAll();
      toast('Shift schedule updated & staff notified.', 'success');
    } catch (err) {
      toast(err.message || 'Unable to update shift', 'error');
    }
  };

  const handleCreateRole = async (payload) => {
    const created = await apiFetch('/staff/roles', { method: 'POST', body: payload });
    await loadAll();
    toast('Custom role created.', 'success');
    return created;
  };

  const handleUpdateRole = async (id, patch) => {
    await apiFetch(`/staff/roles/${id}`, { method: 'PUT', body: patch });
    await loadAll();
    toast('Role permissions updated.', 'success');
  };

  const handleDeleteRole = async (id) => {
    await apiFetch(`/staff/roles/${id}`, { method: 'DELETE' });
    await loadAll();
    toast('Custom role removed.', 'info');
  };

  const handleUpdateMembership = async (membership, patch) => {
    try {
      await apiFetch(`/staff/memberships/${membership.id}`, { method: 'PUT', body: patch });
      await loadAll();
      toast('Team access updated.', 'success');
    } catch (err) {
      toast(err.message || 'Unable to update access', 'error');
    }
  };

  const handleCreateLeave = async (payload) => {
    await apiFetch('/staff/leaves', { method: 'POST', body: payload });
    await loadAll();
    toast('Leave recorded.', 'success');
  };

  const handleLeaveDecision = async (id, approve) => {
    await apiFetch(`/staff/leaves/${id}`, { method: 'PUT', body: { status: approve ? 'Approved' : 'Rejected' } });
    await loadAll();
    toast(`Leave ${approve ? 'approved & synced' : 'rejected'}.`, approve ? 'success' : 'info');
  };

  const handleCreateTask = async (payload) => {
    await apiFetch('/staff/tasks', { method: 'POST', body: payload });
    await loadAll();
    toast('Operational task assigned & staff notified.', 'success');
  };

  const handleUpdateTask = async (id, patch) => {
    await apiFetch(`/staff/tasks/${id}`, { method: 'PUT', body: patch });
    await loadAll();
    toast('Task updated.', 'success');
  };

  const handleDeleteTask = async (id) => {
    await apiFetch(`/staff/tasks/${id}`, { method: 'DELETE' });
    await loadAll();
    toast('Task removed.', 'info');
  };

  const handleResendInvite = async (invite) => {
    await apiFetch(`/staff/invitations/${invite.id}/resend`, { method: 'POST' });
    await loadAll();
    toast(`Invitation resent to ${invite.email}.`, 'success');
  };

  const handleRevokeInvite = async (invite) => {
    await apiFetch(`/staff/invitations/${invite.id}`, { method: 'DELETE' });
    await loadAll();
    toast('Invitation revoked.', 'info');
  };

  if (loading) return <DashboardSkeleton />;

  const pendingLeaves = rawLeaves.filter((l) => l.status === 'Pending');
  const pendingInvitesList = invitations.filter((i) => i.status === 'pending');

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#244C40] bg-[#EBF1EE] border border-[#C8D9CE] px-3 py-1 rounded-full mb-2">
            <Building2 className="w-3.5 h-3.5" /> Clinic HRMS &amp; RBAC
          </span>
          <h1 className="text-2xl font-extrabold text-[#26352F] font-display">Staff Management &amp; Operations</h1>
          <p className="text-sm text-[#58685F] mt-0.5">
            Manage clinic roles, least-privilege RBAC permissions, independent staff logins, attendance, shifts, leaves, and tasks.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button onClick={() => setTab('roles')} className="btn-outline text-xs">
            <ShieldCheck className="w-4 h-4" /> Manage Roles
          </button>
          <button onClick={() => { setEditTarget(null); setWizardOpen(true); }} className="btn-primary text-xs">
            <UserPlus className="w-4 h-4" /> Add / Invite Staff
          </button>
        </div>
      </div>

      {/* 6 Overview Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Total Staff', value: summary.total ?? staff.length, icon: Users, tone: 'bg-[#EBF1EE] text-[#244C40]' },
          { label: 'Active Staff', value: summary.active ?? 0, icon: UserCheck, tone: 'bg-[#EDF6F2] text-[#2E7D5B]' },
          { label: 'Inactive', value: summary.inactive ?? 0, icon: UserX, tone: 'bg-[#F0EFE9] text-[#58685F]' },
          { label: 'Pending Invites', value: summary.pendingInvitations ?? 0, icon: Mail, tone: 'bg-[#FBF5EA] text-[#8F601C]' },
          { label: 'Present Today', value: summary.presentToday ?? 0, icon: CheckCircle2, tone: 'bg-[#EDF6F2] text-[#2E7D5B]' },
          { label: 'On Leave Today', value: summary.onLeaveToday ?? 0, icon: CalendarDays, tone: 'bg-[#FBF2F1] text-[#824B45]' },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="bg-white rounded-2xl border border-[#E5E9E3] p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#58685F]">{kpi.label}</span>
                <span className={`w-8 h-8 rounded-xl flex items-center justify-center ${kpi.tone}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-extrabold text-[#26352F] mt-2 tabular-nums">{kpi.value}</div>
            </div>
          );
        })}
      </div>

      {/* Main Tabbed Workspace */}
      <div className="bg-white rounded-2xl border border-[#E5E9E3] shadow-xs overflow-hidden">
        <div className="flex overflow-x-auto hide-scrollbar border-b border-[#E5E9E3] bg-[#FCFBF8] px-2 sm:px-4">
          {[
            ['overview', 'Overview', null],
            ['directory', 'Directory', staff.length],
            ['roles', 'Roles & RBAC', roles.length],
            ['attendance', 'Attendance', attendanceRows.length],
            ['shifts', 'Shifts', staff.length],
            ['leaves', 'Leaves & Tasks', pendingLeaves.length + tasks.filter((t) => t.status !== 'Completed').length],
            ['audit', 'Audit & Invites', activity.length],
          ].map(([key, label, badge]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-4 py-3.5 text-xs sm:text-sm font-bold whitespace-nowrap flex items-center gap-2 border-b-2 transition-colors ${
                tab === key ? 'border-[#244C40] text-[#244C40] bg-white' : 'border-transparent text-[#58685F] hover:text-[#26352F]'
              }`}
            >
              {label}
              {badge !== null && (
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${tab === key ? 'bg-[#EBF1EE] text-[#244C40]' : 'bg-[#F0EFE9] text-[#58685F]'}`}>
                  {badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* OVERVIEW TAB */}
        {tab === 'overview' && (
          <div className="p-4 sm:p-6 space-y-6">
            <div className="flex flex-wrap gap-2.5">
              <button onClick={() => { setEditTarget(null); setWizardOpen(true); }} className="btn-primary text-xs"><UserPlus className="w-4 h-4" /> Add / Invite Staff</button>
              <button onClick={() => setTab('roles')} className="btn-outline text-xs"><ShieldCheck className="w-4 h-4" /> Manage Roles &amp; Permissions</button>
              <button onClick={() => setTab('attendance')} className="btn-secondary text-xs"><Clock className="w-4 h-4" /> View Attendance</button>
              <button onClick={() => setTab('leaves')} className="btn-secondary text-xs"><CalendarDays className="w-4 h-4" /> Manage Leave &amp; Tasks</button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="border border-[#E5E9E3] rounded-2xl p-4 space-y-3 bg-[#FCFBF8]">
                <h3 className="font-bold text-sm text-[#26352F]">Recently Added Team ({staff.slice(-4).length})</h3>
                {staff.length === 0 ? (
                  <p className="text-xs text-[#58685F]">No team members yet. Start by inviting a receptionist, nurse, or billing executive.</p>
                ) : (
                  <div className="space-y-2">
                    {staff.slice(-4).reverse().map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => navigate(`/doctor-dashboard/staff/${s.id}`)}
                        className="w-full text-left bg-white border border-[#E5E9E3] hover:border-[#789985] rounded-xl p-3 flex items-center justify-between gap-3 text-xs transition-colors"
                      >
                        <div>
                          <p className="font-bold text-[#26352F] hover:text-[#244C40]">{s.name}</p>
                          <p className="text-[#58685F]">{s.role} • {s.department || 'Clinic'}</p>
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-full font-bold border ${LIFECYCLE_STATUS_STYLE[s.lifecycle_status] || LIFECYCLE_STATUS_STYLE.Active}`}>
                          {s.lifecycle_status}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-[#E5E9E3] rounded-2xl p-4 space-y-3 bg-[#FCFBF8]">
                <h3 className="font-bold text-sm text-[#26352F] flex items-center gap-1.5">
                  <History className="w-4 h-4 text-[#244C40]" /> Recent Staff Activity &amp; Pending Invites ({pendingInvitesList.length})
                </h3>
                {activity.slice(0, 4).length === 0 ? (
                  <p className="text-xs text-[#58685F]">No recent staff events recorded.</p>
                ) : (
                  <div className="space-y-2">
                    {activity.slice(0, 4).map((ev) => (
                      <div key={ev.id} className="bg-white border border-[#E5E9E3] rounded-xl p-3 flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#26352F] capitalize">{ev.action.replaceAll('_', ' ')}</span>
                        <span className="text-[#58685F]">{new Date(ev.created_at).toLocaleDateString('en-IN')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* DIRECTORY TAB */}
        {tab === 'directory' && (
          <div className="p-4 sm:p-6 space-y-4">
            {/* Search & Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#58685F] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, email, ID..."
                  className="crm-input pl-10"
                />
              </div>
              <select value={filterDept} onChange={(e) => setFilterDept(e.target.value)} className="crm-input">
                <option value="ALL">All Departments</option>
                {departments.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <select value={filterRole} onChange={(e) => setFilterRole(e.target.value)} className="crm-input">
                <option value="ALL">All Role Templates</option>
                {Object.values(ROLE_TEMPLATES).map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
              </select>
              <select value={filterLifecycle} onChange={(e) => setFilterLifecycle(e.target.value)} className="crm-input">
                <option value="ALL">All Lifecycle Statuses</option>
                {Object.keys(LIFECYCLE_STATUS_STYLE).map((st) => <option key={st} value={st}>{st}</option>)}
              </select>
            </div>

            {paginatedStaff.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#58685F]">No matching team members found.</div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block crm-table-container">
                  <table className="crm-table">
                    <thead>
                      <tr>
                        <th className="cursor-pointer" onClick={() => toggleSort('name')}>
                          <span className="inline-flex items-center gap-1">Staff Member <ArrowUpDown className="w-3 h-3" /></span>
                        </th>
                        <th>ID &amp; Dept</th>
                        <th className="cursor-pointer" onClick={() => toggleSort('role')}>
                          <span className="inline-flex items-center gap-1">Designation &amp; Role <ArrowUpDown className="w-3 h-3" /></span>
                        </th>
                        <th>Joined</th>
                        <th>Status &amp; Login</th>
                        <th className="text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedStaff.map((s) => (
                        <tr key={s.id} className="hover:bg-[#FCFBF8]">
                          <td>
                            <button
                              type="button"
                              onClick={() => navigate(`/doctor-dashboard/staff/${s.id}`)}
                              className="flex items-center gap-3 text-left group"
                            >
                              <div className="w-9 h-9 rounded-xl bg-[#EBF1EE] text-[#244C40] font-bold text-xs flex items-center justify-center shrink-0">{s.avatar}</div>
                              <div className="min-w-0">
                                <p className="font-bold text-sm text-[#26352F] group-hover:text-[#244C40] group-hover:underline">{s.name}</p>
                                <p className="text-xs text-[#58685F]">{s.email} {s.phone ? `· ${s.phone}` : ''}</p>
                              </div>
                            </button>
                          </td>
                          <td className="text-xs">
                            <p className="font-mono font-bold text-[#26352F]">{s.employee_code || '—'}</p>
                            <p className="text-[#58685F]">{s.department || 'Clinical Support'}</p>
                          </td>
                          <td className="text-xs">
                            <p className="font-bold text-[#26352F]">{s.role}</p>
                            <p className="text-[#244C40]">{ROLE_TEMPLATES[s.role_key]?.name || s.role_key}</p>
                          </td>
                          <td className="text-xs text-[#58685F]">{s.joinedLabel}</td>
                          <td className="text-xs space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full font-bold border text-[11px] ${LIFECYCLE_STATUS_STYLE[s.lifecycle_status] || LIFECYCLE_STATUS_STYLE.Active}`}>
                              {s.lifecycle_status}
                            </span>
                            <p className="text-[11px] text-[#58685F]">Login: {s.loginStatus}</p>
                          </td>
                          <td>
                            <div className="flex justify-end gap-1.5">
                              <button onClick={() => navigate(`/doctor-dashboard/staff/${s.id}`)} className="w-8 h-8 rounded-lg border border-[#E5E9E3] text-[#244C40] flex items-center justify-center hover:bg-[#EBF1EE]" title="Open Full Staff Page (Calendar, Payslips & Attendance)">
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button onClick={() => { setEditTarget(s); setWizardOpen(true); }} className="w-8 h-8 rounded-lg border border-[#E5E9E3] text-[#26352F] flex items-center justify-center hover:bg-[#F6F4EC]" title="Edit">
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {!s.staff_user_id && s.email && (
                                <button onClick={() => handleSendInvite(s.id)} className="w-8 h-8 rounded-lg border border-[#C8D9CE] bg-[#EBF1EE] text-[#244C40] flex items-center justify-center" title="Send 7-Day Invite">
                                  <Mail className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button onClick={() => setRemoveTarget(s)} className="w-8 h-8 rounded-lg border border-[#ECCACA] bg-[#FBF0F0] text-[#9E3A38] flex items-center justify-center" title="Deactivate">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Responsive Mobile Cards (<= 767px) */}
                <div className="md:hidden space-y-3">
                  {paginatedStaff.map((s) => (
                    <div key={s.id} className="border border-[#E5E9E3] rounded-2xl p-4 bg-white space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-[#EBF1EE] text-[#244C40] font-bold text-xs flex items-center justify-center shrink-0">{s.avatar}</div>
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-[#26352F] truncate">{s.name}</p>
                            <p className="text-xs text-[#244C40] font-semibold">{s.role}</p>
                            <p className="text-xs text-[#58685F] truncate">{s.email}</p>
                          </div>
                        </div>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${LIFECYCLE_STATUS_STYLE[s.lifecycle_status] || LIFECYCLE_STATUS_STYLE.Active}`}>
                          {s.lifecycle_status}
                        </span>
                      </div>
                      <div className="text-xs text-[#58685F] flex flex-wrap gap-x-3 gap-y-1">
                        <span>ID: {s.employee_code || '—'}</span>
                        <span>Dept: {s.department || 'Clinic'}</span>
                        <span>Login: {s.loginStatus}</span>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-[#F0EFE9]">
                        <button onClick={() => navigate(`/doctor-dashboard/staff/${s.id}`)} className="btn-secondary text-xs h-9 px-3 flex-1">View Full Profile</button>
                        <button onClick={() => { setEditTarget(s); setWizardOpen(true); }} className="btn-outline text-xs h-9 px-3 flex-1">Edit</button>
                        {!s.staff_user_id && s.email && (
                          <button onClick={() => handleSendInvite(s.id)} className="btn-primary text-xs h-9 px-3">Invite</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Pagination */}
                <div className="flex items-center justify-between pt-2 text-xs text-[#58685F]">
                  <span>Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filteredDirectory.length)} of {filteredDirectory.length}</span>
                  <div className="flex gap-1.5">
                    <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="btn-secondary h-8 px-2.5 disabled:opacity-40"><ChevronLeft className="w-4 h-4" /></button>
                    <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="btn-secondary h-8 px-2.5 disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* ROLES & RBAC MATRIX TAB */}
        {tab === 'roles' && (
          <RolePermissionsPanel
            roles={roles}
            memberships={memberships}
            canManageAccess={summary.canManageAccess}
            onCreateRole={handleCreateRole}
            onUpdateRole={handleUpdateRole}
            onDeleteRole={handleDeleteRole}
            onUpdateMembership={handleUpdateMembership}
          />
        )}

        {/* ATTENDANCE TAB */}
        {tab === 'attendance' && (
          <AttendanceAndShiftsPanel
            mode="attendance"
            staff={staff}
            attendanceDate={attendanceDate}
            onDateChange={setAttendanceDate}
            attendanceRows={attendanceRows}
            monthAttendanceRows={monthAttendanceRows}
            rawLeaves={rawLeaves}
            onSaveAttendance={handleSaveAttendance}
            onBulkPresent={handleBulkPresent}
            onReviewCorrection={handleReviewCorrection}
          />
        )}

        {/* SHIFTS TAB */}
        {tab === 'shifts' && (
          <AttendanceAndShiftsPanel
            mode="shifts"
            staff={staff}
            attendanceDate={attendanceDate}
            rawLeaves={rawLeaves}
            onUpdateShift={handleUpdateShift}
          />
        )}

        {/* LEAVES & TASKS TAB */}
        {tab === 'leaves' && (
          <LeavesTasksAuditPanel
            mode="leaves"
            staff={staff}
            rawLeaves={rawLeaves}
            tasks={tasks}
            onCreateLeave={handleCreateLeave}
            onLeaveDecision={handleLeaveDecision}
            onCreateTask={handleCreateTask}
            onUpdateTask={handleUpdateTask}
            onDeleteTask={handleDeleteTask}
          />
        )}

        {/* AUDIT & INVITES TAB */}
        {tab === 'audit' && (
          <LeavesTasksAuditPanel
            mode="audit"
            activity={activity}
            invitations={invitations}
            onResendInvite={handleResendInvite}
            onRevokeInvite={handleRevokeInvite}
          />
        )}
      </div>

      {/* Modals */}
      <StaffWizardModal
        isOpen={wizardOpen}
        onClose={() => { setWizardOpen(false); setEditTarget(null); }}
        onSubmit={handleWizardSubmit}
        roles={roles}
        existing={editTarget}
        defaultManager={user?.name || ''}
      />
      <ConfirmModal
        isOpen={!!removeTarget}
        onClose={() => setRemoveTarget(null)}
        onConfirm={handleRemove}
        title={`Deactivate ${removeTarget?.name}?`}
        message="This revokes their portal membership, signs out orphaned sessions immediately, and preserves all historical attendance and audit logs."
        confirmLabel="Deactivate & Revoke"
        confirmStyle="danger"
      />
    </div>
  );
}
