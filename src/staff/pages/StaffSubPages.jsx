import React, { useState } from 'react';
import { Link } from 'react-router-dom';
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
  FileText,
  Printer,
  Download,
  Stethoscope,
  Search,
  UserPlus,
  Pencil,
} from 'lucide-react';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { apiFetch } from '../../lib/apiClient.js';
import { todayLocalStr } from '../../lib/dateUtils.js';
import { openPayslipPrintWindow } from '../../lib/payslipPrint.js';
import { openReceiptPrintWindow } from '../../lib/receiptPrint.js';
import { useStaffScope } from '../context/StaffScopeContext.jsx';
import { StaffModuleGuard } from '../layouts/StaffLayout.jsx';

function offsetLocalDateStr(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function StaffAppointmentsPage() {
  const { activeTeam, can } = useStaffScope();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [filterStatus, setFilterStatus] = useState('All');
  const [datePreset, setDatePreset] = useState('today'); // 'today' | 'tomorrow' | 'week' | 'all' | 'custom'
  const [customDate, setCustomDate] = useState(todayLocalStr);
  const [searchQuery, setSearchQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [reschedTarget, setReschedTarget] = useState(null);
  const [reschedForm, setReschedForm] = useState({ scheduledDate: '', scheduledTime: '10:00', notes: '' });
  const [payConfirmTarget, setPayConfirmTarget] = useState(null); // { apt, nextStatus: 'Upcoming' | 'Waiting' }
  const [payConfirmForm, setPayConfirmForm] = useState({ method: 'Cash', txnRef: '' });
  const [form, setForm] = useState({
    patientMode: 'existing',
    isWalkIn: false,
    patientId: '',
    patientName: '',
    patientPhone: '',
    patientEmail: '',
    scheduledDate: todayLocalStr(),
    scheduledTime: '10:00',
    type: 'Clinic Visit',
    notes: '',
    paymentMethod: '',
    txnRef: '',
  });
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

  const invalidateAllDesk = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['staff-appointments', activeTeam.doctor_id] }),
      queryClient.invalidateQueries({ queryKey: ['staff-patients-list', activeTeam.doctor_id] }),
      queryClient.invalidateQueries({ queryKey: ['staff-queue', activeTeam.doctor_id] }),
      queryClient.invalidateQueries({ queryKey: ['staff-billing', activeTeam.doctor_id] }),
    ]);
  };

  const updateAppointment = async (appointmentId, payload, successMsg) => {
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments/${appointmentId}`, {
        method: 'PUT',
        body: payload,
      });
      await invalidateAllDesk();
      toast(successMsg || 'Appointment updated.', 'success');
    } catch (err) {
      toast(err.message || 'Action not permitted', 'error');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        isWalkIn: form.isWalkIn,
        scheduledDate: form.isWalkIn ? todayLocalStr() : form.scheduledDate,
        scheduledTime: form.isWalkIn ? '10:00' : form.scheduledTime,
        type: form.isWalkIn ? 'Clinic Visit' : form.type,
        notes: form.notes || undefined,
        paymentMethod: form.paymentMethod || undefined,
        txnRef: form.txnRef || undefined,
      };
      if (form.patientMode === 'existing') {
        payload.patientId = form.patientId;
      } else {
        payload.patientName = form.patientName;
        payload.patientPhone = form.patientPhone;
        if (form.patientEmail) payload.patientEmail = form.patientEmail;
      }

      const res = await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments`, {
        method: 'POST',
        body: payload,
      });
      await invalidateAllDesk();
      if (form.isWalkIn) {
        toast(
          res?.token
            ? `Walk-in added & checked in with token ${res.token}.`
            : 'Walk-in added as Approved. Collect payment to issue queue token.',
          'success',
        );
      } else {
        toast(
          form.paymentMethod
            ? 'Appointment booked & confirmed.'
            : 'Appointment saved as Approved (awaiting payment).',
          'success',
        );
      }
      setCreateOpen(false);
    } catch (err) {
      toast(err.message || 'Unable to create appointment', 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitReschedule = async (e) => {
    e.preventDefault();
    if (!reschedTarget) return;
    setBusy(true);
    try {
      await updateAppointment(
        reschedTarget.id,
        {
          scheduledDate: reschedForm.scheduledDate,
          scheduledTime: reschedForm.scheduledTime,
          notes: reschedForm.notes || undefined,
        },
        'Appointment rescheduled and patient notified.',
      );
      setReschedTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const todayStr = todayLocalStr();
  const tomorrowStr = offsetLocalDateStr(1);
  const weekEndStr = offsetLocalDateStr(7);

  const allAppts = apptsQuery.data || [];

  const matchesDateFilter = (apt) => {
    const d = apt.scheduled_date;
    if (datePreset === 'today') return d === todayStr;
    if (datePreset === 'tomorrow') return d === tomorrowStr;
    if (datePreset === 'week') return d >= todayStr && d <= weekEndStr;
    if (datePreset === 'custom') return !customDate || d === customDate;
    return true;
  };

  const todayCount = allAppts.filter((a) => a.scheduled_date === todayStr).length;
  const tomorrowCount = allAppts.filter((a) => a.scheduled_date === tomorrowStr).length;
  const weekCount = allAppts.filter((a) => a.scheduled_date >= todayStr && a.scheduled_date <= weekEndStr).length;

  const dateScopedAppts = allAppts.filter(matchesDateFilter);
  const pendingReqCount = dateScopedAppts.filter((a) => a.status === 'Requested' || a.status === 'HOLD').length;
  const needle = searchQuery.trim().toLowerCase();
  const list = dateScopedAppts.filter((a) => {
    if (filterStatus !== 'All' && a.status !== filterStatus) return false;
    if (!needle) return true;
    const hay = `${a.patientName || ''} ${a.patientPhone || ''} ${a.queue_token || ''} ${a.type || ''}`.toLowerCase();
    return hay.includes(needle);
  });

  return (
    <StaffModuleGuard moduleKey="appointments" actionKey="view" moduleName="Appointments">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[#26352F] font-display">Clinic Appointments &amp; Front Desk Queue</h1>
            <p className="text-xs text-[#58685F]">
              Approve requests, check in arrivals, reschedule slots, or cancel for {activeTeam?.doctorName}
            </p>
          </div>
          {can('appointments', 'create') && (
            <button
              onClick={() => {
                setForm({
                  patientMode: (patientsQuery.data || []).length === 0 ? 'new' : 'existing',
                  isWalkIn: false,
                  patientId: '',
                  patientName: '',
                  patientPhone: '',
                  patientEmail: '',
                  scheduledDate: todayLocalStr(),
                  scheduledTime: '10:00',
                  type: 'Clinic Visit',
                  notes: '',
                  paymentMethod: '',
                  txnRef: '',
                });
                setCreateOpen(true);
              }}
              className="btn-primary text-xs"
            >
              <Plus className="w-4 h-4" /> New / Walk-In Appointment
            </button>
          )}
        </div>

        {/* Date Presets, Date Picker & Search Bar */}
        <div className="bg-white rounded-2xl border border-[#E5E9E3] p-3 sm:p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { key: 'today', label: 'Today', count: todayCount },
                { key: 'tomorrow', label: 'Tomorrow', count: tomorrowCount },
                { key: 'week', label: 'Next 7 Days', count: weekCount },
                { key: 'all', label: 'All Dates', count: allAppts.length },
              ].map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => setDatePreset(preset.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                    datePreset === preset.key
                      ? 'bg-[#244C40] text-white border-[#244C40]'
                      : 'bg-[#FCFBF8] text-[#58685F] border-[#E5E9E3] hover:bg-[#F6F4EC]'
                  }`}
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  <span>{preset.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                      datePreset === preset.key ? 'bg-white/20 text-white' : 'bg-[#EBF1EE] text-[#244C40]'
                    }`}
                  >
                    {preset.count}
                  </span>
                </button>
              ))}

              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  aria-label="Filter appointments by custom date"
                  value={datePreset === 'custom' ? customDate : ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val) {
                      setCustomDate(val);
                      setDatePreset('custom');
                    } else {
                      setDatePreset('all');
                    }
                  }}
                  className={`crm-input h-8 text-xs w-auto py-1 ${
                    datePreset === 'custom' ? 'border-[#244C40] ring-1 ring-[#244C40]' : ''
                  }`}
                />
                {datePreset === 'custom' && (
                  <button
                    type="button"
                    onClick={() => setDatePreset('today')}
                    className="text-[11px] font-bold text-[#244C40] hover:underline px-1.5"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <div className="relative w-full lg:w-64 shrink-0">
              <Search className="w-3.5 h-3.5 text-[#58685F] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, phone, token…"
                className="crm-input h-8 pl-8 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#F0EFE9]">
            {['All', 'Requested', 'Approved', 'Upcoming', 'Waiting', 'Done', 'Cancelled'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setFilterStatus(s)}
                className={`px-3 py-1 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-colors ${
                  filterStatus === s ? 'bg-[#EBF1EE] text-[#244C40] border-[#244C40]' : 'bg-white text-[#58685F] border-[#E5E9E3]'
                }`}
              >
                <span>{s === 'Requested' ? 'Pending Requests' : s}</span>
                {s === 'Requested' && pendingReqCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-[#FBF5EA] text-[#8F601C]">
                    {pendingReqCount}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
          {apptsQuery.isLoading ? (
            <p className="p-6 text-sm text-[#58685F]">Loading appointments…</p>
          ) : list.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm text-[#58685F]">No matching appointments found for the selected filter.</p>
              {(datePreset !== 'all' || filterStatus !== 'All' || searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setDatePreset('all');
                    setFilterStatus('All');
                    setSearchQuery('');
                  }}
                  className="btn-outline text-xs h-8 px-3 mx-auto"
                >
                  Show All Dates &amp; Statuses
                </button>
              )}
            </div>
          ) : list.map((apt) => (
            <div key={apt.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  {apt.patient_id ? (
                    <Link
                      to={`/staff-dashboard/patients/${apt.patient_id}`}
                      className="font-bold text-sm text-[#26352F] hover:text-[#244C40] hover:underline"
                    >
                      {apt.patientName}
                    </Link>
                  ) : (
                    <span className="font-bold text-sm text-[#26352F]">{apt.patientName}</span>
                  )}
                  {apt.queue_token && (
                    <span className="text-[11px] font-mono font-extrabold px-2 py-0.5 rounded-lg bg-[#244C40] text-white">
                      {apt.queue_token}
                    </span>
                  )}
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F6F4EC] border border-[#E5E9E3] text-[#244C40]">{apt.status}</span>
                  {apt.fee > 0 && (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${apt.payment_id ? 'bg-[#EDF6F2] text-[#246649]' : 'bg-[#FBF5EA] text-[#8F601C]'}`}>
                      {apt.payment_id ? 'Paid' : `Fee: ₹${apt.fee}`}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#58685F] mt-1">{apt.scheduled_date} • {apt.scheduled_time} • {apt.type}</p>
                {apt.patientPhone && (
                  <a href={`tel:${apt.patientPhone}`} className="inline-flex items-center gap-1 text-xs font-semibold text-[#244C40] mt-1">
                    <Phone className="w-3 h-3" /> {apt.patientPhone}
                  </a>
                )}
              </div>

              {can('appointments', 'edit') && !['Done', 'Cancelled', 'No Show'].includes(apt.status) && (
                <div className="flex flex-wrap gap-1.5">
                  {(apt.status === 'Requested' || apt.status === 'HOLD') && (
                    <>
                      <button
                        onClick={() => updateAppointment(apt.id, { status: 'Approved' }, 'Request approved. Waiting for payment to confirm.')}
                        className="btn-primary text-xs h-8 px-3"
                      >
                        Approve Request
                      </button>
                      {apt.payment_id || !apt.fee ? (
                        <button
                          onClick={() => updateAppointment(apt.id, { status: 'Upcoming' }, 'Appointment confirmed.')}
                          className="btn-outline text-xs h-8 px-3"
                        >
                          Confirm Slot
                        </button>
                      ) : (can('payments', 'edit') || can('billing', 'edit')) && (
                        <button
                          onClick={() => { setPayConfirmTarget({ apt, nextStatus: 'Upcoming' }); setPayConfirmForm({ method: 'Cash', txnRef: '' }); }}
                          className="btn-outline text-xs h-8 px-3"
                        >
                          Collect Fee &amp; Confirm
                        </button>
                      )}
                    </>
                  )}
                  {apt.status === 'Approved' && !apt.payment_id && apt.fee > 0 && (can('payments', 'edit') || can('billing', 'edit')) && (
                    <button
                      onClick={() => { setPayConfirmTarget({ apt, nextStatus: 'Upcoming' }); setPayConfirmForm({ method: 'Cash', txnRef: '' }); }}
                      className="btn-primary text-xs h-8 px-3"
                    >
                      Collect Fee &amp; Confirm
                    </button>
                  )}
                  {(apt.status === 'Upcoming' || apt.status === 'Approved') && (
                    <button
                      onClick={async () => {
                        if (!apt.payment_id && apt.fee > 0) {
                          if (can('payments', 'edit') || can('billing', 'edit')) {
                            setPayConfirmTarget({ apt, nextStatus: 'Waiting' });
                            setPayConfirmForm({ method: 'Cash', txnRef: '' });
                          } else {
                            toast('Payment must be completed before check-in.', 'error');
                          }
                          return;
                        }
                        try {
                          const r = await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments/${apt.id}/check-in`, { method: 'POST' });
                          await queryClient.invalidateQueries({ queryKey: ['staff-appointments', activeTeam.doctor_id] });
                          toast(`Checked in (${r?.queue_token || 'Token assigned'}).`, 'success');
                        } catch (err) {
                          toast(err.message || 'Check-in failed', 'error');
                        }
                      }}
                      className="btn-outline text-xs h-8 px-3"
                    >
                      Check In &amp; Token
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setReschedTarget(apt);
                      setReschedForm({ scheduledDate: apt.scheduled_date, scheduledTime: apt.scheduled_time, notes: '' });
                    }}
                    className="btn-secondary text-xs h-8 px-2.5"
                  >
                    Reschedule
                  </button>
                  {(apt.status === 'Upcoming' || apt.status === 'Waiting') && (
                    <button
                      onClick={() => updateAppointment(apt.id, { status: 'No Show' }, 'Marked No Show.')}
                      className="btn-secondary text-xs h-8 px-2.5"
                    >
                      No Show
                    </button>
                  )}
                  <button
                    onClick={() => updateAppointment(apt.id, { status: 'Cancelled', reason: 'Cancelled by clinic staff' }, 'Appointment cancelled.')}
                    className="btn-danger text-xs h-8 px-2.5"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create Clinic or Walk-In Appointment" size="sm">
          <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F6F4EC] border border-[#E5E9E3]">
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, isWalkIn: false }))}
                className={`py-1.5 rounded-lg font-bold transition-colors ${!form.isWalkIn ? 'bg-[#244C40] text-white' : 'text-[#58685F]'}`}
              >
                Scheduled Slot
              </button>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, isWalkIn: true, type: 'Clinic Visit' }))}
                className={`py-1.5 rounded-lg font-bold transition-colors ${form.isWalkIn ? 'bg-[#244C40] text-white' : 'text-[#58685F]'}`}
              >
                Walk-In Now (Token)
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#FCFBF8] border border-[#E5E9E3]">
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, patientMode: 'existing' }))}
                className={`py-1.5 rounded-lg font-bold transition-colors ${form.patientMode === 'existing' ? 'bg-[#EBF1EE] text-[#244C40]' : 'text-[#58685F]'}`}
              >
                Existing Patient
              </button>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, patientMode: 'new' }))}
                className={`py-1.5 rounded-lg font-bold transition-colors ${form.patientMode === 'new' ? 'bg-[#EBF1EE] text-[#244C40]' : 'text-[#58685F]'}`}
              >
                New / Offline Patient
              </button>
            </div>

            {form.patientMode === 'existing' ? (
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Clinic Patient *</label>
                <select required value={form.patientId} onChange={(e) => setForm((p) => ({ ...p, patientId: e.target.value }))} className="crm-input">
                  <option value="">Select patient…</option>
                  {(patientsQuery.data || []).map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.full_name}{pt.phone ? ` (${pt.phone})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div>
                  <label className="font-semibold text-[#26352F] mb-1 block">Patient Full Name *</label>
                  <input required value={form.patientName} onChange={(e) => setForm((p) => ({ ...p, patientName: e.target.value }))} placeholder="e.g. Ananya Sharma" className="crm-input" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-[#26352F] mb-1 block">Phone Number *</label>
                    <input required value={form.patientPhone} onChange={(e) => setForm((p) => ({ ...p, patientPhone: e.target.value }))} placeholder="10-digit mobile" className="crm-input" />
                  </div>
                  <div>
                    <label className="font-semibold text-[#26352F] mb-1 block">Email (Optional)</label>
                    <input type="email" value={form.patientEmail} onChange={(e) => setForm((p) => ({ ...p, patientEmail: e.target.value }))} placeholder="Optional" className="crm-input" />
                  </div>
                </div>
              </div>
            )}

            {!form.isWalkIn && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  <select value={form.type} onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))} className="crm-input">
                    <option value="Clinic Visit">In-Clinic Consultation</option>
                    <option value="Video Consultation">Video Consultation</option>
                    <option value="Follow-Up Visit">Follow-Up Visit</option>
                  </select>
                </div>
              </>
            )}

            <div>
              <label className="text-xs font-semibold text-[#26352F] mb-1 block">Visit Reason / Note</label>
              <input value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} placeholder={form.isWalkIn ? 'Walk-in complaint or note' : 'Optional note'} className="crm-input" />
            </div>

            {(can('payments', 'edit') || can('billing', 'edit')) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 rounded-xl bg-[#FCFBF8] border border-[#E5E9E3] text-xs">
                <div>
                  <label className="font-semibold text-[#58685F]">Payment Mode</label>
                  <select value={form.paymentMethod} onChange={(e) => setForm((p) => ({ ...p, paymentMethod: e.target.value }))} className="crm-input mt-1">
                    <option value="">Awaiting Payment (Approved)</option>
                    <option value="Cash">Cash (Confirm Now)</option>
                    <option value="UPI">UPI (Confirm Now)</option>
                    <option value="Card">Card (Confirm Now)</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-[#58685F]">Ref / UTR</label>
                  <input value={form.txnRef} onChange={(e) => setForm((p) => ({ ...p, txnRef: e.target.value }))} placeholder="Optional" className="crm-input mt-1" />
                </div>
              </div>
            )}
            <p className="text-[11px] text-[#58685F]">
              {form.isWalkIn
                ? 'Walk-in patients join the live Waiting queue with a token as soon as consultation fee is paid.'
                : 'Appointment confirms (Upcoming) only after online payment or offline Cash/UPI/Card collection.'}
            </p>
            <button disabled={busy} className="btn-primary w-full">
              {busy ? 'Saving…' : form.isWalkIn ? 'Add Walk-In Appointment' : 'Save Appointment'}
            </button>
          </form>
        </Modal>

        <Modal isOpen={!!payConfirmTarget} onClose={() => setPayConfirmTarget(null)} title={`Collect Consultation Fee — ${payConfirmTarget?.apt?.patientName || ''}`} size="sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                if (payConfirmTarget.nextStatus === 'Waiting') {
                  const r = await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments/${payConfirmTarget.apt.id}/check-in`, {
                    method: 'POST',
                    body: { paymentMethod: payConfirmForm.method, txnRef: payConfirmForm.txnRef || undefined },
                  });
                  await queryClient.invalidateQueries({ queryKey: ['staff-appointments', activeTeam.doctor_id] });
                  toast(`Fee collected & checked in (${r?.queue_token || 'Token assigned'}).`, 'success');
                } else {
                  await updateAppointment(
                    payConfirmTarget.apt.id,
                    { status: 'Upcoming', paymentMethod: payConfirmForm.method, txnRef: payConfirmForm.txnRef || undefined },
                    'Payment collected and appointment confirmed.',
                  );
                }
                setPayConfirmTarget(null);
              } catch (err) {
                toast(err.message || 'Unable to confirm appointment', 'error');
              } finally {
                setBusy(false);
              }
            }}
            className="space-y-3 text-xs"
          >
            <p className="text-[#58685F]">Fee: <strong className="text-[#26352F]">₹{payConfirmTarget?.apt?.fee || 0}</strong>. Confirming requires paid status.</p>
            <div>
              <label className="font-semibold text-[#58685F]">Payment Mode *</label>
              <select value={payConfirmForm.method} onChange={(e) => setPayConfirmForm((p) => ({ ...p, method: e.target.value }))} className="crm-input mt-1">
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Card">Card</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-[#58685F]">UTR / Receipt Ref</label>
              <input value={payConfirmForm.txnRef} onChange={(e) => setPayConfirmForm((p) => ({ ...p, txnRef: e.target.value }))} placeholder="Optional reference" className="crm-input mt-1" />
            </div>
            <button disabled={busy} className="btn-primary w-full">{busy ? 'Confirming…' : 'Collect & Confirm'}</button>
          </form>
        </Modal>

        <Modal isOpen={!!reschedTarget} onClose={() => setReschedTarget(null)} title={`Reschedule — ${reschedTarget?.patientName || ''}`} size="sm">
          <form onSubmit={submitReschedule} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-[#58685F]">New Date</label>
                <input required type="date" value={reschedForm.scheduledDate} onChange={(e) => setReschedForm((p) => ({ ...p, scheduledDate: e.target.value }))} className="crm-input mt-1" />
              </div>
              <div>
                <label className="font-semibold text-[#58685F]">New Time</label>
                <input required type="time" value={reschedForm.scheduledTime} onChange={(e) => setReschedForm((p) => ({ ...p, scheduledTime: e.target.value }))} className="crm-input mt-1" />
              </div>
            </div>
            <div>
              <label className="font-semibold text-[#58685F]">Reschedule Note</label>
              <input value={reschedForm.notes} onChange={(e) => setReschedForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Optional patient note" className="crm-input mt-1" />
            </div>
            <button disabled={busy} className="btn-primary w-full">{busy ? 'Saving…' : 'Confirm Reschedule'}</button>
          </form>
        </Modal>
      </div>
    </StaffModuleGuard>
  );
}

export function StaffPatientsPage() {
  const { activeTeam, can } = useStaffScope();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [regOpen, setRegOpen] = useState(false);
  const [regForm, setRegForm] = useState({ fullName: '', phone: '', email: '', gender: 'Female' });
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({ fullName: '', phone: '' });
  const [busy, setBusy] = useState(false);

  const patientsQuery = useQuery({
    queryKey: ['staff-patients-list', activeTeam?.doctor_id, search],
    queryFn: () =>
      apiFetch(
        `/staff/me/teams/${activeTeam.doctor_id}/patients${search.trim() ? `?q=${encodeURIComponent(search.trim())}` : ''}`,
      ),
    enabled: Boolean(activeTeam?.doctor_id) && can('patients', 'view'),
  });

  const handleRegister = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/patients`, {
        method: 'POST',
        body: {
          fullName: regForm.fullName,
          phone: regForm.phone,
          email: regForm.email || undefined,
          gender: regForm.gender,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ['staff-patients-list', activeTeam.doctor_id] });
      toast(
        res?.existing
          ? `Found existing patient profile (${res.patient?.full_name}) and linked to clinic.`
          : `Registered ${res?.patient?.full_name || 'patient'} cleanly.`,
        'success',
      );
      setRegOpen(false);
      setRegForm({ fullName: '', phone: '', email: '', gender: 'Female' });
    } catch (err) {
      toast(err.message || 'Unable to register patient', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleEditSave = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/patients/${editTarget.id}`, {
        method: 'PUT',
        body: { fullName: editForm.fullName, phone: editForm.phone },
      });
      await queryClient.invalidateQueries({ queryKey: ['staff-patients-list', activeTeam.doctor_id] });
      toast('Patient contact details updated.', 'success');
      setEditTarget(null);
    } catch (err) {
      toast(err.message || 'Unable to update contact', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <StaffModuleGuard moduleKey="patients" actionKey="view" moduleName="Patients">
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[#26352F] font-display">Front-Desk Patient Directory</h1>
            <p className="text-xs text-[#58685F]">
              Register new patients, search by name/phone/ID, and update contact info. Clinical notes remain restricted.
            </p>
          </div>
          {(can('patient_registration', 'create') || can('patients', 'create')) && (
            <button onClick={() => setRegOpen(true)} className="btn-primary text-xs shrink-0">
              <UserPlus className="w-4 h-4" /> Register Patient
            </button>
          )}
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-[#58685F] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by patient name, phone number, or ID..."
            className="crm-input pl-10 text-xs"
          />
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
          {patientsQuery.isLoading ? (
            <p className="p-6 text-sm text-[#58685F]">Loading patients…</p>
          ) : (patientsQuery.data || []).length === 0 ? (
            <p className="p-8 text-center text-sm text-[#58685F]">No matching clinic patients found.</p>
          ) : (patientsQuery.data || []).map((p) => (
            <div key={p.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-bold text-sm text-[#26352F]">{p.full_name}</p>
                <p className="text-[#58685F]">
                  {p.phone || 'No phone recorded'} {p.email ? `• ${p.email}` : ''} • Visits: {p.visitCount ?? 0}
                  {p.lastVisit ? ` (Last: ${p.lastVisit})` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  to={`/staff-dashboard/patients/${p.id}?tab=payments`}
                  className="btn-primary text-xs h-8 px-3"
                >
                  <Wallet className="w-3.5 h-3.5" /> Payments &amp; History
                </Link>
                <Link
                  to={`/staff-dashboard/patients/${p.id}?tab=appointments`}
                  className="btn-outline text-xs h-8 px-3"
                >
                  Visits ({p.visitCount ?? 0})
                </Link>
                {p.phone && <a href={`tel:${p.phone}`} className="btn-secondary text-xs h-8 px-3">Call</a>}
                {can('patients', 'edit') && (
                  <button
                    onClick={() => {
                      setEditTarget(p);
                      setEditForm({ fullName: p.full_name || '', phone: p.phone || '' });
                    }}
                    className="btn-outline text-xs h-8 px-3"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <Modal isOpen={regOpen} onClose={() => setRegOpen(false)} title="Register New Clinic Patient" size="sm">
          <form onSubmit={handleRegister} className="space-y-3 text-xs">
            <div>
              <label className="font-semibold text-[#58685F]">Full Name *</label>
              <input required value={regForm.fullName} onChange={(e) => setRegForm((p) => ({ ...p, fullName: e.target.value }))} className="crm-input mt-1" />
            </div>
            <div>
              <label className="font-semibold text-[#58685F]">Phone Number *</label>
              <input required value={regForm.phone} onChange={(e) => setRegForm((p) => ({ ...p, phone: e.target.value }))} className="crm-input mt-1" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-semibold text-[#58685F]">Email (Optional)</label>
                <input type="email" value={regForm.email} onChange={(e) => setRegForm((p) => ({ ...p, email: e.target.value }))} className="crm-input mt-1" />
              </div>
              <div>
                <label className="font-semibold text-[#58685F]">Gender</label>
                <select value={regForm.gender} onChange={(e) => setRegForm((p) => ({ ...p, gender: e.target.value }))} className="crm-input mt-1">
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>
            <p className="text-[11px] text-[#58685F]">Checks phone &amp; email first to prevent duplicate patient records.</p>
            <button disabled={busy} className="btn-primary w-full">{busy ? 'Registering…' : 'Register Patient'}</button>
          </form>
        </Modal>

        <Modal isOpen={!!editTarget} onClose={() => setEditTarget(null)} title={`Edit Contact — ${editTarget?.full_name || ''}`} size="sm">
          <form onSubmit={handleEditSave} className="space-y-3 text-xs">
            <div>
              <label className="font-semibold text-[#58685F]">Full Name</label>
              <input required value={editForm.fullName} onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))} className="crm-input mt-1" />
            </div>
            <div>
              <label className="font-semibold text-[#58685F]">Phone Number</label>
              <input required value={editForm.phone} onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))} className="crm-input mt-1" />
            </div>
            <button disabled={busy} className="btn-primary w-full">{busy ? 'Saving…' : 'Update Contact'}</button>
          </form>
        </Modal>
      </div>
    </StaffModuleGuard>
  );
}

export function StaffBillingPage() {
  const { activeTeam, can } = useStaffScope();
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState('All');
  const [collectTarget, setCollectTarget] = useState(null);
  const [collectForm, setCollectForm] = useState({ method: 'Cash', txnRef: '' });
  const [refundTarget, setRefundTarget] = useState(null);
  const [refundReason, setRefundReason] = useState('');
  const [busy, setBusy] = useState(false);

  const billingQuery = useQuery({
    queryKey: ['staff-billing', activeTeam?.doctor_id],
    queryFn: () => apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/billing`),
    enabled: Boolean(activeTeam?.doctor_id) && (can('billing', 'view') || can('payments', 'view') || can('receipts', 'view')),
  });

  const rows = billingQuery.data || [];
  const filtered = rows.filter((r) => statusFilter === 'All' || r.status === statusFilter);
  const paidSum = rows.filter((r) => r.status === 'Paid').reduce((s, r) => s + Number(r.amount || 0), 0);
  const pendingSum = rows.filter((r) => r.status === 'Pending').reduce((s, r) => s + Number(r.amount || 0), 0);

  const handleCollect = async (e) => {
    e.preventDefault();
    if (!collectTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/billing/${collectTarget.id}/collect`, {
        method: 'PUT',
        body: { method: collectForm.method, txnRef: collectForm.txnRef || undefined },
      });
      toast('Payment recorded as Paid.', 'success');
      setCollectTarget(null);
      billingQuery.refetch();
    } catch (err) {
      toast(err.message || 'Unable to record collection', 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    const header = ['Date', 'Patient', 'Service', 'Method', 'Amount', 'Status', 'Reference'];
    const lines = filtered.map((r) => [
      new Date(r.created_at).toISOString().slice(0, 10),
      r.patientName || 'Patient',
      r.service || r.category || 'Consultation',
      r.method || '',
      r.amount,
      r.status,
      r.txn_ref || '',
    ]);
    const csv = [header, ...lines].map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clinic-billing-${todayLocalStr()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <StaffModuleGuard moduleKey="billing" actionKey="view" moduleName="Billing & Payments">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[#26352F] font-display">Billing &amp; Collections</h1>
            <p className="text-xs text-[#58685F]">Authorized clinic billing overview for {activeTeam?.doctorName}</p>
          </div>
          {(can('payments', 'export') || can('billing', 'export') || can('reports', 'export')) && (
            <button onClick={exportCsv} className="btn-secondary text-xs h-9 px-3.5">
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4">
            <p className="text-xs font-semibold text-[#58685F]">Collected (Paid)</p>
            <p className="text-xl font-extrabold text-[#246649] mt-1">₹{paidSum.toLocaleString('en-IN')}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4">
            <p className="text-xs font-semibold text-[#58685F]">Pending Collection</p>
            <p className="text-xl font-extrabold text-[#8F601C] mt-1">₹{pendingSum.toLocaleString('en-IN')}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4">
            <p className="text-xs font-semibold text-[#58685F]">Total Records</p>
            <p className="text-xl font-extrabold text-[#244C40] mt-1">{rows.length}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['All', 'Pending', 'Paid', 'Refund Pending', 'Refunded'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${statusFilter === st ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-white text-[#58685F] border-[#E5E9E3]'}`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
          {billingQuery.isLoading ? (
            <p className="p-6 text-sm text-[#58685F]">Loading billing records…</p>
          ) : filtered.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#58685F]">No matching billing transactions.</p>
          ) : filtered.map((item) => (
            <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-bold text-sm text-[#26352F]">
                  {item.patient_id ? (
                    <Link
                      to={`/staff-dashboard/patients/${item.patient_id}?tab=payments`}
                      className="hover:text-[#244C40] hover:underline"
                    >
                      {item.patientName}
                    </Link>
                  ) : (
                    item.patientName
                  )}{' '}
                  — {item.service || item.category || 'Clinic Consultation'}
                </p>
                <p className="text-[#58685F]">{new Date(item.created_at).toLocaleDateString('en-IN')} • {item.method || 'Online'} {item.txn_ref ? `(${item.txn_ref})` : ''}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-sm text-[#26352F]">₹{Number(item.amount || 0).toLocaleString('en-IN')}</span>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EBF1EE] text-[#244C40]">{item.status}</span>
                {item.status === 'Pending' && (can('payments', 'edit') || can('billing', 'edit')) && (
                  <button
                    onClick={() => { setCollectTarget(item); setCollectForm({ method: 'Cash', txnRef: '' }); }}
                    className="btn-primary text-xs h-8 px-3"
                  >
                    Mark Collected
                  </button>
                )}
                {item.status === 'Paid' && (can('receipts', 'view') || can('receipts', 'download') || can('billing', 'view')) && (
                  <button
                    onClick={() =>
                      openReceiptPrintWindow({
                        payment: item,
                        clinicName: activeTeam?.doctorName,
                        collectedBy: activeTeam?.role_name || activeTeam?.designation || 'Front Desk',
                      })
                    }
                    className="btn-secondary text-xs h-8 px-2.5"
                  >
                    <Printer className="w-3.5 h-3.5" /> Receipt
                  </button>
                )}
                {item.status === 'Paid' && (can('refunds', 'create') || can('billing', 'edit')) && (
                  <button
                    onClick={() => { setRefundTarget(item); setRefundReason(''); }}
                    className="btn-outline text-xs h-8 px-2.5"
                  >
                    Refund Req
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <Modal isOpen={!!refundTarget} onClose={() => setRefundTarget(null)} title={`Submit Refund Request — ${refundTarget?.patientName || ''}`} size="sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/billing/${refundTarget.id}/refund-request`, {
                  method: 'POST',
                  body: { reason: refundReason },
                });
                toast('Refund request submitted for doctor/admin approval.', 'success');
                setRefundTarget(null);
                billingQuery.refetch();
              } catch (err) {
                toast(err.message || 'Unable to submit refund request', 'error');
              } finally {
                setBusy(false);
              }
            }}
            className="space-y-3 text-xs"
          >
            <p className="text-[#58685F]">Amount: <strong>₹{refundTarget?.amount || 0}</strong>. Refund approval stays with Doctor/Admin.</p>
            <div>
              <label className="font-semibold text-[#58685F]">Reason *</label>
              <textarea required rows={2} value={refundReason} onChange={(e) => setRefundReason(e.target.value)} className="crm-input mt-1" />
            </div>
            <button disabled={busy} className="btn-primary w-full">{busy ? 'Submitting…' : 'Submit Refund Request'}</button>
          </form>
        </Modal>

        <Modal isOpen={!!collectTarget} onClose={() => setCollectTarget(null)} title={`Collect Payment — ${collectTarget?.patientName || ''}`} size="sm">
          <form onSubmit={handleCollect} className="space-y-3 text-xs">
            <p className="text-[#58685F]">Amount due: <strong className="text-[#26352F]">₹{collectTarget?.amount || 0}</strong></p>
            <div>
              <label className="font-semibold text-[#58685F]">Payment Mode</label>
              <select value={collectForm.method} onChange={(e) => setCollectForm((p) => ({ ...p, method: e.target.value }))} className="crm-input mt-1">
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Card">Card</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-[#58685F]">Receipt / UTR Reference</label>
              <input value={collectForm.txnRef} onChange={(e) => setCollectForm((p) => ({ ...p, txnRef: e.target.value }))} placeholder="Optional reference" className="crm-input mt-1" />
            </div>
            <button disabled={busy} className="btn-primary w-full">{busy ? 'Saving…' : 'Confirm Paid'}</button>
          </form>
        </Modal>
      </div>
    </StaffModuleGuard>
  );
}

export function StaffClinicalPage() {
  const { activeTeam, can } = useStaffScope();
  const toast = useToast();
  const [subTab, setSubTab] = useState('consultations');
  const [triageTarget, setTriageTarget] = useState(null);
  const [triage, setTriage] = useState({ bp: '', pulse: '', temp: '', weight: '', prepNotes: '' });
  const [busy, setBusy] = useState(false);

  const clinicalQuery = useQuery({
    queryKey: ['staff-clinical', activeTeam?.doctor_id],
    queryFn: () => apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/clinical`),
    enabled: Boolean(activeTeam?.doctor_id) && (can('vitals', 'view') || can('consultations', 'view') || can('prescriptions', 'view') || can('lifestyle_plans', 'view')),
  });

  const data = clinicalQuery.data || { consultations: [], prescriptions: [], lifestylePlans: [] };

  const submitTriage = async (e) => {
    e.preventDefault();
    if (!triageTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments/${triageTarget.id}/triage`, {
        method: 'POST',
        body: triage,
      });
      toast('Pre-consultation vitals saved & doctor notified.', 'success');
      setTriageTarget(null);
      setTriage({ bp: '', pulse: '', temp: '', weight: '', prepNotes: '' });
      clinicalQuery.refetch();
    } catch (err) {
      toast(err.message || 'Unable to save triage prep', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-[#26352F] font-display flex items-center gap-2">
          <Stethoscope className="w-5 h-5 text-[#244C40]" /> Clinical Prep &amp; Read-Only Care Records
        </h1>
        <p className="text-xs text-[#58685F]">Triage preparation for {activeTeam?.doctorName}. Issuing prescriptions or medical diagnoses stays restricted to the doctor.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(can('consultations', 'view') || can('appointments', 'view')) && (
          <button onClick={() => setSubTab('consultations')} className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${subTab === 'consultations' ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-white text-[#58685F] border-[#E5E9E3]'}`}>
            Visit Prep ({data.consultations.length})
          </button>
        )}
        {can('prescriptions', 'view') && (
          <button onClick={() => setSubTab('prescriptions')} className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${subTab === 'prescriptions' ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-white text-[#58685F] border-[#E5E9E3]'}`}>
            Issued Rx (Read-Only, {data.prescriptions.length})
          </button>
        )}
        {can('lifestyle_plans', 'view') && (
          <button onClick={() => setSubTab('plans')} className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${subTab === 'plans' ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-white text-[#58685F] border-[#E5E9E3]'}`}>
            Active Lifestyle Plans ({data.lifestylePlans.length})
          </button>
        )}
      </div>

      {subTab === 'consultations' && (
        <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
          {data.consultations.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#58685F]">No upcoming consultations queued.</p>
          ) : data.consultations.map((c) => (
            <div key={c.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-bold text-sm text-[#26352F]">{c.patientName} <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#EBF1EE] text-[#244C40] ml-1">{c.status}</span></p>
                <p className="text-[#58685F] mt-0.5">{c.scheduled_date} • {c.scheduled_time} • {c.type}</p>
                {c.notes && <pre className="mt-1.5 whitespace-pre-wrap text-[11px] bg-[#FCFBF8] border border-[#E5E9E3] rounded-lg p-2 font-sans text-[#26352F]">{c.notes}</pre>}
              </div>
              {(can('vitals', 'create') || can('consultations', 'create')) && (
                <button onClick={() => setTriageTarget(c)} className="btn-primary text-xs h-8 px-3 shrink-0">
                  Log Triage Vitals
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {subTab === 'prescriptions' && (
        <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
          {data.prescriptions.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#58685F]">No issued prescriptions found.</p>
          ) : data.prescriptions.map((r) => (
            <div key={r.id} className="p-4 flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-bold text-sm text-[#26352F]">{r.patientName} — {r.med_name}</p>
                <p className="text-[#58685F]">{r.dosage || '—'} • {r.schedule || '—'} • {r.duration || '—'}</p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full font-bold bg-[#EBF1EE] text-[#244C40]">{r.status}</span>
            </div>
          ))}
        </div>
      )}

      {subTab === 'plans' && (
        <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
          {data.lifestylePlans.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#58685F]">No active lifestyle plans found.</p>
          ) : data.lifestylePlans.map((p) => (
            <div key={p.id} className="p-4 flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-bold text-sm text-[#26352F]">{p.patientName} — {p.title}</p>
                <p className="text-[#58685F]">{p.diet_type || 'Wellness Plan'} {p.follow_up_date ? `• Follow-up: ${p.follow_up_date}` : ''}</p>
              </div>
              <span className="px-2.5 py-0.5 rounded-full font-bold bg-[#EDF6F2] text-[#246649]">{p.status}</span>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={!!triageTarget} onClose={() => setTriageTarget(null)} title={`Pre-Consultation Triage — ${triageTarget?.patientName || ''}`} size="sm">
        <form onSubmit={submitTriage} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-2.5">
            <input value={triage.bp} onChange={(e) => setTriage((p) => ({ ...p, bp: e.target.value }))} placeholder="BP (e.g. 120/80)" className="crm-input" />
            <input value={triage.pulse} onChange={(e) => setTriage((p) => ({ ...p, pulse: e.target.value }))} placeholder="Pulse (e.g. 76 bpm)" className="crm-input" />
            <input value={triage.temp} onChange={(e) => setTriage((p) => ({ ...p, temp: e.target.value }))} placeholder="Temp (e.g. 98.4 F)" className="crm-input" />
            <input value={triage.weight} onChange={(e) => setTriage((p) => ({ ...p, weight: e.target.value }))} placeholder="Weight (e.g. 60 kg)" className="crm-input" />
          </div>
          <textarea rows={3} value={triage.prepNotes} onChange={(e) => setTriage((p) => ({ ...p, prepNotes: e.target.value }))} placeholder="Symptom intake or preparation note..." className="crm-input" />
          <button disabled={busy} className="btn-primary w-full">{busy ? 'Saving…' : 'Save Triage Prep'}</button>
        </form>
      </Modal>
    </div>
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

  const [taskForm, setTaskForm] = useState({ staffId: '', title: '', dueDate: '' });
  const [taskBusy, setTaskBusy] = useState(false);

  const reviewLeave = async (leaveId, status) => {
    setBusyId(leaveId);
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/leaves/${leaveId}`, {
        method: 'PUT',
        body: { status },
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
        body: { decision },
      });
      toast(`Correction ${decision.toLowerCase()}.`, 'success');
      opsQuery.refetch();
    } catch (err) {
      toast(err.message || 'Unable to review correction', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const assignTask = async (e) => {
    e.preventDefault();
    if (!taskForm.staffId || !taskForm.title.trim()) return;
    setTaskBusy(true);
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/tasks`, {
        method: 'POST',
        body: {
          staffId: taskForm.staffId,
          title: taskForm.title,
          dueDate: taskForm.dueDate || undefined,
        },
      });
      setTaskForm({ staffId: '', title: '', dueDate: '' });
      toast('Clinic task assigned to team member.', 'success');
    } catch (err) {
      toast(err.message || 'Unable to assign task', 'error');
    } finally {
      setTaskBusy(false);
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

        {can('staff_management', 'edit') && data.roster.length > 0 && (
          <form onSubmit={assignTask} className="bg-white rounded-2xl border border-[#E5E9E3] p-4 space-y-3 text-xs">
            <h3 className="font-bold text-sm text-[#26352F]">Assign Task to Team Member</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <select required value={taskForm.staffId} onChange={(e) => setTaskForm((p) => ({ ...p, staffId: e.target.value }))} className="crm-input">
                <option value="">Select staff…</option>
                {data.roster.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.role})</option>)}
              </select>
              <input required value={taskForm.title} onChange={(e) => setTaskForm((p) => ({ ...p, title: e.target.value }))} placeholder="Task instruction..." className="crm-input" />
              <input type="date" value={taskForm.dueDate} onChange={(e) => setTaskForm((p) => ({ ...p, dueDate: e.target.value }))} className="crm-input" />
              <button disabled={taskBusy} className="btn-primary text-xs">{taskBusy ? 'Assigning…' : 'Assign Task'}</button>
            </div>
          </form>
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

export function StaffPayslipsPage() {
  const { activeTeam, activeHrms } = useStaffScope();

  if (!activeTeam || !activeHrms) {
    return <div className="p-6 text-sm text-[#58685F]">Loading your payslips…</div>;
  }

  const payslips = activeHrms.payslips || [];
  const staff = activeHrms.staff;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold text-[#26352F] font-display">My Payslips</h1>
        <p className="text-xs text-[#58685F]">Salary slips issued by {activeTeam.doctorName}</p>
      </div>

      <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
        {payslips.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#58685F] space-y-2">
            <FileText className="w-8 h-8 text-[#789985] mx-auto" />
            <p>No payslips have been generated for you yet.</p>
          </div>
        ) : payslips.map((slip) => (
          <div key={slip.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-sm text-[#26352F]">{slip.pay_period}</span>
                <span className="px-2 py-0.5 rounded-full font-bold bg-[#EBF1EE] text-[#244C40]">{slip.status}</span>
              </div>
              <p className="text-[#58685F] mt-1">
                Attendance: {slip.present_days}P / {slip.half_days}HD / {slip.leave_days}L / {slip.absent_days}A
                {slip.payment_method ? ` • ${slip.payment_method}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-base font-extrabold text-[#244C40]">
                {slip.salary_currency === 'USD' ? '$' : '₹'}{Number(slip.net_salary || 0).toLocaleString('en-IN')}
              </span>
              <button
                onClick={() => openPayslipPrintWindow({ payroll: slip, staff, clinicName: activeTeam.doctorName })}
                className="btn-secondary text-xs h-9 px-3"
              >
                <Printer className="w-3.5 h-3.5" /> Print Slip
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
