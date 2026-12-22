import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Plus,
  AlertTriangle,
  Trash2,
  Download,
  History,
  CheckSquare,
} from 'lucide-react';
import { Modal } from '../../../components/Modal.jsx';
import { todayLocalStr } from '../../../lib/dateUtils.js';

export function LeavesTasksAuditPanel({
  mode = 'leaves', // 'leaves' | 'audit'
  staff = [],
  rawLeaves = [],
  tasks = [],
  activity = [],
  invitations = [],
  onCreateLeave,
  onLeaveDecision,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onResendInvite,
  onRevokeInvite,
}) {
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    staffId: staff[0]?.id || '',
    leaveType: 'Casual Leave',
    fromDate: todayLocalStr(),
    toDate: todayLocalStr(),
    reason: '',
  });
  const [taskForm, setTaskForm] = useState({
    staffId: staff[0]?.id || '',
    title: '',
    description: '',
    category: 'Operations',
    priority: 'Medium',
    dueDate: todayLocalStr(),
  });
  const [busy, setBusy] = useState(false);
  const staffById = new Map(staff.map((s) => [s.id, s]));

  const submitLeave = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onCreateLeave({ ...leaveForm, staffId: leaveForm.staffId || staff[0]?.id });
      setLeaveOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const submitTask = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onCreateTask({ ...taskForm, staffId: taskForm.staffId || staff[0]?.id });
      setTaskForm((p) => ({ ...p, title: '', description: '' }));
      setTaskOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const exportAuditCsv = () => {
    const header = ['Timestamp', 'Action', 'Actor', 'Target Type', 'Result'];
    const rows = activity.map((ev) => [
      new Date(ev.created_at).toISOString(),
      ev.action,
      ev.actor?.full_name || 'Clinic Owner',
      ev.target_type || '',
      ev.result || 'success',
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clinic-staff-audit-${todayLocalStr()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (mode === 'audit') {
    return (
      <div className="p-4 sm:p-6 space-y-6">
        {invitations.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#26352F]">Staff Invitation History ({invitations.length})</h3>
            <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden bg-white">
              {invitations.map((invite) => (
                <div key={invite.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-sm text-[#26352F]">{invite.full_name}</p>
                    <p className="text-[#58685F]">{invite.email} • {invite.designation} ({invite.role_name || invite.role_key})</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full font-bold bg-[#F6F4EC] text-[#244C40] capitalize">{invite.status}</span>
                    {invite.status !== 'accepted' && invite.status !== 'revoked' && (
                      <button onClick={() => onResendInvite(invite)} className="btn-outline text-xs h-8 px-3">Resend</button>
                    )}
                    {invite.status === 'pending' && (
                      <button onClick={() => onRevokeInvite(invite)} className="btn-danger text-xs h-8 px-3">Revoke</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#26352F] flex items-center gap-2">
              <History className="w-4 h-4 text-[#244C40]" /> Clinic HR &amp; RBAC Audit Logs ({activity.length})
            </h3>
            <button onClick={exportAuditCsv} disabled={!activity.length} className="btn-secondary text-xs h-9 px-3">
              <Download className="w-3.5 h-3.5" /> Export Audit CSV
            </button>
          </div>

          <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden bg-white max-h-96 overflow-y-auto">
            {activity.length === 0 ? (
              <p className="p-6 text-xs text-[#58685F]">No security or HR audit events recorded yet.</p>
            ) : activity.map((ev) => (
              <div key={ev.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#26352F] capitalize">{ev.action.replaceAll('_', ' ')}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ev.result === 'denied' || ev.result === 'failed' ? 'bg-[#FBF0F0] text-[#9E3A38]' : 'bg-[#EDF6F2] text-[#246649]'}`}>
                      {ev.result || 'success'}
                    </span>
                  </div>
                  <p className="text-[#58685F]">
                    Actor: {ev.actor?.full_name || 'Clinic Owner'}
                    {ev.membership?.staff_email ? ` • Target: ${ev.membership.staff_email}` : ''}
                    {ev.target_type ? ` • Scope: ${ev.target_type}` : ''}
                  </p>
                </div>
                <span className="text-[#58685F] shrink-0">{new Date(ev.created_at).toLocaleString('en-IN')}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const today = todayLocalStr();

  return (
    <div className="p-4 sm:p-6 space-y-8">
      {/* Leaves Section */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-[#26352F]">Leave Management</h3>
            <p className="text-xs text-[#58685F]">Approving a leave automatically updates daily attendance as On Leave and sends email + portal alerts.</p>
          </div>
          <button onClick={() => setLeaveOpen(true)} disabled={!staff.length} className="btn-primary text-xs">
            <Plus className="w-4 h-4" /> Log Leave Request
          </button>
        </div>

        <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden bg-white">
          {rawLeaves.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#58685F]">No leave requests recorded yet.</p>
          ) : rawLeaves.map((l) => {
            const member = staffById.get(l.staff_id);
            return (
              <div key={l.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-[#26352F]">{member?.name || 'Staff Member'}</span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#EBF1EE] text-[#244C40]">{l.leave_type}</span>
                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                      l.status === 'Approved' ? 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]'
                        : l.status === 'Rejected' ? 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]'
                          : 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]'
                    }`}>{l.status}</span>
                  </div>
                  <p className="text-xs text-[#58685F] mt-1">{l.from_date} → {l.to_date} ({l.days_count || 1} day{Number(l.days_count || 1) === 1 ? '' : 's'})</p>
                  {l.reason && <p className="text-xs text-[#26352F] italic mt-0.5">&ldquo;{l.reason}&rdquo;</p>}
                </div>
                {l.status === 'Pending' && (
                  <div className="flex gap-2">
                    <button onClick={() => onLeaveDecision(l.id, false)} className="btn-danger text-xs h-9 px-3"><XCircle className="w-3.5 h-3.5" /> Reject</button>
                    <button onClick={() => onLeaveDecision(l.id, true)} className="btn-primary text-xs h-9 px-3"><CheckCircle2 className="w-3.5 h-3.5" /> Approve</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Staff Operational Tasks Section */}
      <div className="space-y-4 pt-4 border-t border-[#E5E9E3]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-[#26352F] flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#244C40]" /> Clinic Operational Tasks ({tasks.length})
            </h3>
            <p className="text-xs text-[#58685F]">Assign clinic coordination, inventory, or front-desk tasks separately from clinical notes.</p>
          </div>
          <button onClick={() => setTaskOpen(true)} disabled={!staff.length} className="btn-outline text-xs">
            <Plus className="w-4 h-4" /> Assign Staff Task
          </button>
        </div>

        <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden bg-white">
          {tasks.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#58685F]">No operational tasks assigned yet.</p>
          ) : tasks.map((t) => {
            const overdue = t.due_date && t.due_date < today && t.status !== 'Completed' && t.status !== 'Cancelled';
            return (
              <div key={t.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-[#26352F]">{t.title}</span>
                    <span className="px-2 py-0.5 rounded-full font-bold bg-[#F6F4EC] text-[#244C40]">{t.priority}</span>
                    <span className="px-2 py-0.5 rounded-full font-bold bg-[#EBF1EE] text-[#244C40]">{t.status}</span>
                    {overdue && (
                      <span className="px-2 py-0.5 rounded-full font-bold bg-[#FBF0F0] text-[#9E3A38] flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> Overdue
                      </span>
                    )}
                  </div>
                  <p className="text-[#58685F] mt-0.5">Assigned to: <strong>{t.staffName}</strong> {t.due_date ? `• Due ${t.due_date}` : ''} • {t.category}</p>
                  {t.description && <p className="text-[#26352F] mt-1">{t.description}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <select value={t.status} onChange={(e) => onUpdateTask(t.id, { status: e.target.value })} className="crm-input w-auto h-8 text-xs">
                    {['Pending', 'In Progress', 'Completed', 'Cancelled'].map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                  <button onClick={() => onDeleteTask(t.id)} className="w-8 h-8 rounded-lg bg-[#FBF0F0] text-[#9E3A38] flex items-center justify-center" title="Delete task">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modals */}
      <Modal isOpen={leaveOpen} onClose={() => setLeaveOpen(false)} title="Log Leave Request" size="sm">
        <form onSubmit={submitLeave} className="space-y-3.5">
          <label className="block text-xs font-semibold text-[#26352F]">
            Staff Member *
            <select required value={leaveForm.staffId || staff[0]?.id || ''} onChange={(e) => setLeaveForm((p) => ({ ...p, staffId: e.target.value }))} className="crm-input mt-1">
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.role})</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-[#26352F]">
            Leave Type
            <select value={leaveForm.leaveType} onChange={(e) => setLeaveForm((p) => ({ ...p, leaveType: e.target.value }))} className="crm-input mt-1">
              {['Casual Leave', 'Sick Leave', 'Earned Leave', 'Personal Leave', 'Unpaid Leave'].map((lt) => <option key={lt} value={lt}>{lt}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-[#26352F]">From *<input required type="date" value={leaveForm.fromDate} onChange={(e) => setLeaveForm((p) => ({ ...p, fromDate: e.target.value }))} className="crm-input mt-1" /></label>
            <label className="block text-xs font-semibold text-[#26352F]">To *<input required type="date" value={leaveForm.toDate} onChange={(e) => setLeaveForm((p) => ({ ...p, toDate: e.target.value }))} className="crm-input mt-1" /></label>
          </div>
          <label className="block text-xs font-semibold text-[#26352F]">
            Reason
            <textarea rows={2} value={leaveForm.reason} onChange={(e) => setLeaveForm((p) => ({ ...p, reason: e.target.value }))} className="w-full border border-[#E5E9E3] rounded-xl px-3 py-2 text-sm mt-1" />
          </label>
          <button disabled={busy} className="btn-primary w-full">{busy ? 'Saving…' : 'Record Leave'}</button>
        </form>
      </Modal>

      <Modal isOpen={taskOpen} onClose={() => setTaskOpen(false)} title="Assign Operational Task" size="sm">
        <form onSubmit={submitTask} className="space-y-3.5">
          <label className="block text-xs font-semibold text-[#26352F]">
            Assign To *
            <select required value={taskForm.staffId || staff[0]?.id || ''} onChange={(e) => setTaskForm((p) => ({ ...p, staffId: e.target.value }))} className="crm-input mt-1">
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.role})</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-[#26352F]">
            Task Title *
            <input required value={taskForm.title} onChange={(e) => setTaskForm((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. Confirm tomorrow's follow-up slots" className="crm-input mt-1" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-[#26352F]">
              Category
              <select value={taskForm.category} onChange={(e) => setTaskForm((p) => ({ ...p, category: e.target.value }))} className="crm-input mt-1">
                {['Operations', 'Scheduling', 'Prep', 'Billing', 'Admin'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold text-[#26352F]">
              Priority
              <select value={taskForm.priority} onChange={(e) => setTaskForm((p) => ({ ...p, priority: e.target.value }))} className="crm-input mt-1">
                {['Low', 'Medium', 'High', 'Urgent'].map((pr) => <option key={pr} value={pr}>{pr}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-xs font-semibold text-[#26352F]">
            Due Date
            <input type="date" value={taskForm.dueDate} onChange={(e) => setTaskForm((p) => ({ ...p, dueDate: e.target.value }))} className="crm-input mt-1" />
          </label>
          <label className="block text-xs font-semibold text-[#26352F]">
            Description
            <textarea rows={2} value={taskForm.description} onChange={(e) => setTaskForm((p) => ({ ...p, description: e.target.value }))} className="w-full border border-[#E5E9E3] rounded-xl px-3 py-2 text-sm mt-1" />
          </label>
          <button disabled={busy} className="btn-primary w-full">{busy ? 'Assigning…' : 'Assign Task'}</button>
        </form>
      </Modal>
    </div>
  );
}
