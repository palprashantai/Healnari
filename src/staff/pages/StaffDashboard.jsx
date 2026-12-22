import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Clock,
  Wallet,
  CalendarDays,
  Printer,
  CheckCircle2,
  LogOut,
  FileText,
  CalendarCheck,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { apiFetch } from '../../lib/apiClient.js';
import { formatCurrency } from '../../lib/currency.js';
import { todayLocalStr } from '../../lib/dateUtils.js';
import { openPayslipPrintWindow } from '../../lib/payslipPrint.js';

const PERMISSION_LABELS = {
  'appointments.view': 'View clinic appointments',
  'patients.basic.view': 'View basic patient details',
  'billing.view': 'View billing records',
  'payments.status.view': 'View payment status',
};

const LEAVE_TYPES = ['Casual Leave', 'Sick Leave', 'Earned Leave', 'Personal Leave', 'Unpaid Leave'];

function ApplyLeaveModal({ isOpen, onClose, doctorId, onSubmitted }) {
  const toast = useToast();
  const [form, setForm] = useState({
    leaveType: LEAVE_TYPES[0],
    fromDate: todayLocalStr(),
    toDate: todayLocalStr(),
    reason: '',
  });
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/staff/me/leaves', {
        method: 'POST',
        body: { doctorId, ...form },
      });
      toast('Leave request submitted to clinic doctor.', 'success');
      onSubmitted?.();
      onClose();
    } catch (err) {
      toast(err.message || 'Could not submit leave request', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Apply for Leave" size="sm">
      <form onSubmit={submit} className="space-y-3.5">
        <div>
          <label className="text-xs font-semibold text-[#26352F] mb-1 block">Leave Type</label>
          <select value={form.leaveType} onChange={(e) => setForm((p) => ({ ...p, leaveType: e.target.value }))} className="crm-input">
            {LEAVE_TYPES.map((lt) => <option key={lt} value={lt}>{lt}</option>)}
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
          <textarea rows={2} value={form.reason} onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))} placeholder="Brief note for your doctor..." className="w-full border border-[#E5E9E3] rounded-xl px-3.5 py-2 text-sm" />
        </div>
        <button disabled={busy} className="btn-primary w-full">{busy ? 'Submitting…' : 'Submit Leave Request'}</button>
      </form>
    </Modal>
  );
}

export default function StaffDashboard() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [active, setActive] = useState(null);
  const [leaveModalDoctorId, setLeaveModalDoctorId] = useState(null);
  const [clockingDoctorId, setClockingDoctorId] = useState(null);

  const {
    data: teams = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['staff-memberships'],
    queryFn: () => apiFetch('/staff/me/memberships'),
  });

  const hrmsQuery = useQuery({
    queryKey: ['staff-self-hrms'],
    queryFn: () => apiFetch('/staff/me/hrms'),
  });

  const activeTeam = teams.find((team) => team.doctor_id === active?.doctorId);
  const hrmsByDoctor = new Map((hrmsQuery.data || []).map((h) => [h.doctorId, h]));

  const appointmentsQuery = useQuery({
    queryKey: ['staff-team-appointments', active?.doctorId],
    queryFn: () => apiFetch(`/staff/me/teams/${active.doctorId}/appointments`),
    enabled: active?.view === 'appointments',
  });

  const billingQuery = useQuery({
    queryKey: ['staff-team-billing', active?.doctorId],
    queryFn: () => apiFetch(`/staff/me/teams/${active.doctorId}/billing`),
    enabled: active?.view === 'billing',
  });

  const handleClock = async (doctorId, action) => {
    setClockingDoctorId(doctorId);
    try {
      await apiFetch('/staff/me/attendance/clock', {
        method: 'POST',
        body: { doctorId, action },
      });
      await queryClient.invalidateQueries({ queryKey: ['staff-self-hrms'] });
      toast(action === 'clock_in' ? 'Clocked in for today!' : 'Clocked out for today.', 'success');
    } catch (err) {
      toast(err.message || 'Unable to record clock action', 'error');
    } finally {
      setClockingDoctorId(null);
    }
  };

  const today = todayLocalStr();

  return (
    <main className="min-h-screen bg-[#F6F4EC] px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="bg-white rounded-2xl border border-[#E5E9E3] p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between shadow-xs">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#789985]">
              HealNari Clinic Staff HRMS
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-[#26352F] font-display">
              Welcome, {user?.name || 'Team Member'}
            </h1>
            <p className="mt-1 text-sm text-[#58685F]">
              Access clinic workflows, track your attendance &amp; leaves, and view monthly salary slips.
            </p>
          </div>
          <button onClick={logout} className="btn-secondary self-start sm:self-auto">
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </header>

        {isLoading ? (
          <div className="rounded-2xl bg-white border border-[#E5E9E3] p-8 text-[#58685F] text-sm">
            Loading your clinic workspace…
          </div>
        ) : isError ? (
          <div className="rounded-2xl border border-[#ECCACA] bg-white p-6">
            <p className="font-bold text-[#9E3A38]">Could not load your clinic access.</p>
            <button onClick={() => refetch()} className="btn-primary mt-3 text-xs">Retry</button>
          </div>
        ) : teams.length === 0 ? (
          <div className="rounded-2xl border border-[#E5E9E3] bg-white p-8 text-center">
            <ShieldCheck className="w-10 h-10 text-[#789985] mx-auto" />
            <h2 className="mt-3 font-bold text-[#26352F]">No active clinic access</h2>
            <p className="mt-1 text-sm text-[#58685F]">Ask your clinic doctor to activate your staff membership.</p>
          </div>
        ) : (
          <div className="space-y-6">
            {teams.map((team) => {
              const hrms = hrmsByDoctor.get(team.doctor_id);
              const staffProfile = hrms?.staff;
              const todayLog = hrms?.attendance?.find((a) => a.attendance_date === today);
              const curr = staffProfile?.salary_currency || 'INR';
              const netComp = staffProfile
                ? Math.max(0, Number(staffProfile.base_salary || 0) + Number(staffProfile.allowances || 0) - Number(staffProfile.default_deductions || 0))
                : 0;

              return (
                <section key={team.id} className="rounded-2xl border border-[#E5E9E3] bg-white p-5 sm:p-6 shadow-xs space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-xl font-extrabold text-[#26352F] font-display">{team.doctorName}</h2>
                        <span className="rounded-full bg-[#EDF6F2] border border-[#C6E2D5] px-3 py-0.5 text-xs font-bold capitalize text-[#246649]">
                          {team.status}
                        </span>
                      </div>
                      <p className="text-sm text-[#58685F] mt-0.5">
                        {team.doctorSpecialty || 'Clinic'} · {team.designation}
                        {staffProfile?.employee_code ? ` · ${staffProfile.employee_code}` : ''}
                      </p>
                    </div>

                    {staffProfile && (
                      <div className="flex flex-wrap gap-2">
                        {!todayLog?.check_in_time ? (
                          <button
                            onClick={() => handleClock(team.doctor_id, 'clock_in')}
                            disabled={clockingDoctorId === team.doctor_id}
                            className="btn-primary text-xs h-10 px-4"
                          >
                            <Clock className="w-4 h-4" /> Clock In Today
                          </button>
                        ) : !todayLog?.check_out_time ? (
                          <button
                            onClick={() => handleClock(team.doctor_id, 'clock_out')}
                            disabled={clockingDoctorId === team.doctor_id}
                            className="btn-accent text-xs h-10 px-4"
                          >
                            <Clock className="w-4 h-4" /> Clock Out (In: {todayLog.check_in_time})
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-xl bg-[#EDF6F2] text-[#246649] border border-[#C6E2D5] text-xs font-bold">
                            <CheckCircle2 className="w-4 h-4" /> Logged {todayLog.check_in_time}–{todayLog.check_out_time} ({todayLog.hours_worked}h)
                          </span>
                        )}
                        <button onClick={() => setLeaveModalDoctorId(team.doctor_id)} className="btn-outline text-xs h-10 px-4">
                          <CalendarDays className="w-4 h-4" /> Apply Leave
                        </button>
                      </div>
                    )}
                  </div>

                  {/* HRMS Summary Cards */}
                  {staffProfile && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                      <div className="bg-[#FCFBF8] border border-[#E5E9E3] rounded-xl p-4 space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#58685F] flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#244C40]" /> Working Schedule
                        </p>
                        <p className="text-sm font-bold text-[#26352F]">{staffProfile.shift}</p>
                        <p className="text-xs text-[#58685F]">
                          {(staffProfile.working_days || ['Mon','Tue','Wed','Thu','Fri','Sat']).join(', ')} • {staffProfile.work_start_time || '09:00'}–{staffProfile.work_end_time || '17:00'}
                        </p>
                      </div>

                      <div className="bg-[#FCFBF8] border border-[#E5E9E3] rounded-xl p-4 space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#58685F] flex items-center gap-1.5">
                          <Wallet className="w-3.5 h-3.5 text-[#244C40]" /> Compensation ({staffProfile.salary_type || 'Monthly'})
                        </p>
                        <p className="text-base font-extrabold text-[#244C40]">
                          {Number(staffProfile.base_salary || 0) > 0 ? formatCurrency(netComp, curr) : 'Configured by Doctor'}
                        </p>
                        <p className="text-xs text-[#58685F]">
                          Base {formatCurrency(staffProfile.base_salary || 0, curr)} + Allow. {formatCurrency(staffProfile.allowances || 0, curr)}
                        </p>
                      </div>

                      <div className="bg-[#FCFBF8] border border-[#E5E9E3] rounded-xl p-4 space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#58685F] flex items-center gap-1.5">
                          <CalendarCheck className="w-3.5 h-3.5 text-[#244C40]" /> Leave Balance
                        </p>
                        <p className="text-base font-extrabold text-[#26352F]">
                          {hrms.remainingLeaveDays} / {staffProfile.annual_leave_quota || 18} Days Left
                        </p>
                        <p className="text-xs text-[#58685F]">{hrms.approvedLeaveDays} approved leave day(s) used</p>
                      </div>
                    </div>
                  )}

                  {/* Clinical Operational Access + Permissions */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-[#F0EFE9]">
                    <div className="space-y-3">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#58685F]">Clinic Permissions</p>
                      <ul className="space-y-1.5">
                        {(team.permissions || []).map((permission) => (
                          <li key={permission} className="flex items-center gap-2 text-sm text-[#26352F]">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#789985]" />
                            {PERMISSION_LABELS[permission] || permission}
                          </li>
                        ))}
                      </ul>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {(team.permissions || []).includes('appointments.view') && (
                          <button onClick={() => setActive({ doctorId: team.doctor_id, view: 'appointments' })} className="btn-primary text-xs h-9 px-3.5">
                            View Clinic Appointments
                          </button>
                        )}
                        {(team.permissions || []).includes('billing.view') && (
                          <button onClick={() => setActive({ doctorId: team.doctor_id, view: 'billing' })} className="btn-outline text-xs h-9 px-3.5">
                            View Clinic Billing
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Payslips & Leave History */}
                    {hrms && (
                      <div className="space-y-3">
                        <p className="text-xs font-bold uppercase tracking-wider text-[#58685F] flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-[#244C40]" /> Recent Salary Slips &amp; Leave Status
                        </p>
                        {hrms.payslips.length === 0 && hrms.leaves.length === 0 ? (
                          <p className="text-xs text-[#58685F] bg-[#F6F4EC] p-3 rounded-xl">No salary slips or leave applications issued yet.</p>
                        ) : (
                          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                            {hrms.payslips.map((slip) => (
                              <div key={slip.id} className="flex items-center justify-between gap-3 bg-[#F6F4EC] border border-[#E5E9E3] rounded-xl px-3.5 py-2.5 text-xs">
                                <div>
                                  <p className="font-bold text-[#26352F]">Payslip {slip.pay_period} • {formatCurrency(slip.net_salary, slip.salary_currency || 'INR')}</p>
                                  <p className="text-[#58685F]">Status: {slip.status}</p>
                                </div>
                                <button
                                  onClick={() => openPayslipPrintWindow({ payroll: slip, staff: staffProfile, clinicName: team.doctorName })}
                                  className="btn-secondary text-xs h-8 px-2.5"
                                >
                                  <Printer className="w-3.5 h-3.5" /> Slip
                                </button>
                              </div>
                            ))}
                            {hrms.leaves.slice(0, 4).map((lv) => (
                              <div key={lv.id} className="flex items-center justify-between gap-3 bg-white border border-[#E5E9E3] rounded-xl px-3.5 py-2 text-xs">
                                <div>
                                  <p className="font-bold text-[#26352F]">{lv.leave_type} ({lv.days_count || 1}d)</p>
                                  <p className="text-[#58685F]">{lv.from_date} → {lv.to_date}</p>
                                </div>
                                <span className={`px-2 py-0.5 rounded-full font-bold text-[11px] ${
                                  lv.status === 'Approved' ? 'bg-[#EDF6F2] text-[#246649]'
                                    : lv.status === 'Rejected' ? 'bg-[#FBF0F0] text-[#9E3A38]'
                                      : 'bg-[#FBF5EA] text-[#8F601C]'
                                }`}>{lv.status}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {/* Authorized Clinic Appointments / Billing Drawer */}
        {active && activeTeam && (
          <section className="rounded-2xl border border-[#E5E9E3] bg-white p-5 sm:p-6 shadow-xs">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#789985]">{activeTeam.doctorName}</p>
                <h2 className="mt-1 text-xl font-bold text-[#26352F]">
                  {active.view === 'appointments' ? 'Clinic Appointments' : 'Clinic Billing'}
                </h2>
              </div>
              <button onClick={() => setActive(null)} className="btn-secondary text-xs h-9 px-3">Close</button>
            </div>
            {active.view === 'appointments' && (
              appointmentsQuery.isLoading ? <p className="text-sm text-[#58685F]">Loading appointments…</p>
                : appointmentsQuery.isError ? <button onClick={() => appointmentsQuery.refetch()} className="text-sm font-bold text-[#9E3A38]">Could not load appointments. Retry</button>
                  : appointmentsQuery.data.length === 0 ? <p className="py-8 text-center text-sm text-[#58685F]">No appointments found.</p>
                    : (
                      <div className="divide-y divide-[#E5E9E3]">
                        {appointmentsQuery.data.map((item) => (
                          <article key={item.id} className="py-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-bold text-[#26352F]">{item.patientName}</p>
                              <span className="rounded-full bg-[#F6F4EC] px-2.5 py-1 text-xs font-bold text-[#244C40]">{item.status}</span>
                            </div>
                            <p className="mt-1 text-sm text-[#58685F]">{item.scheduled_date} · {item.scheduled_time} · {item.type}</p>
                            {item.patientPhone && <a className="mt-1 inline-block text-sm font-semibold text-[#244C40]" href={`tel:${item.patientPhone}`}>{item.patientPhone}</a>}
                          </article>
                        ))}
                      </div>
                    )
            )}
            {active.view === 'billing' && (
              billingQuery.isLoading ? <p className="text-sm text-[#58685F]">Loading billing…</p>
                : billingQuery.isError ? <button onClick={() => billingQuery.refetch()} className="text-sm font-bold text-[#9E3A38]">Could not load billing. Retry</button>
                  : billingQuery.data.length === 0 ? <p className="py-8 text-center text-sm text-[#58685F]">No billing records found.</p>
                    : (
                      <div className="divide-y divide-[#E5E9E3]">
                        {billingQuery.data.map((item) => (
                          <article key={item.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <p className="font-bold text-[#26352F]">{item.service || item.category || 'Clinic service'}</p>
                              <p className="text-xs text-[#58685F]">{new Date(item.created_at).toLocaleDateString()}</p>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-bold text-[#26352F]">{item.amount}</span>
                              <span className="rounded-full bg-[#F6F4EC] px-2.5 py-1 text-xs font-bold text-[#244C40]">{item.status}</span>
                            </div>
                          </article>
                        ))}
                      </div>
                    )
            )}
          </section>
        )}
      </div>

      <ApplyLeaveModal
        isOpen={!!leaveModalDoctorId}
        onClose={() => setLeaveModalDoctorId(null)}
        doctorId={leaveModalDoctorId}
        onSubmitted={() => queryClient.invalidateQueries({ queryKey: ['staff-self-hrms'] })}
      />
    </main>
  );
}
