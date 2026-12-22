import React, { useEffect, useState } from 'react';
import { CalendarPlus, Ticket, UserPlus } from 'lucide-react';
import { Modal } from '../../components/Modal.jsx';
import { apiFetch } from '../../lib/apiClient.js';
import { todayLocalStr } from '../../lib/dateUtils.js';
import { useClinicData } from '../../context/ClinicDataContext.jsx';
import { useToast } from '../../components/Toast.jsx';

function to12HourDisplay(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return '10:00 AM';
  const [hStr, mStr] = hhmm.split(':');
  let h = Number(hStr);
  const ampm = h >= 12 ? 'PM' : 'AM';
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return `${String(h).padStart(2, '0')}:${mStr} ${ampm}`;
}

export function DoctorOfflineWalkInModal({
  isOpen,
  onClose,
  initialPatient = null,
  defaultWalkIn = true,
  onCreated,
}) {
  const { patients, fetchData } = useClinicData();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    patientMode: 'new',
    isWalkIn: true,
    patientId: '',
    patientName: '',
    patientPhone: '',
    patientEmail: '',
    scheduledDate: todayLocalStr(),
    scheduledTime24: '10:30',
    type: 'In-Clinic Visit',
    reason: '',
    paymentMethod: 'Cash',
    txnRef: '',
  });

  useEffect(() => {
    if (!isOpen) return;
    if (initialPatient) {
      setForm({
        patientMode: 'existing',
        isWalkIn: defaultWalkIn,
        patientId: initialPatient.id,
        patientName: initialPatient.name || '',
        patientPhone: initialPatient.phone || '',
        patientEmail: initialPatient.email || '',
        scheduledDate: todayLocalStr(),
        scheduledTime24: '10:30',
        type: 'In-Clinic Visit',
        reason: '',
        paymentMethod: 'Cash',
        txnRef: '',
      });
    } else {
      setForm({
        patientMode: patients.length > 0 ? 'new' : 'new',
        isWalkIn: defaultWalkIn,
        patientId: '',
        patientName: '',
        patientPhone: '',
        patientEmail: '',
        scheduledDate: todayLocalStr(),
        scheduledTime24: '10:30',
        type: 'In-Clinic Visit',
        reason: '',
        paymentMethod: 'Cash',
        txnRef: '',
      });
    }
  }, [isOpen, initialPatient, defaultWalkIn, patients.length]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        isWalkIn: form.isWalkIn,
        type: form.isWalkIn ? 'Clinic' : form.type,
        reason: form.reason.trim() || undefined,
        paymentMethod: form.paymentMethod || undefined,
        txnRef: form.txnRef.trim() || undefined,
      };
      if (!form.isWalkIn) {
        payload.scheduledDate = form.scheduledDate;
        payload.scheduledTime = to12HourDisplay(form.scheduledTime24);
      }
      if (form.patientMode === 'existing') {
        payload.patientId = form.patientId;
      } else {
        payload.patientName = form.patientName.trim();
        payload.patientPhone = form.patientPhone.trim();
        if (form.patientEmail.trim()) {
          payload.patientEmail = form.patientEmail.trim();
        }
      }

      const res = await apiFetch('/appointments/doctor/walk-in', {
        method: 'POST',
        body: payload,
      });
      await fetchData();
      if (form.isWalkIn) {
        toast(
          res?.token
            ? `Walk-in checked in with token ${res.token}.`
            : 'Walk-in added (awaiting fee settlement before token check-in).',
          'success',
        );
      } else {
        toast(
          form.paymentMethod
            ? 'Offline appointment booked & confirmed.'
            : 'Appointment saved as Approved (awaiting payment).',
          'success',
        );
      }
      onCreated?.(res);
      onClose();
    } catch (err) {
      toast(err.message || 'Unable to create offline/walk-in appointment.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        initialPatient
          ? `${form.isWalkIn ? 'Walk-In Queue' : 'Offline Appointment'} — ${initialPatient.name}`
          : 'Add Offline / Walk-In Patient Appointment'
      }
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        {/* Visit Mode */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F6F4EC] border border-[#E5E9E3]">
          <button
            type="button"
            onClick={() => setForm((p) => ({ ...p, isWalkIn: true }))}
            className={`py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 transition-colors ${
              form.isWalkIn ? 'bg-[#244C40] text-white' : 'text-[#58685F]'
            }`}
          >
            <Ticket className="w-3.5 h-3.5" /> Walk-In Now (Token)
          </button>
          <button
            type="button"
            onClick={() => setForm((p) => ({ ...p, isWalkIn: false }))}
            className={`py-2 rounded-lg font-bold flex items-center justify-center gap-1.5 transition-colors ${
              !form.isWalkIn ? 'bg-[#244C40] text-white' : 'text-[#58685F]'
            }`}
          >
            <CalendarPlus className="w-3.5 h-3.5" /> Scheduled Visit
          </button>
        </div>

        {/* Patient Toggle unless pre-selected */}
        {!initialPatient && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#FCFBF8] border border-[#E5E9E3]">
            <button
              type="button"
              onClick={() => setForm((p) => ({ ...p, patientMode: 'new' }))}
              className={`py-1.5 rounded-lg font-bold flex items-center justify-center gap-1.5 transition-colors ${
                form.patientMode === 'new' ? 'bg-[#EBF1EE] text-[#244C40]' : 'text-[#58685F]'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" /> New / Offline Patient
            </button>
            <button
              type="button"
              onClick={() => setForm((p) => ({ ...p, patientMode: 'existing' }))}
              className={`py-1.5 rounded-lg font-bold transition-colors ${
                form.patientMode === 'existing' ? 'bg-[#EBF1EE] text-[#244C40]' : 'text-[#58685F]'
              }`}
            >
              Existing Patient ({patients.length})
            </button>
          </div>
        )}

        {form.patientMode === 'existing' ? (
          <div>
            <label className="font-semibold text-[#26352F] mb-1 block">Select Patient *</label>
            <select
              required
              disabled={Boolean(initialPatient)}
              value={form.patientId}
              onChange={(e) => setForm((p) => ({ ...p, patientId: e.target.value }))}
              className="crm-input"
            >
              <option value="">Choose patient…</option>
              {patients.map((pt) => (
                <option key={pt.id} value={pt.id}>
                  {pt.name}{pt.phone && pt.phone !== '—' ? ` (${pt.phone})` : ''}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="font-semibold text-[#26352F] mb-1 block">Patient Full Name *</label>
              <input
                required
                value={form.patientName}
                onChange={(e) => setForm((p) => ({ ...p, patientName: e.target.value }))}
                placeholder="e.g. Meera Nair"
                className="crm-input"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-[#26352F] mb-1 block">Phone Number *</label>
                <input
                  required
                  value={form.patientPhone}
                  onChange={(e) => setForm((p) => ({ ...p, patientPhone: e.target.value }))}
                  placeholder="10-digit mobile number"
                  className="crm-input"
                />
              </div>
              <div>
                <label className="font-semibold text-[#26352F] mb-1 block">Email (Optional)</label>
                <input
                  type="email"
                  value={form.patientEmail}
                  onChange={(e) => setForm((p) => ({ ...p, patientEmail: e.target.value }))}
                  placeholder="Optional for offline patients"
                  className="crm-input"
                />
              </div>
            </div>
          </div>
        )}

        {!form.isWalkIn && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-[#26352F] mb-1 block">Date *</label>
              <input
                required
                type="date"
                value={form.scheduledDate}
                onChange={(e) => setForm((p) => ({ ...p, scheduledDate: e.target.value }))}
                className="crm-input"
              />
            </div>
            <div>
              <label className="font-semibold text-[#26352F] mb-1 block">Time *</label>
              <input
                required
                type="time"
                value={form.scheduledTime24}
                onChange={(e) => setForm((p) => ({ ...p, scheduledTime24: e.target.value }))}
                className="crm-input"
              />
            </div>
            <div>
              <label className="font-semibold text-[#26352F] mb-1 block">Format</label>
              <select
                value={form.type}
                onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
                className="crm-input"
              >
                <option value="In-Clinic Visit">In-Clinic</option>
                <option value="Video Consultation">Video Consult</option>
              </select>
            </div>
          </div>
        )}

        <div>
          <label className="font-semibold text-[#26352F] mb-1 block">Chief Complaint / Reason</label>
          <input
            value={form.reason}
            onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
            placeholder="e.g. Walk-in consultation, PCOS follow-up"
            className="crm-input"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[#FCFBF8] border border-[#E5E9E3]">
          <div>
            <label className="font-semibold text-[#58685F] mb-1 block">Consultation Payment</label>
            <select
              value={form.paymentMethod}
              onChange={(e) => setForm((p) => ({ ...p, paymentMethod: e.target.value }))}
              className="crm-input"
            >
              <option value="Cash">Cash (Settled)</option>
              <option value="UPI">UPI (Settled)</option>
              <option value="Card">Card (Settled)</option>
              <option value="">Pending Payment (Approved)</option>
            </select>
          </div>
          <div>
            <label className="font-semibold text-[#58685F] mb-1 block">UTR / Receipt Ref</label>
            <input
              value={form.txnRef}
              onChange={(e) => setForm((p) => ({ ...p, txnRef: e.target.value }))}
              placeholder="Optional reference"
              className="crm-input"
            />
          </div>
        </div>

        <p className="text-[11px] text-[#58685F]">
          {form.isWalkIn
            ? 'Settled walk-ins receive a live queue token immediately and appear in Waiting queue.'
            : 'Appointments confirm (Upcoming) once paid online or via Cash/UPI/Card.'}
        </p>

        <div className="flex gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn-primary flex-1">
            {busy
              ? 'Saving…'
              : form.isWalkIn
                ? 'Add Walk-In & Issue Token'
                : 'Create Appointment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
