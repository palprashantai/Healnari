import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarCheck,
  Clock,
  CalendarDays,
  CheckSquare,
  Plus,
  Users,
  Wallet,
  Building2,
  AlertTriangle,
  CheckCircle2,
  Phone,
} from 'lucide-react';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { apiFetch } from '../../lib/apiClient.js';
import { todayLocalStr } from '../../lib/dateUtils.js';
import { useStaffScope } from '../context/StaffScopeContext.jsx';
import { StaffModuleGuard } from '../layouts/StaffLayout.jsx';

export function StaffAppointmentsPage() {
  const { activeTeam, can } = useStaffScope();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [filterStatus, setFilterStatus] = useState('All');
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ patientId: '', scheduledDate: todayLocalStr(), scheduledTime: '10:00', type: 'In-Clinic Consultation', notes: '' });
  const [busy, setBusy] = useState(false);

  const apptsQuery = useQuery({
    queryKey: ['staff-appointments', activeTeam?.doctor_id],
    queryFn: () => apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments`),
    enabled: Boolean(activeTeam?.doctor_id) && can('appointments', 'view'),
  });

  const patientsQuery = useQuery({
    queryKey: ['staff-patients-list', activeTeam?.doctor_id],
    queryFn: () => apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/patients`),
    enabled: Boolean(activeTeam?.doctor_id) && can('patients', 'view'),
  });

  const updateStatus = async (appointmentId, status) => {
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments/${appointmentId}`, {
        method: 'PUT',
        body: { status },
      });
      await queryClient.invalidateQueries({ queryKey: ['staff-appointments', activeTeam.doctor_id] });
      toast(`Appointment marked ${status}.`, 'success');
    } catch (err) {
      toast(err.message || 'Action not permitted', 'error');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments`, {
        method: 'POST',
        body: form,
      });
      await queryClient.invalidateQueries({ queryKey: ['staff-appointments', activeTeam.doctor_id] });
      toast('Appointment created.', 'success');
      setCreateOpen(false);
    } catch (err) {
      toast(err.message || 'Unable to create appointment', 'error');
    } finally {
      setBusy(false);
    }
  };

  const list = (apptsQuery.data || []).filter((a) => filterStatus === 'All' || a.status === filterStatus);

  return (
    <StaffModuleGuard moduleKey="appointments" actionKey="view" moduleName="Appointments">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[#26352F] font-display">Clinic Appointments</h1>
            <p className="text-xs text-[#58685F]">Managing schedule for {activeTeam?.doctorName}</p>
          </div>
          {can('appointments', 'create') && (
            <button onClick={() => setCreateOpen(true)} className="btn-primary text-xs">
              <Plus className="w-4 h-4" /> New Appointment
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['All', 'Requested', 'Upcoming', 'Waiting', 'Completed', 'Cancelled'].map((s) => (
            <button
              key={s}
              onClick={() => setFilterStatus(s)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                filterStatus === s ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-white text-[#58685F] border-[#E5E9E3]'
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
          {apptsQuery.isLoading ? (
            <p className="p-6 text-sm text-[#58685F]">Loading appointments…</p>
          ) : list.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#58685F]">No matching appointments found.</p>
          ) : list.map((apt) => (
            <div key={apt.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-[#26352F]">{apt.patientName}</span>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F6F4EC] border border-[#E5E9E3] text-[#244C40]">{apt.status}</span>
                </div>
                <p className="text-xs text-[#58685F] mt-1">{apt.scheduled_date} • {apt.scheduled_time} • {apt.type}</p>
                {apt.patientPhone && (
                  <a href={`tel:${apt.patientPhone}`} className="inline-flex items-center gap-1 text-xs font-semibold text-[#244C40] mt-1">
                    <Phone className="w-3 h-3" /> {apt.patientPhone}
                  </a>
                )}
              </div>

              {can('appointments', 'edit') && (
                <div className="flex flex-wrap gap-2">
                  {apt.status === 'Upcoming' && (
                    <button onClick={() => updateStatus(apt.id, 'Waiting')} className="btn-outline text-xs h-9 px-3">Check In</button>
                  )}
                  {apt.status === 'Requested' && (
                    <button onClick={() => updateStatus(apt.id, 'Approved')} className="btn-primary text-xs h-9 px-3">Approve Slot</button>
                  )}
                  {apt.status !== 'Cancelled' && (
                    <button onClick={() => updateStatus(apt.id, 'Cancelled')} className="btn-danger text-xs h-9 px-3">Cancel</button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create Clinic Appointment" size="sm">
          <form onSubmit={handleCreate} className="space-y-3.5">
            <div>
              <label className="text-xs font-semibold text-[#26352F] mb-1 block">Clinic Patient *</label>
              <select required value={form.patientId} onChange={(e) => setForm((p) => ({ ...p, patientId: e.target.value }))} className="crm-input">
                <option value="">Select patient…</option>
                {(patientsQuery.data || []).map((pt) => <option key={pt.id} value={pt.id}>{pt.full_name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Date *</label>
                <input required type="date" value={form.scheduledDate} onChange={(e) => setForm((p) => ({ ...p, scheduledDate: e.target.value }))} className="crm-input" />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Time *</label>
                <input required type="time" value={form.scheduledTime} onChange={(e) => setForm((p) => ({ ...p, scheduledTime: e.target.value }))} className="crm-input" />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#26352F] mb-1 block">Consultation Type</label>
              <input value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))} className="crm-input" />
            </div>
            <button disabled={busy} className="btn-primary w-full">{busy ? 'Saving…' : 'Create Appointment'}</button>
          </form>
        </Modal>
      </div>
    </StaffModuleGuard>
  );
}

export function StaffPatientsPage() {
  const { activeTeam, can } = useStaffScope();
  const patientsQuery = useQuery({
    queryKey: ['staff-patients-list', activeTeam?.doctor_id],
    queryFn: () => apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/patients`),
    enabled: Boolean(activeTeam?.doctor_id) && can('patients', 'view'),
  });

  return (
    <StaffModuleGuard moduleKey="patients" actionKey="view" moduleName="Patients">
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-extrabold text-[#26352F] font-display">Clinic Patients (Authorized Scope)</h1>
          <p className="text-xs text-[#58685F]">Displays only basic contact details authorized for coordination &amp; front desk.</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
          {patientsQuery.isLoading ? (
            <p className="p-6 text-sm text-[#58685F]">Loading patients…</p>
          ) : (patientsQuery.data || []).length === 0 ? (
            <p className="p-8 text-center text-sm text-[#58685F]">No clinic patients found.</p>
          ) : (patientsQuery.data || []).map((p) => (
            <div key={p.id} className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm text-[#26352F]">{p.full_name}</p>
                <p className="text-xs text-[#58685F]">{p.phone || 'No phone recorded'}</p>
              </div>
              {p.phone && <a href={`tel:${p.phone}`} className="btn-secondary text-xs h-9 px-3">Call</a>}
            </div>
          ))}
        </div>
      </div>
    </StaffModuleGuard>
  );
}

export function StaffBillingPage() {
  const { activeTeam, can } = useStaffScope();
  const billingQuery = useQuery({
    queryKey: ['staff-billing', activeTeam?.doctor_id],
    queryFn: () => apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/billing`),
    enabled: Boolean(activeTeam?.doctor_id) && can('billing', 'view'),
  });

  return (
    <StaffModuleGuard moduleKey="billing" actionKey="view" moduleName="Billing & Payments">
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-extrabold text-[#26352F] font-display">Billing &amp; Payment Status</h1>
          <p className="text-xs text-[#58685F]">Authorized clinic billing overview for {activeTeam?.doctorName}</p>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
          {billingQuery.isLoading ? (
            <p className="p-6 text-sm text-[#58685F]">Loading billing records…</p>
          ) : (billingQuery.data || []).length === 0 ? (
            <p className="p-8 text-center text-sm text-[#58685F]">No billing transactions recorded yet.</p>
          ) : (billingQuery.data || []).map((item) => (
            <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="font-bold text-sm text-[#26352F]">{item.service || item.category || 'Clinic Consultation'}</p>
                <p className="text-xs text-[#58685F]">{new Date(item.created_at).toLocaleDateString('en-IN')} • {item.method || 'Online'}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-extrabold text-sm text-[#26352F]">{item.amount}</span>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EBF1EE] text-[#244C40]">{item.status}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </StaffModuleGuard>
  );
}

export function StaffManagerOpsPage() {
  const { activeTeam, activeHrms, can } = useStaffScope();
  const toast = useToast();
  const [busyId, setBusyId] = useState(null);
  const opsQuery = useQuery({
    queryKey: ['staff-manager-ops', activeTeam?.doctor_id],
    queryFn: () => apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/operations`),
    enabled: Boolean(activeTeam?.doctor_id) && can('staff_management', 'view'),
  });

  const data = opsQuery.data || { roster: [], todayAttendance: [], pendingLeaves: [], pendingCorrections: [] };
  const myStaffId = activeHrms?.staff?.id;

  const reviewLeave = async (leaveId, status) => {
    setBusyId(leaveId);
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/leaves/${leaveId}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      toast(`Leave ${status.toLowerCase()}.`, 'success');
      opsQuery.refetch();
    } catch (err) {
      toast(err.message || 'Unable to review leave', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const reviewCorrection = async (attId, decision) => {
    setBusyId(attId);
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/attendance/${attId}/correction`, {
        method: 'PUT',
        body: JSON.stringify({ decision }),
      });
      toast(`Correction ${decision.toLowerCase()}.`, 'success');
      opsQuery.refetch();
    } catch (err) {
      toast(err.message || 'Unable to review correction', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <StaffModuleGuard moduleKey="staff_management" actionKey="view" moduleName="Clinic Operations">
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-extrabold text-[#26352F] font-display">Clinic Operations Overview</h1>
          <p className="text-xs text-[#58685F]">Operational visibility for {activeTeam?.doctorName}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4">
            <p className="text-xs font-semibold text-[#58685F]">Team Size</p>
            <p className="text-2xl font-extrabold text-[#244C40] mt-1">{data.roster.length}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4">
            <p className="text-xs font-semibold text-[#58685F]">Checked In Today</p>
            <p className="text-2xl font-extrabold text-[#2E7D5B] mt-1">{data.todayAttendance.length}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4">
            <p className="text-xs font-semibold text-[#58685F]">Pending Approvals</p>
            <p className="text-2xl font-extrabold text-[#8F601C] mt-1">
              {data.pendingLeaves.length + (data.pendingCorrections?.length || 0)}
            </p>
          </div>
        </div>

        {can('leave_management', 'approve') && data.pendingLeaves.length > 0 && (
          <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
            <div className="px-4 py-3 font-bold text-sm text-[#26352F] bg-[#FCFBF8]">Pending Leave Approvals</div>
            {data.pendingLeaves.map((leave) => (
              <div key={leave.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-sm text-[#26352F]">
                    {leave.staff?.name || 'Staff Member'} — {leave.leave_type}
                  </p>
                  <p className="text-[#58685F]">
                    {leave.from_date} to {leave.to_date} {leave.reason ? `• ${leave.reason}` : ''}
                  </p>
                </div>
                {leave.staff_id === myStaffId ? (
                  <span className="text-[11px] text-[#718078] font-medium">Own request (Doctor review required)</span>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      disabled={busyId === leave.id}
                      onClick={() => reviewLeave(leave.id, 'Approved')}
                      className="px-3 py-1.5 rounded-lg bg-[#EBF7F1] text-[#2E7D5B] font-bold hover:bg-[#D9EFE4]"
                    >
                      Approve
                    </button>
                    <button
                      disabled={busyId === leave.id}
                      onClick={() => reviewLeave(leave.id, 'Rejected')}
                      className="px-3 py-1.5 rounded-lg bg-[#FBF0F0] text-[#9E3A38] font-bold hover:bg-[#F5E0E0]"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {can('attendance', 'approve') && (data.pendingCorrections || []).length > 0 && (
          <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
            <div className="px-4 py-3 font-bold text-sm text-[#26352F] bg-[#FCFBF8]">Pending Attendance Corrections</div>
            {data.pendingCorrections.map((c) => (
              <div key={c.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-sm text-[#26352F]">
                    {c.staff?.name || 'Staff Member'} — {c.attendance_date}
                  </p>
                  <p className="text-[#58685F]">
                    Requested: {c.requested_status} ({c.requested_check_in || '--'}–{c.requested_check_out || '--'}) • {c.correction_reason}
                  </p>
                </div>
                {c.staff_id === myStaffId ? (
                  <span className="text-[11px] text-[#718078] font-medium">Own request (Doctor review required)</span>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      disabled={busyId === c.id}
                      onClick={() => reviewCorrection(c.id, 'Approved')}
                      className="px-3 py-1.5 rounded-lg bg-[#EBF7F1] text-[#2E7D5B] font-bold hover:bg-[#D9EFE4]"
                    >
                      Approve
                    </button>
                    <button
                      disabled={busyId === c.id}
                      onClick={() => reviewCorrection(c.id, 'Rejected')}
                      className="px-3 py-1.5 rounded-lg bg-[#FBF0F0] text-[#9E3A38] font-bold hover:bg-[#F5E0E0]"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
          <div className="px-4 py-3 font-bold text-sm text-[#26352F] bg-[#FCFBF8]">Clinic Staff Roster</div>
          {data.roster.map((r) => (
            <div key={r.id} className="p-4 flex items-center justify-between text-xs">
              <div>
                <p className="font-bold text-sm text-[#26352F]">{r.name}</p>
                <p className="text-[#58685F]">{r.role} • {r.department || 'Clinic'} • {r.shift}</p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full font-bold bg-[#EBF1EE] text-[#244C40]">{r.lifecycle_status || r.status}</span>
            </div>
          ))}
        </div>
      </div>
    </StaffModuleGuard>
  );
}

export function StaffAttendancePage() {
  const { activeTeam, activeHrms, refreshAll } = useStaffScope();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [corrOpen, setCorrOpen] = useState(false);
  const [corr, setCorr] = useState({
    attendanceDate: todayLocalStr(),
    requestedStatus: 'Present',
    requestedCheckIn: '09:00',
    requestedCheckOut: '17:00',
    reason: '',
  });

  if (!activeTeam || !activeHrms) {
    return <div className="p-6 text-sm text-[#58685F]">Loading your shift &amp; attendance schedule…</div>;
  }

  const staffProfile = activeHrms.staff;
  const today = todayLocalStr();
  const todayLog = (activeHrms.attendance || []).find((a) => a.attendance_date === today);

  const handleClock = async (action) => {
    setBusy(true);
    try {
      await apiFetch('/staff/me/attendance/clock', {
        method: 'POST',
        body: { doctorId: activeTeam.doctor_id, action },
      });
      await refreshAll();
      toast(action === 'clock_in' ? 'Clocked in!' : 'Clocked out!', 'success');
    } catch (err) {
      toast(err.message || 'Unable to clock', 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitCorrection = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/staff/me/attendance/correction', {
        method: 'POST',
        body: { doctorId: activeTeam.doctor_id, ...corr },
      });
      await refreshAll();
      toast('Correction request submitted.', 'success');
      setCorrOpen(false);
    } catch (err) {
      toast(err.message || 'Unable to submit correction', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-[#26352F] font-display">Attendance &amp; Working Shift</h1>
          <p className="text-xs text-[#58685F] mt-1">
            {staffProfile.shift} ({staffProfile.work_start_time || '09:00'}–{staffProfile.work_end_time || '17:00'}, Break {staffProfile.break_minutes ?? 30}m) • {(staffProfile.working_days || []).join(', ')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!todayLog?.check_in_time ? (
            <button onClick={() => handleClock('clock_in')} disabled={busy} className="btn-primary text-xs">
              <Clock className="w-4 h-4" /> Clock In Now
            </button>
          ) : !todayLog?.check_out_time ? (
            <button onClick={() => handleClock('clock_out')} disabled={busy} className="btn-accent text-xs">
              <Clock className="w-4 h-4" /> Clock Out (In: {todayLog.check_in_time})
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EDF6F2] text-[#246649] text-xs font-bold">
              <CheckCircle2 className="w-4 h-4" /> Today: {todayLog.check_in_time}–{todayLog.check_out_time} ({todayLog.hours_worked}h)
            </span>
          )}
          <button onClick={() => setCorrOpen(true)} className="btn-outline text-xs">Request Correction</button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
        <div className="px-5 py-3 font-bold text-sm text-[#26352F] bg-[#FCFBF8]">Recent Attendance History</div>
        {(activeHrms.attendance || []).length === 0 ? (
          <p className="p-6 text-sm text-[#58685F]">No attendance entries yet.</p>
        ) : activeHrms.attendance.map((row) => (
          <div key={row.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-[#26352F]">{row.attendance_date}</span>
                <span className="px-2.5 py-0.5 rounded-full font-bold bg-[#EBF1EE] text-[#244C40]">{row.status}</span>
                {row.is_late && <span className="px-2 py-0.5 rounded-full bg-[#FBF5EA] text-[#8F601C] font-semibold">Late ({row.late_minutes}m)</span>}
                {row.is_early_departure && <span className="px-2 py-0.5 rounded-full bg-[#FBF2F1] text-[#824B45] font-semibold">Early Departure</span>}
              </div>
              <p className="text-[#58685F] mt-1">
                In: {row.check_in_time || '—'} · Out: {row.check_out_time || '—'} · Hours: {row.hours_worked || 0}h
              </p>
            </div>
            {row.correction_status && row.correction_status !== 'None' && (
              <span className="px-2.5 py-1 rounded-full font-bold bg-[#FBF5EA] text-[#8F601C]">
                Correction: {row.correction_status}
              </span>
            )}
          </div>
        ))}
      </div>

      <Modal isOpen={corrOpen} onClose={() => setCorrOpen(false)} title="Request Attendance Correction" size="sm">
        <form onSubmit={submitCorrection} className="space-y-3.5">
          <div>
            <label className="text-xs font-semibold text-[#26352F] mb-1 block">Date *</label>
            <input required type="date" value={corr.attendanceDate} onChange={(e) => setCorr((p) => ({ ...p, attendanceDate: e.target.value }))} className="crm-input" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#26352F] mb-1 block">Check-In</label>
              <input type="time" value={corr.requestedCheckIn} onChange={(e) => setCorr((p) => ({ ...p, requestedCheckIn: e.target.value }))} className="crm-input" />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#26352F] mb-1 block">Check-Out</label>
              <input type="time" value={corr.requestedCheckOut} onChange={(e) => setCorr((p) => ({ ...p, requestedCheckOut: e.target.value }))} className="crm-input" />
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-[#26352F] mb-1 block">Reason *</label>
            <textarea required rows={2} value={corr.reason} onChange={(e) => setCorr((p) => ({ ...p, reason: e.target.value }))} placeholder="Explain correction reason..." className="w-full border border-[#E5E9E3] rounded-xl px-3.5 py-2 text-sm" />
          </div>
          <button disabled={busy} className="btn-primary w-full">Submit for Approval</button>
        </form>
      </Modal>
    </div>
  );
}

export function StaffLeavesPage() {
  const { activeTeam, activeHrms, refreshAll } = useStaffScope();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ leaveType: 'Casual Leave', fromDate: todayLocalStr(), toDate: todayLocalStr(), reason: '' });
  const [busy, setBusy] = useState(false);

  if (!activeTeam || !activeHrms) return <div className="p-6 text-sm text-[#58685F]">Loading leaves…</div>;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/staff/me/leaves', {
        method: 'POST',
        body: { doctorId: activeTeam.doctor_id, ...form },
      });
      await refreshAll();
      toast('Leave request submitted.', 'success');
      setOpen(false);
    } catch (err) {
      toast(err.message || 'Unable to submit leave', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#26352F] font-display">My Leave Requests &amp; Balance</h1>
          <p className="text-xs text-[#58685F] mt-1">
            {activeHrms.remainingLeaveDays} of {activeHrms.staff?.annual_leave_quota || 18} annual leave days remaining
          </p>
        </div>
        <button onClick={() => setOpen(true)} className="btn-primary text-xs">
          <CalendarDays className="w-4 h-4" /> Apply for Leave
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
        {(activeHrms.leaves || []).length === 0 ? (
          <p className="p-8 text-center text-sm text-[#58685F]">No leave requests submitted yet.</p>
        ) : activeHrms.leaves.map((lv) => (
          <div key={lv.id} className="p-4 flex items-center justify-between gap-3 text-xs">
            <div>
              <p className="font-bold text-sm text-[#26352F]">{lv.leave_type} ({lv.days_count || 1} day{Number(lv.days_count || 1) === 1 ? '' : 's'})</p>
              <p className="text-[#58685F] mt-0.5">{lv.from_date} → {lv.to_date}</p>
              {lv.reason && <p className="text-[#26352F] mt-1 italic">&ldquo;{lv.reason}&rdquo;</p>}
            </div>
            <span className={`px-2.5 py-1 rounded-full font-bold ${lv.status === 'Approved' ? 'bg-[#EDF6F2] text-[#246649]' : lv.status === 'Rejected' ? 'bg-[#FBF0F0] text-[#9E3A38]' : 'bg-[#FBF5EA] text-[#8F601C]'}`}>
              {lv.status}
            </span>
          </div>
        ))}
      </div>

      <Modal isOpen={open} onClose={() => setOpen(false)} title="Apply for Leave" size="sm">
        <form onSubmit={submit} className="space-y-3.5">
          <div>
            <label className="text-xs font-semibold text-[#26352F] mb-1 block">Leave Type</label>
            <select value={form.leaveType} onChange={(e) => setForm((p) => ({ ...p, leaveType: e.target.value }))} className="crm-input">
              {['Casual Leave', 'Sick Leave', 'Earned Leave', 'Personal Leave', 'Unpaid Leave'].map((lt) => <option key={lt} value={lt}>{lt}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#26352F] mb-1 block">From *</label>
              <input required type="date" value={form.fromDate} onChange={(e) => setForm((p) => ({ ...p, fromDate: e.target.value }))} className="crm-input" />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#26352F] mb-1 block">To *</label>
              <input required type="date" value={form.toDate} onChange={(e) => setForm((p) => ({ ...p, toDate: e.target.value }))} className="crm-input" />
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-[#26352F] mb-1 block">Reason</label>
            <textarea rows={2} value={form.reason} onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))} className="w-full border border-[#E5E9E3] rounded-xl px-3.5 py-2 text-sm" />
          </div>
          <button disabled={busy} className="btn-primary w-full">{busy ? 'Submitting…' : 'Submit Leave Request'}</button>
        </form>
      </Modal>
    </div>
  );
}

export function StaffTasksPage() {
  const { activeHrms, refreshAll } = useStaffScope();
  const toast = useToast();

  if (!activeHrms) return <div className="p-6 text-sm text-[#58685F]">Loading tasks…</div>;

  const updateStatus = async (taskId, status) => {
    try {
      await apiFetch(`/staff/me/tasks/${taskId}`, { method: 'PUT', body: { status } });
      await refreshAll();
      toast(`Task marked ${status}.`, 'success');
    } catch (err) {
      toast(err.message || 'Unable to update task', 'error');
    }
  };

  const today = todayLocalStr();
  const tasks = activeHrms.tasks || [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-[#26352F] font-display">Assigned Clinic Tasks</h1>
        <p className="text-xs text-[#58685F]">Operational tasks assigned by your clinic doctor or manager.</p>
      </div>
      <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
        {tasks.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#58685F]">No operational tasks assigned right now.</p>
        ) : tasks.map((t) => {
          const isOverdue = t.due_date && t.due_date < today && t.status !== 'Completed' && t.status !== 'Cancelled';
          return (
            <div key={t.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-[#26352F]">{t.title}</span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#F6F4EC] text-[#244C40]">{t.priority}</span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#EBF1EE] text-[#244C40]">{t.status}</span>
                  {isOverdue && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FBF0F0] text-[#9E3A38] flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> Overdue
                    </span>
                  )}
                </div>
                {t.description && <p className="text-xs text-[#58685F] mt-1">{t.description}</p>}
                {t.due_date && <p className="text-[11px] text-[#58685F] mt-1">Due: {t.due_date} • {t.category}</p>}
              </div>
              <div className="flex gap-2">
                {t.status === 'Pending' && (
                  <button onClick={() => updateStatus(t.id, 'In Progress')} className="btn-outline text-xs h-9 px-3">Start</button>
                )}
                {t.status !== 'Completed' && t.status !== 'Cancelled' && (
                  <button onClick={() => updateStatus(t.id, 'Completed')} className="btn-primary text-xs h-9 px-3">Complete</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
