import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Clock,
  RefreshCw,
  UserPlus,
  CheckCircle2,
  Phone,
  Stethoscope,
  Users,
  Ticket,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.js';
import { todayLocalStr } from '../../lib/dateUtils.js';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { useStaffScope } from '../context/StaffScopeContext.jsx';
import { StaffModuleGuard } from '../layouts/StaffLayout.jsx';

export default function StaffQueuePage() {
  const { activeTeam, can } = useStaffScope();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [date, setDate] = useState(() => todayLocalStr());
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [payTarget, setPayTarget] = useState(null);
  const [payForm, setPayForm] = useState({ method: 'Cash', txnRef: '' });
  const [walkInMode, setWalkInMode] = useState('new'); // 'new' | 'existing'
  const [walkInForm, setWalkInForm] = useState({
    patientId: '',
    patientName: '',
    patientPhone: '',
    patientEmail: '',
    reason: '',
    paymentMethod: '',
    txnRef: '',
  });
  const [busy, setBusy] = useState(false);

  const queueQuery = useQuery({
    queryKey: ['staff-doctor-queue', activeTeam?.doctor_id, date],
    queryFn: () => apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/queue?date=${date}`),
    enabled: Boolean(activeTeam?.doctor_id) && (can('doctor_queue', 'view') || can('appointments', 'view')),
    refetchInterval: 20000,
  });

  const patientsQuery = useQuery({
    queryKey: ['staff-patients-list', activeTeam?.doctor_id],
    queryFn: () => apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/patients`),
    enabled: Boolean(activeTeam?.doctor_id) && can('patients', 'view') && walkInOpen,
  });

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['staff-doctor-queue', activeTeam.doctor_id] }),
      queryClient.invalidateQueries({ queryKey: ['staff-appointments', activeTeam.doctor_id] }),
      queryClient.invalidateQueries({ queryKey: ['staff-team-overview', activeTeam.doctor_id] }),
    ]);
  };

  const handleCheckIn = async (item) => {
    if (item.paymentStatus === 'Pending' && item.fee > 0) {
      if (can('payments', 'edit') || can('billing', 'edit')) {
        setPayTarget(item);
        setPayForm({ method: 'Cash', txnRef: '' });
      } else {
        toast('Consultation payment must be completed before check-in.', 'error');
      }
      return;
    }
    try {
      const res = await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments/${item.id}/check-in`, {
        method: 'POST',
      });
      await invalidateAll();
      toast(`Patient checked in (${res?.queue_token || 'Token assigned'}).`, 'success');
    } catch (err) {
      toast(err.message || 'Unable to check in patient', 'error');
    }
  };

  const handleStatusChange = async (appointmentId, status, msg) => {
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments/${appointmentId}`, {
        method: 'PUT',
        body: { status },
      });
      await invalidateAll();
      toast(msg, 'success');
    } catch (err) {
      toast(err.message || 'Unable to update status', 'error');
    }
  };

  const submitWalkIn = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload =
        walkInMode === 'existing'
          ? {
              patientId: walkInForm.patientId,
              reason: walkInForm.reason || undefined,
              paymentMethod: walkInForm.paymentMethod || undefined,
              txnRef: walkInForm.txnRef || undefined,
            }
          : {
              patientName: walkInForm.patientName,
              patientPhone: walkInForm.patientPhone,
              patientEmail: walkInForm.patientEmail || undefined,
              reason: walkInForm.reason || undefined,
              paymentMethod: walkInForm.paymentMethod || undefined,
              txnRef: walkInForm.txnRef || undefined,
            };
      const res = await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/walk-in`, {
        method: 'POST',
        body: payload,
      });
      await invalidateAll();
      toast(`Walk-in added to queue with Token ${res?.token || ''}.`, 'success');
      setWalkInOpen(false);
      setWalkInForm({ patientId: '', patientName: '', patientPhone: '', patientEmail: '', reason: '', paymentMethod: '', txnRef: '' });
    } catch (err) {
      toast(err.message || 'Unable to add walk-in patient', 'error');
    } finally {
      setBusy(false);
    }
  };

  const q = queueQuery.data || {
    doctor: { name: activeTeam?.doctorName, status: 'Active', consultationFee: 0 },
    activeConsultation: null,
    nextPatient: null,
    waitingQueue: [],
    requests: [],
    upcoming: [],
    completed: [],
    metrics: {},
  };

  return (
    <StaffModuleGuard moduleKey="appointments" actionKey="view" moduleName="Doctor Queue">
      <div className="space-y-5 pb-12">
        {/* Header & Doctor Availability */}
        <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#EDF6F2] text-[#246649] border border-[#C6E2D5]">
                <Activity className="w-3.5 h-3.5" /> {q.doctor?.status || 'Active'}
              </span>
              {q.doctor?.specialty && <span className="text-xs font-semibold text-[#58685F]">{q.doctor.specialty}</span>}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#26352F] font-display mt-1">
              Doctor Live Queue — {q.doctor?.name}
            </h1>
            <p className="text-xs text-[#58685F]">
              Real-time OPD tokens, patient arrivals, waiting duration, and front-desk check-ins.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="crm-input h-9 text-xs w-36" />
            <button onClick={() => queueQuery.refetch()} className="btn-secondary text-xs h-9 px-3">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
            {(can('doctor_queue', 'create') || can('appointments', 'create')) && (
              <button onClick={() => setWalkInOpen(true)} className="btn-primary text-xs h-9 px-4">
                <UserPlus className="w-3.5 h-3.5" /> Add Walk-In &amp; Token
              </button>
            )}
          </div>
        </div>

        {/* Live Queue Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Scheduled', value: q.metrics.scheduled ?? 0, tone: 'text-[#26352F]' },
            { label: 'Checked In', value: q.metrics.checkedIn ?? 0, tone: 'text-[#244C40]' },
            { label: 'Waiting', value: q.metrics.waiting ?? 0, tone: 'text-[#8F601C]' },
            { label: 'In Consultation', value: q.metrics.inConsultation ?? 0, tone: 'text-[#246649]' },
            { label: 'Walk-Ins', value: q.metrics.walkIns ?? 0, tone: 'text-[#244C40]' },
            { label: 'Completed', value: q.metrics.completed ?? 0, tone: 'text-[#58685F]' },
          ].map((m) => (
            <div key={m.label} className="bg-white rounded-2xl border border-[#E5E9E3] p-3.5 shadow-xs">
              <p className="text-[11px] font-semibold text-[#58685F]">{m.label}</p>
              <p className={`text-2xl font-extrabold mt-1 tabular-nums ${m.tone}`}>{m.value}</p>
            </div>
          ))}
        </div>

        {/* Currently In Consultation & Next Patient */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#EDF6F2] border border-[#C6E2D5] rounded-2xl p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#246649] flex items-center gap-1.5">
                <Stethoscope className="w-3.5 h-3.5" /> Currently In Consultation
              </p>
              {q.activeConsultation ? (
                <>
                  <p className="text-base font-extrabold text-[#26352F] mt-1">
                    {q.activeConsultation.queue_token} • {q.activeConsultation.patientName}
                  </p>
                  <p className="text-xs text-[#246649]">Slot: {q.activeConsultation.scheduled_time} • {q.activeConsultation.type}</p>
                </>
              ) : (
                <p className="text-sm font-semibold text-[#58685F] mt-1">Doctor is ready for next patient</p>
              )}
            </div>
          </div>

          <div className="bg-[#FCFBF8] border border-[#E5E9E3] rounded-2xl p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#244C40] flex items-center gap-1.5">
                <Ticket className="w-3.5 h-3.5" /> Next Up in Waiting Queue
              </p>
              {q.nextPatient ? (
                <>
                  <p className="text-base font-extrabold text-[#26352F] mt-1">
                    {q.nextPatient.queue_token} • {q.nextPatient.patientName}
                  </p>
                  <p className="text-xs text-[#58685F]">
                    Waiting {q.nextPatient.waitingMinutes}m • Payment: {q.nextPatient.paymentStatus}
                  </p>
                </>
              ) : (
                <p className="text-sm font-semibold text-[#58685F] mt-1">No patients waiting right now</p>
              )}
            </div>
          </div>
        </div>

        {/* Waiting Queue Table */}
        <div className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5E9E3] bg-[#FCFBF8] flex items-center justify-between">
            <h2 className="font-bold text-sm text-[#26352F] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#244C40]" /> Live Waiting Queue ({q.waitingQueue.length})
            </h2>
            <span className="text-xs text-[#58685F]">Sorted by priority &amp; check-in order</span>
          </div>
          {q.waitingQueue.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#58685F]">No checked-in patients in the waiting queue for {date}.</p>
          ) : (
            <div className="divide-y divide-[#F0EFE9]">
              {q.waitingQueue.map((item) => (
                <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-start sm:items-center gap-3">
                    <div className="px-3 py-2 rounded-xl bg-[#244C40] text-white font-mono font-extrabold text-sm shrink-0">
                      {item.queue_token}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {item.patient_id ? (
                          <Link
                            to={`/staff-dashboard/patients/${item.patient_id}`}
                            className="font-bold text-sm text-[#26352F] hover:text-[#244C40] hover:underline"
                          >
                            {item.patientName}
                          </Link>
                        ) : (
                          <span className="font-bold text-sm text-[#26352F]">{item.patientName}</span>
                        )}
                        {item.isWalkIn && (
                          <span className="px-2 py-0.5 rounded-full font-bold bg-[#FBF5EA] text-[#8F601C] border border-[#EAD5B0]">Walk-In</span>
                        )}
                        <span className={`px-2 py-0.5 rounded-full font-bold border ${item.paymentStatus === 'Paid' || item.paymentStatus === 'Free' ? 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]' : 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]'}`}>
                          {item.paymentStatus}
                        </span>
                      </div>
                      <p className="text-[#58685F] mt-0.5 flex flex-wrap items-center gap-2">
                        <span>{item.scheduled_time} ({item.type})</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-[#244C40]">
                          <Clock className="w-3 h-3" /> Waiting {item.waitingMinutes}m
                        </span>
                        {item.patientPhone && (
                          <a href={`tel:${item.patientPhone}`} className="inline-flex items-center gap-1 text-[#244C40] font-semibold">
                            <Phone className="w-3 h-3" /> {item.patientPhone}
                          </a>
                        )}
                      </p>
                    </div>
                  </div>
                  {(can('doctor_queue', 'edit') || can('appointments', 'edit')) && (
                    <div className="flex flex-wrap gap-2">
                      <button onClick={() => handleStatusChange(item.id, 'No Show', 'Marked No Show.')} className="btn-secondary text-xs h-8 px-3">
                        No Show
                      </button>
                      <button onClick={() => handleStatusChange(item.id, 'Cancelled', 'Appointment cancelled.')} className="btn-danger text-xs h-8 px-3">
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Scheduled Arrivals & Pending Requests */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5E9E3] bg-[#FCFBF8] font-bold text-sm text-[#26352F]">
              Scheduled Arrivals ({q.upcoming.length})
            </div>
            {q.upcoming.length === 0 ? (
              <p className="p-6 text-xs text-center text-[#718078]">No pending arrivals for {date}.</p>
            ) : (
              <div className="divide-y divide-[#F0EFE9]">
                {q.upcoming.map((item) => (
                  <div key={item.id} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      {item.patient_id ? (
                        <Link
                          to={`/staff-dashboard/patients/${item.patient_id}`}
                          className="font-bold text-sm text-[#26352F] hover:text-[#244C40] hover:underline"
                        >
                          {item.patientName}
                        </Link>
                      ) : (
                        <p className="font-bold text-sm text-[#26352F]">{item.patientName}</p>
                      )}
                      <p className="text-[#58685F]">{item.scheduled_time} • {item.status} • Payment: {item.paymentStatus}</p>
                    </div>
                    {(can('doctor_queue', 'edit') || can('appointments', 'edit')) && (
                      <button onClick={() => handleCheckIn(item)} className="btn-primary text-xs h-8 px-3">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {item.paymentStatus === 'Pending' ? 'Collect & Check In' : 'Check In & Token'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5E9E3] bg-[#FCFBF8] font-bold text-sm text-[#26352F]">
              Pending Approval Requests ({q.requests.length})
            </div>
            {q.requests.length === 0 ? (
              <p className="p-6 text-xs text-center text-[#718078]">No unapproved booking requests for {date}.</p>
            ) : (
              <div className="divide-y divide-[#F0EFE9]">
                {q.requests.map((item) => (
                  <div key={item.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      {item.patient_id ? (
                        <Link
                          to={`/staff-dashboard/patients/${item.patient_id}`}
                          className="font-bold text-sm text-[#26352F] hover:text-[#244C40] hover:underline"
                        >
                          {item.patientName}
                        </Link>
                      ) : (
                        <p className="font-bold text-sm text-[#26352F]">{item.patientName}</p>
                      )}
                      <p className="text-[#58685F]">{item.scheduled_time} • {item.status}</p>
                    </div>
                    {can('appointments', 'edit') && (
                      <div className="flex gap-1.5">
                        <button onClick={() => handleStatusChange(item.id, 'Approved', 'Request approved. Complete payment to confirm.')} className="btn-primary text-xs h-8 px-3">
                          Approve
                        </button>
                        <button onClick={() => handleCheckIn(item)} className="btn-outline text-xs h-8 px-3">
                          {item.paymentStatus === 'Pending' ? 'Collect & Check In' : 'Check In'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Walk-In & Token Registration Modal */}
        <Modal isOpen={walkInOpen} onClose={() => setWalkInOpen(false)} title="Add Walk-In Patient & Generate Token" size="md">
          <form onSubmit={submitWalkIn} className="space-y-4 text-xs">
            <div className="flex gap-2">
              <button type="button" onClick={() => setWalkInMode('new')} className={`flex-1 py-2 rounded-xl font-bold border ${walkInMode === 'new' ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-white text-[#58685F] border-[#E5E9E3]'}`}>
                New Walk-In Patient
              </button>
              <button type="button" onClick={() => setWalkInMode('existing')} className={`flex-1 py-2 rounded-xl font-bold border ${walkInMode === 'existing' ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-white text-[#58685F] border-[#E5E9E3]'}`}>
                Existing Clinic Patient
              </button>
            </div>

            {walkInMode === 'existing' ? (
              <div>
                <label className="font-semibold text-[#58685F]">Select Registered Patient *</label>
                <select required value={walkInForm.patientId} onChange={(e) => setWalkInForm((p) => ({ ...p, patientId: e.target.value }))} className="crm-input mt-1">
                  <option value="">Choose patient…</option>
                  {(patientsQuery.data || []).map((pt) => (
                    <option key={pt.id} value={pt.id}>{pt.full_name} {pt.phone ? `(${pt.phone})` : ''}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-[#58685F]">Patient Full Name *</label>
                  <input required value={walkInForm.patientName} onChange={(e) => setWalkInForm((p) => ({ ...p, patientName: e.target.value }))} className="crm-input mt-1" />
                </div>
                <div>
                  <label className="font-semibold text-[#58685F]">Phone Number *</label>
                  <input required value={walkInForm.patientPhone} onChange={(e) => setWalkInForm((p) => ({ ...p, patientPhone: e.target.value }))} className="crm-input mt-1" />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-semibold text-[#58685F]">Email (Optional)</label>
                  <input type="email" value={walkInForm.patientEmail} onChange={(e) => setWalkInForm((p) => ({ ...p, patientEmail: e.target.value }))} placeholder="patient@example.com" className="crm-input mt-1" />
                </div>
              </div>
            )}

            <div>
              <label className="font-semibold text-[#58685F]">Visit Reason / Front-Desk Note</label>
              <input value={walkInForm.reason} onChange={(e) => setWalkInForm((p) => ({ ...p, reason: e.target.value }))} placeholder="Walk-in consultation" className="crm-input mt-1" />
            </div>

            {(can('payments', 'edit') || can('billing', 'edit')) && (
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[#FCFBF8] border border-[#E5E9E3]">
                <div>
                  <label className="font-semibold text-[#58685F]">Collect Fee Now (Optional)</label>
                  <select value={walkInForm.paymentMethod} onChange={(e) => setWalkInForm((p) => ({ ...p, paymentMethod: e.target.value }))} className="crm-input mt-1">
                    <option value="">Leave Pending</option>
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Card">Card</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-[#58685F]">Receipt / UTR Ref</label>
                  <input value={walkInForm.txnRef} onChange={(e) => setWalkInForm((p) => ({ ...p, txnRef: e.target.value }))} placeholder="Optional" className="crm-input mt-1" />
                </div>
              </div>
            )}

            <button disabled={busy} className="btn-primary w-full h-10">
              {busy ? 'Saving…' : walkInForm.paymentMethod ? 'Collect & Assign Queue Token' : 'Save (Awaiting Payment)'}
            </button>
          </form>
        </Modal>

        <Modal isOpen={!!payTarget} onClose={() => setPayTarget(null)} title={`Collect Payment & Check In — ${payTarget?.patientName || ''}`} size="sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                const r = await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments/${payTarget.id}/check-in`, {
                  method: 'POST',
                  body: { paymentMethod: payForm.method, txnRef: payForm.txnRef || undefined },
                });
                await invalidateAll();
                toast(`Payment collected & checked in (${r?.queue_token || 'Token assigned'}).`, 'success');
                setPayTarget(null);
              } catch (err) {
                toast(err.message || 'Unable to check in patient', 'error');
              } finally {
                setBusy(false);
              }
            }}
            className="space-y-3 text-xs"
          >
            <p className="text-[#58685F]">Consultation Fee: <strong className="text-[#26352F]">₹{payTarget?.fee || 0}</strong>. Appointment confirms only after payment.</p>
            <div>
              <label className="font-semibold text-[#58685F]">Payment Method</label>
              <select value={payForm.method} onChange={(e) => setPayForm((p) => ({ ...p, method: e.target.value }))} className="crm-input mt-1">
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Card">Card</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-[#58685F]">Receipt / UTR Ref</label>
              <input value={payForm.txnRef} onChange={(e) => setPayForm((p) => ({ ...p, txnRef: e.target.value }))} placeholder="Optional reference" className="crm-input mt-1" />
            </div>
            <button disabled={busy} className="btn-primary w-full">{busy ? 'Confirming…' : 'Collect & Assign Token'}</button>
          </form>
        </Modal>
      </div>
    </StaffModuleGuard>
  );
}
