import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarPlus,
  CheckCircle2,
  CreditCard,
  Mail,
  Pencil,
  Phone,
  Printer,
  RotateCcw,
  ShieldCheck,
  Ticket,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.js';
import { todayLocalStr } from '../../lib/dateUtils.js';
import { openReceiptPrintWindow } from '../../lib/receiptPrint.js';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { StaffModuleGuard } from '../layouts/StaffLayout.jsx';
import { useStaffScope } from '../context/StaffScopeContext.jsx';

const PAY_STATUS_STYLES = {
  Paid: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
  Pending: 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  'Refund Pending': 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]',
  Refunded: 'bg-[#F0EFE9] text-[#58685F] border-[#D6DDD3]',
};

const APT_STATUS_STYLES = {
  Requested: 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  Approved: 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  Upcoming: 'bg-[#EBF1EE] text-[#244C40] border-[#C6D5CD]',
  Waiting: 'bg-[#244C40] text-white border-[#244C40]',
  'In Progress': 'bg-[#246649] text-white border-[#246649]',
  Done: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
  Cancelled: 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]',
  'No Show': 'bg-[#F0EFE9] text-[#58685F] border-[#D6DDD3]',
};

export default function StaffPatientDetailPage() {
  const { patientId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeTeam, can } = useStaffScope();
  const toast = useToast();
  const queryClient = useQueryClient();

  const initialTab = searchParams.get('tab') === 'appointments' ? 'appointments' : 'payments';
  const [tab, setTab] = useState(initialTab);
  const [payFilter, setPayFilter] = useState('All');

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ fullName: '', phone: '' });

  const [bookOpen, setBookOpen] = useState(false);
  const [bookForm, setBookForm] = useState({
    isWalkIn: false,
    scheduledDate: todayLocalStr(),
    scheduledTime: '10:00',
    type: 'Clinic Visit',
    notes: '',
    paymentMethod: '',
    txnRef: '',
  });

  const [collectTarget, setCollectTarget] = useState(null);
  const [collectForm, setCollectForm] = useState({ method: 'Cash', txnRef: '' });

  const [payConfirmTarget, setPayConfirmTarget] = useState(null);
  const [payConfirmForm, setPayConfirmForm] = useState({ method: 'Cash', txnRef: '' });

  const [refundTarget, setRefundTarget] = useState(null);
  const [refundReason, setRefundReason] = useState('');

  const [reschedTarget, setReschedTarget] = useState(null);
  const [reschedForm, setReschedForm] = useState({ scheduledDate: '', scheduledTime: '10:00', notes: '' });

  const [busy, setBusy] = useState(false);

  const historyQuery = useQuery({
    queryKey: ['staff-patient-history', activeTeam?.doctor_id, patientId],
    queryFn: () => apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/patients/${patientId}/history`),
    enabled: Boolean(activeTeam?.doctor_id && patientId) && can('patients', 'view'),
  });

  useEffect(() => {
    const requested = searchParams.get('tab');
    if (requested === 'appointments' || requested === 'payments') {
      setTab(requested);
    }
  }, [searchParams]);

  const data = historyQuery.data;
  const patient = data?.patient;
  const appointments = data?.appointments || [];
  const payments = data?.payments || [];
  const summary = data?.summary || {};
  const canSeePayments = Boolean(data?.canViewPayments);
  const canSeeAppointments = Boolean(data?.canViewAppointments);

  useEffect(() => {
    if (data && !canSeePayments && canSeeAppointments && tab === 'payments') {
      setTab('appointments');
    }
  }, [data, canSeePayments, canSeeAppointments, tab]);

  const invalidateConnected = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['staff-patient-history', activeTeam?.doctor_id, patientId] }),
      queryClient.invalidateQueries({ queryKey: ['staff-patients-list', activeTeam?.doctor_id] }),
      queryClient.invalidateQueries({ queryKey: ['staff-appointments', activeTeam?.doctor_id] }),
      queryClient.invalidateQueries({ queryKey: ['staff-billing', activeTeam?.doctor_id] }),
      queryClient.invalidateQueries({ queryKey: ['staff-queue', activeTeam?.doctor_id] }),
    ]);
  };

  const handleTabSwitch = (nextTab) => {
    setTab(nextTab);
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  const handleUpdateContact = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/patients/${patientId}`, {
        method: 'PUT',
        body: editForm,
      });
      await invalidateConnected();
      toast('Patient contact updated.', 'success');
      setEditOpen(false);
    } catch (err) {
      toast(err.message || 'Unable to update patient contact', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBookForPatient = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments`, {
        method: 'POST',
        body: {
          patientId,
          isWalkIn: bookForm.isWalkIn,
          scheduledDate: bookForm.scheduledDate,
          scheduledTime: bookForm.scheduledTime,
          type: bookForm.isWalkIn ? 'Clinic Visit' : bookForm.type,
          notes: bookForm.notes || undefined,
          paymentMethod: bookForm.paymentMethod || undefined,
          txnRef: bookForm.txnRef || undefined,
        },
      });
      await invalidateConnected();
      if (bookForm.isWalkIn) {
        toast(
          res?.token
            ? `Walk-in added to queue (${res.token}).`
            : 'Walk-in added as Approved. Collect consultation fee to issue token.',
          'success',
        );
      } else {
        toast(
          bookForm.paymentMethod
            ? 'Appointment booked & confirmed.'
            : 'Appointment created as Approved (awaiting payment).',
          'success',
        );
      }
      setBookOpen(false);
    } catch (err) {
      toast(err.message || 'Unable to book appointment', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCollectPayment = async (e) => {
    e.preventDefault();
    if (!collectTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/billing/${collectTarget.id}/collect`, {
        method: 'PUT',
        body: { method: collectForm.method, txnRef: collectForm.txnRef || undefined },
      });
      await invalidateConnected();
      toast('Payment collected and linked visit updated.', 'success');
      setCollectTarget(null);
    } catch (err) {
      toast(err.message || 'Unable to record collection', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateAppointment = async (appointmentId, payload, msg) => {
    try {
      await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments/${appointmentId}`, {
        method: 'PUT',
        body: payload,
      });
      await invalidateConnected();
      toast(msg || 'Appointment updated.', 'success');
    } catch (err) {
      toast(err.message || 'Action not permitted', 'error');
    }
  };

  const filteredPayments = payments.filter((p) => payFilter === 'All' || p.status === payFilter);
  const canCreateAppt = can('appointments', 'create');
  const canCreateWalkIn = can('doctor_queue', 'create') || can('appointments', 'create');
  const canEditPay = can('payments', 'edit') || can('billing', 'edit');

  return (
    <StaffModuleGuard moduleKey="patients" actionKey="view" moduleName="Patient History">
      <div className="space-y-5">
        {/* Back Breadcrumb */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/staff-dashboard/patients"
            className="inline-flex items-center gap-2 text-xs font-bold text-[#244C40] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Patient Directory
          </Link>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full bg-[#F6F4EC] border border-[#E5E9E3] text-[#58685F]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#244C40]" />
            Administrative &amp; Payment View Only
          </span>
        </div>

        {historyQuery.isLoading ? (
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-8 text-sm text-[#58685F]">
            Loading patient history &amp; payment records…
          </div>
        ) : historyQuery.isError || !patient ? (
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-8 text-center">
            <p className="text-sm font-bold text-[#26352F]">Patient record unavailable</p>
            <p className="text-xs text-[#58685F] mt-1">
              {historyQuery.error?.message || 'This patient may not belong to the active doctor clinic.'}
            </p>
          </div>
        ) : (
          <>
            {/* Patient Hero Header */}
            <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-[#EBF1EE] text-[#244C40] font-extrabold text-lg flex items-center justify-center shrink-0">
                  {String(patient.full_name || 'P').trim().charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-extrabold text-[#26352F] font-display">{patient.full_name}</h1>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#F6F4EC] border border-[#E5E9E3] text-[#58685F]">
                      ID: {patient.id?.slice(0, 8)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-[#58685F]">
                    {patient.phone ? (
                      <a href={`tel:${patient.phone}`} className="inline-flex items-center gap-1 font-semibold text-[#244C40] hover:underline">
                        <Phone className="w-3.5 h-3.5" /> {patient.phone}
                      </a>
                    ) : (
                      <span>No phone recorded</span>
                    )}
                    {patient.email && !patient.email.endsWith('@patient.healnari.local') && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5" /> {patient.email}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {can('patients', 'edit') && (
                  <button
                    onClick={() => {
                      setEditForm({ fullName: patient.full_name || '', phone: patient.phone || '' });
                      setEditOpen(true);
                    }}
                    className="btn-secondary text-xs h-9 px-3.5"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Edit Contact
                  </button>
                )}
                {canCreateAppt && (
                  <button
                    onClick={() => {
                      setBookForm({
                        isWalkIn: false,
                        scheduledDate: todayLocalStr(),
                        scheduledTime: '10:00',
                        type: 'Clinic Visit',
                        notes: '',
                        paymentMethod: '',
                        txnRef: '',
                      });
                      setBookOpen(true);
                    }}
                    className="btn-outline text-xs h-9 px-3.5"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" /> Book Appointment
                  </button>
                )}
                {canCreateWalkIn && (
                  <button
                    onClick={() => {
                      setBookForm({
                        isWalkIn: true,
                        scheduledDate: todayLocalStr(),
                        scheduledTime: '10:00',
                        type: 'Clinic Visit',
                        notes: '',
                        paymentMethod: canEditPay ? 'Cash' : '',
                        txnRef: '',
                      });
                      setBookOpen(true);
                    }}
                    className="btn-primary text-xs h-9 px-3.5"
                  >
                    <Ticket className="w-3.5 h-3.5" /> Add Walk-In Today
                  </button>
                )}
              </div>
            </div>

            {/* Connected Financial & Visit KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4">
                <p className="text-[11px] font-semibold text-[#58685F]">Clinic Visits</p>
                <p className="text-2xl font-extrabold text-[#244C40] mt-1">{summary.visitCount ?? 0}</p>
              </div>
              {canSeePayments && (
                <>
                  <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4">
                    <p className="text-[11px] font-semibold text-[#58685F]">Total Paid</p>
                    <p className="text-2xl font-extrabold text-[#246649] mt-1">
                      ₹{Number(summary.totalPaid || 0).toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4">
                    <p className="text-[11px] font-semibold text-[#58685F]">Pending Balance</p>
                    <p className="text-2xl font-extrabold text-[#8F601C] mt-1">
                      ₹{Number(summary.totalPending || 0).toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4">
                    <p className="text-[11px] font-semibold text-[#58685F]">Refunded</p>
                    <p className="text-2xl font-extrabold text-[#26352F] mt-1">
                      ₹{Number(summary.totalRefunded || 0).toLocaleString('en-IN')}
                    </p>
                    {summary.refundPendingCount > 0 && (
                      <p className="text-[10px] font-semibold text-[#9E3A38] mt-0.5">
                        {summary.refundPendingCount} pending approval
                      </p>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Tab Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E9E3]">
              <div className="flex gap-1">
                {canSeePayments && (
                  <button
                    onClick={() => handleTabSwitch('payments')}
                    className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 ${
                      tab === 'payments'
                        ? 'border-[#244C40] text-[#244C40]'
                        : 'border-transparent text-[#58685F] hover:text-[#26352F]'
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" /> Payment History ({payments.length})
                  </button>
                )}
                {canSeeAppointments && (
                  <button
                    onClick={() => handleTabSwitch('appointments')}
                    className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 ${
                      tab === 'appointments'
                        ? 'border-[#244C40] text-[#244C40]'
                        : 'border-transparent text-[#58685F] hover:text-[#26352F]'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" /> Visits &amp; Appointments ({appointments.length})
                  </button>
                )}
              </div>
              <Link to="/staff-dashboard/queue" className="text-xs font-bold text-[#244C40] hover:underline pb-2">
                Open Live Queue →
              </Link>
            </div>

            {/* PAYMENT HISTORY TAB */}
            {tab === 'payments' && canSeePayments && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {['All', 'Paid', 'Pending', 'Refund Pending', 'Refunded'].map((st) => (
                    <button
                      key={st}
                      onClick={() => setPayFilter(st)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                        payFilter === st
                          ? 'bg-[#244C40] text-white border-[#244C40]'
                          : 'bg-white text-[#58685F] border-[#E5E9E3]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
                  {filteredPayments.length === 0 ? (
                    <p className="p-8 text-center text-xs text-[#58685F]">No payment transactions found for this patient.</p>
                  ) : (
                    filteredPayments.map((item) => (
                      <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-[#26352F]">
                              {item.service || item.category || 'Clinic Consultation'}
                            </span>
                            <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${PAY_STATUS_STYLES[item.status] || 'bg-[#EBF1EE] text-[#244C40] border-[#E5E9E3]'}`}>
                              {item.status}
                            </span>
                          </div>
                          <p className="text-[#58685F] mt-1">
                            {new Date(item.created_at).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            • Mode: <strong>{item.method || 'Online'}</strong>
                            {item.txn_ref ? ` • Ref: ${item.txn_ref}` : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-sm text-[#26352F] mr-1">
                            ₹{Number(item.amount || 0).toLocaleString('en-IN')}
                          </span>

                          {item.status === 'Pending' && canEditPay && (
                            <button
                              onClick={() => {
                                setCollectTarget(item);
                                setCollectForm({ method: 'Cash', txnRef: '' });
                              }}
                              className="btn-primary text-xs h-8 px-3"
                            >
                              <CreditCard className="w-3.5 h-3.5" /> Collect Now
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
                              <Printer className="w-3.5 h-3.5" /> Print Receipt
                            </button>
                          )}

                          {item.status === 'Paid' && (can('refunds', 'create') || can('billing', 'edit')) && (
                            <button
                              onClick={() => {
                                setRefundTarget(item);
                                setRefundReason('');
                              }}
                              className="btn-outline text-xs h-8 px-2.5"
                            >
                              <RotateCcw className="w-3.5 h-3.5" /> Refund Req
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* APPOINTMENT HISTORY TAB */}
            {tab === 'appointments' && canSeeAppointments && (
              <div className="bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#F0EFE9]">
                {appointments.length === 0 ? (
                  <p className="p-8 text-center text-xs text-[#58685F]">No visits recorded for this patient yet.</p>
                ) : (
                  appointments.map((apt) => (
                    <div key={apt.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          {apt.queue_token && (
                            <span className="text-[11px] font-mono font-extrabold px-2 py-0.5 rounded-lg bg-[#244C40] text-white">
                              {apt.queue_token}
                            </span>
                          )}
                          <span className="font-bold text-sm text-[#26352F]">
                            {apt.scheduled_date} • {apt.scheduled_time}
                          </span>
                          <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${APT_STATUS_STYLES[apt.status] || 'bg-[#F6F4EC] text-[#244C40] border-[#E5E9E3]'}`}>
                            {apt.status}
                          </span>
                          {apt.fee > 0 && (
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${apt.payment_id ? 'bg-[#EDF6F2] text-[#246649]' : 'bg-[#FBF5EA] text-[#8F601C]'}`}>
                              {apt.payment_id ? `Paid (₹${apt.fee})` : `Fee Due: ₹${apt.fee}`}
                            </span>
                          )}
                        </div>
                        <p className="text-[#58685F] mt-1">
                          Type: {apt.type === 'video' ? 'Video Consultation' : 'In-Clinic'}
                          {apt.reason ? ` • ${apt.reason}` : ''}
                        </p>
                      </div>

                      {can('appointments', 'edit') && !['Done', 'Cancelled', 'No Show'].includes(apt.status) && (
                        <div className="flex flex-wrap gap-1.5">
                          {(apt.status === 'Requested' || apt.status === 'HOLD') && (
                            <button
                              onClick={() => handleUpdateAppointment(apt.id, { status: 'Approved' }, 'Request approved.')}
                              className="btn-primary text-xs h-8 px-3"
                            >
                              Approve
                            </button>
                          )}
                          {['Requested', 'HOLD', 'Approved'].includes(apt.status) && !apt.payment_id && apt.fee > 0 && canEditPay && (
                            <button
                              onClick={() => {
                                setPayConfirmTarget({ apt, nextStatus: 'Upcoming' });
                                setPayConfirmForm({ method: 'Cash', txnRef: '' });
                              }}
                              className="btn-outline text-xs h-8 px-3"
                            >
                              Collect &amp; Confirm
                            </button>
                          )}
                          {(apt.status === 'Upcoming' || apt.status === 'Approved') && (
                            <button
                              onClick={async () => {
                                if (!apt.payment_id && apt.fee > 0) {
                                  if (canEditPay) {
                                    setPayConfirmTarget({ apt, nextStatus: 'Waiting' });
                                    setPayConfirmForm({ method: 'Cash', txnRef: '' });
                                  } else {
                                    toast('Complete payment before check-in.', 'error');
                                  }
                                  return;
                                }
                                try {
                                  const r = await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/appointments/${apt.id}/check-in`, { method: 'POST' });
                                  await invalidateConnected();
                                  toast(`Checked in (${r?.queue_token || 'Token assigned'}).`, 'success');
                                } catch (err) {
                                  toast(err.message || 'Check-in failed', 'error');
                                }
                              }}
                              className="btn-outline text-xs h-8 px-3"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Check In &amp; Token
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
                          <button
                            onClick={() => handleUpdateAppointment(apt.id, { status: 'Cancelled', reason: 'Cancelled by clinic staff' }, 'Appointment cancelled.')}
                            className="btn-danger text-xs h-8 px-2.5"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </>
        )}

        {/* Edit Contact Modal */}
        <Modal isOpen={editOpen} onClose={() => setEditOpen(false)} title={`Edit Contact — ${patient?.full_name || ''}`} size="sm">
          <form onSubmit={handleUpdateContact} className="space-y-3 text-xs">
            <div>
              <label className="font-semibold text-[#58685F]">Full Name *</label>
              <input required value={editForm.fullName} onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))} className="crm-input mt-1" />
            </div>
            <div>
              <label className="font-semibold text-[#58685F]">Phone Number *</label>
              <input required value={editForm.phone} onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))} className="crm-input mt-1" />
            </div>
            <button disabled={busy} className="btn-primary w-full">{busy ? 'Saving…' : 'Update Contact'}</button>
          </form>
        </Modal>

        {/* Connected Book Slot / Walk-In Modal */}
        <Modal
          isOpen={bookOpen}
          onClose={() => setBookOpen(false)}
          title={`${bookForm.isWalkIn ? 'Walk-In Token Today' : 'Book Appointment'} — ${patient?.full_name || ''}`}
          size="sm"
        >
          <form onSubmit={handleBookForPatient} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F6F4EC] border border-[#E5E9E3]">
              <button
                type="button"
                onClick={() => setBookForm((p) => ({ ...p, isWalkIn: false }))}
                className={`py-1.5 rounded-lg font-bold transition-colors ${!bookForm.isWalkIn ? 'bg-[#244C40] text-white' : 'text-[#58685F]'}`}
              >
                Scheduled Slot
              </button>
              <button
                type="button"
                onClick={() => setBookForm((p) => ({ ...p, isWalkIn: true, type: 'Clinic Visit' }))}
                className={`py-1.5 rounded-lg font-bold transition-colors ${bookForm.isWalkIn ? 'bg-[#244C40] text-white' : 'text-[#58685F]'}`}
              >
                Walk-In Today
              </button>
            </div>

            {!bookForm.isWalkIn && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-[#58685F]">Date *</label>
                    <input required type="date" value={bookForm.scheduledDate} onChange={(e) => setBookForm((p) => ({ ...p, scheduledDate: e.target.value }))} className="crm-input mt-1" />
                  </div>
                  <div>
                    <label className="font-semibold text-[#58685F]">Time *</label>
                    <input required type="time" value={bookForm.scheduledTime} onChange={(e) => setBookForm((p) => ({ ...p, scheduledTime: e.target.value }))} className="crm-input mt-1" />
                  </div>
                </div>
                <div>
                  <label className="font-semibold text-[#58685F]">Consultation Type</label>
                  <select value={bookForm.type} onChange={(e) => setBookForm((p) => ({ ...p, type: e.target.value }))} className="crm-input mt-1">
                    <option value="Clinic Visit">In-Clinic Consultation</option>
                    <option value="Video Consultation">Video Consultation</option>
                    <option value="Follow-Up Visit">Follow-Up Visit</option>
                  </select>
                </div>
              </>
            )}

            <div>
              <label className="font-semibold text-[#58685F]">Visit / Reason Note</label>
              <input value={bookForm.notes} onChange={(e) => setBookForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Optional front-desk note" className="crm-input mt-1" />
            </div>

            {canEditPay && (
              <div className="grid grid-cols-2 gap-2.5 p-2.5 rounded-xl bg-[#FCFBF8] border border-[#E5E9E3]">
                <div>
                  <label className="font-semibold text-[#58685F]">Payment Mode</label>
                  <select value={bookForm.paymentMethod} onChange={(e) => setBookForm((p) => ({ ...p, paymentMethod: e.target.value }))} className="crm-input mt-1">
                    <option value="">Awaiting Payment</option>
                    <option value="Cash">Cash (Confirm Now)</option>
                    <option value="UPI">UPI (Confirm Now)</option>
                    <option value="Card">Card (Confirm Now)</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-[#58685F]">Ref / UTR</label>
                  <input value={bookForm.txnRef} onChange={(e) => setBookForm((p) => ({ ...p, txnRef: e.target.value }))} placeholder="Optional" className="crm-input mt-1" />
                </div>
              </div>
            )}

            <button disabled={busy} className="btn-primary w-full">
              {busy ? 'Saving…' : bookForm.isWalkIn ? 'Add Walk-In Visit' : 'Save Appointment'}
            </button>
          </form>
        </Modal>

        {/* Collect Pending Payment Modal */}
        <Modal isOpen={!!collectTarget} onClose={() => setCollectTarget(null)} title={`Collect Payment — ${patient?.full_name || ''}`} size="sm">
          <form onSubmit={handleCollectPayment} className="space-y-3 text-xs">
            <p className="text-[#58685F]">Amount due: <strong className="text-[#26352F]">₹{collectTarget?.amount || 0}</strong></p>
            <div>
              <label className="font-semibold text-[#58685F]">Payment Mode *</label>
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

        {/* Collect & Confirm/Check-In Modal for Appointments */}
        <Modal isOpen={!!payConfirmTarget} onClose={() => setPayConfirmTarget(null)} title={`Collect Consultation Fee — ${patient?.full_name || ''}`} size="sm">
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
                  await invalidateConnected();
                  toast(`Fee collected & checked in (${r?.queue_token || 'Token assigned'}).`, 'success');
                } else {
                  await handleUpdateAppointment(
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
            <p className="text-[#58685F]">Fee: <strong className="text-[#26352F]">₹{payConfirmTarget?.apt?.fee || 0}</strong>. Payment confirms slot.</p>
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

        {/* Refund Request Modal */}
        <Modal isOpen={!!refundTarget} onClose={() => setRefundTarget(null)} title={`Submit Refund Request — ${patient?.full_name || ''}`} size="sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/billing/${refundTarget.id}/refund-request`, {
                  method: 'POST',
                  body: { reason: refundReason },
                });
                await invalidateConnected();
                toast('Refund request submitted for doctor/admin approval.', 'success');
                setRefundTarget(null);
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

        {/* Reschedule Modal */}
        <Modal isOpen={!!reschedTarget} onClose={() => setReschedTarget(null)} title={`Reschedule — ${patient?.full_name || ''}`} size="sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!reschedTarget) return;
              setBusy(true);
              try {
                await handleUpdateAppointment(
                  reschedTarget.id,
                  {
                    scheduledDate: reschedForm.scheduledDate,
                    scheduledTime: reschedForm.scheduledTime,
                    notes: reschedForm.notes || undefined,
                  },
                  'Appointment rescheduled.',
                );
                setReschedTarget(null);
              } finally {
                setBusy(false);
              }
            }}
            className="space-y-3 text-xs"
          >
            <div className="grid grid-cols-2 gap-3">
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
