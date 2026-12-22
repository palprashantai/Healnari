import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Search, Filter, RefreshCw, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.js';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { useAdminAccess } from '../../context/AdminAccessContext.jsx';

const STATUS_BADGE = {
  Requested: 'bg-amber-50 text-amber-800 border-amber-200',
  Approved: 'bg-teal-50 text-[#244C40] border-teal-200',
  Upcoming: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Waiting: 'bg-sky-50 text-sky-800 border-sky-200',
  'In Progress': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Done: 'bg-[#E5E9E3] text-[#244C40] border-[#789985]/30',
  Cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
  'No Show': 'bg-slate-100 text-slate-600 border-slate-200',
};

const PAY_BADGE = {
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Failed: 'bg-rose-50 text-rose-700 border-rose-200',
  Unpaid: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function AdminAppointments() {
  const toast = useToast();
  const { can } = useAdminAccess();
  const canManage = can('appointments', 'manage');

  const [appointments, setAppointments] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [range, setRange] = useState('30d');
  const [status, setStatus] = useState('All');
  const [paymentStatus, setPaymentStatus] = useState('All');
  const [type, setType] = useState('All');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const [overrideTarget, setOverrideTarget] = useState(null);
  const [nextStatus, setNextStatus] = useState('Cancelled');
  const [overrideReason, setOverrideReason] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (range && range !== 'all') qs.set('range', range);
      if (range === 'custom' && from && to) {
        qs.set('from', from);
        qs.set('to', to);
      }
      if (status !== 'All') qs.set('status', status);
      if (paymentStatus !== 'All') qs.set('paymentStatus', paymentStatus);
      if (type !== 'All') qs.set('type', type);
      if (search.trim()) qs.set('search', search.trim());
      qs.set('limit', '100');

      const res = await apiFetch(`/admin/appointments?${qs.toString()}`);
      setAppointments(res?.appointments || []);
      setTotal(res?.total || 0);
    } catch {
      toast('Failed to load platform appointments', 'error');
    } finally {
      setLoading(false);
    }
  }, [range, from, to, status, paymentStatus, type, search, toast]);

  useEffect(() => {
    loadAppointments();
  }, [loadAppointments]);

  const handleOverride = async () => {
    if (!overrideTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/admin/appointments/${overrideTarget.id}/status`, {
        method: 'PUT',
        body: { status: nextStatus, reason: overrideReason.trim() || undefined },
      });
      toast(`Appointment updated to ${nextStatus}`, 'success');
      setOverrideTarget(null);
      setOverrideReason('');
      loadAppointments();
    } catch (e) {
      toast(e?.message || 'Status override failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#244C40] bg-[#E5E9E3] px-2.5 py-1 rounded-full mb-2">
            <CalendarClock className="w-3.5 h-3.5" /> Operations Monitor
          </span>
          <h1 className="text-2xl font-bold text-[#26352F] font-['Plus_Jakarta_Sans']">
            Platform Appointments
          </h1>
          <p className="text-sm text-[#58685F]">
            Monitor bookings, walk-ins, online video sessions, payments, and cancellation disputes across all clinics.
          </p>
        </div>
        <button
          onClick={loadAppointments}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E5E9E3] bg-white text-[#26352F] text-xs font-semibold hover:bg-[#F6F4EC] transition-colors self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh ({total})
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'today', label: 'Today' },
            { id: 'yesterday', label: 'Yesterday' },
            { id: '7d', label: '7 Days' },
            { id: '30d', label: '30 Days' },
            { id: '90d', label: '90 Days' },
            { id: 'all', label: 'All Time' },
            { id: 'custom', label: 'Custom' },
          ].map((r) => (
            <button
              key={r.id}
              onClick={() => setRange(r.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                range === r.id
                  ? 'bg-[#244C40] text-white'
                  : 'bg-[#F6F4EC] text-[#58685F] hover:text-[#26352F]'
              }`}
            >
              {r.label}
            </button>
          ))}
          {range === 'custom' && (
            <div className="flex items-center gap-2 ml-2">
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="border border-[#E5E9E3] rounded-lg px-2.5 py-1 text-xs text-[#26352F]"
              />
              <span className="text-xs text-[#58685F]">to</span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="border border-[#E5E9E3] rounded-lg px-2.5 py-1 text-xs text-[#26352F]"
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="relative">
            <Search className="w-4 h-4 text-[#58685F] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient, doctor, specialty..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5E9E3] text-xs text-[#26352F] focus:outline-none focus:border-[#244C40]"
            />
          </div>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="border border-[#E5E9E3] rounded-xl px-3 py-2 text-xs text-[#26352F] bg-white"
          >
            <option value="All">All Appointment Statuses</option>
            {Object.keys(STATUS_BADGE).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            value={paymentStatus}
            onChange={(e) => setPaymentStatus(e.target.value)}
            className="border border-[#E5E9E3] rounded-xl px-3 py-2 text-xs text-[#26352F] bg-white"
          >
            <option value="All">All Payment Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Pending">Pending</option>
            <option value="Failed">Failed</option>
            <option value="Unpaid">Unpaid</option>
          </select>

          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="border border-[#E5E9E3] rounded-xl px-3 py-2 text-xs text-[#26352F] bg-white"
          >
            <option value="All">All Consultation Types</option>
            <option value="Video Consultation">Video Consultation</option>
            <option value="In-Clinic Consultation">In-Clinic Consultation</option>
            <option value="Follow-Up">Follow-Up</option>
          </select>
        </div>
      </div>

      {/* Appointments Table */}
      <div className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F6F4EC] border-b border-[#E5E9E3] text-[#58685F] uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3.5 px-4 font-bold">Date & Time</th>
                <th className="py-3.5 px-4 font-bold">Patient</th>
                <th className="py-3.5 px-4 font-bold">Doctor</th>
                <th className="py-3.5 px-4 font-bold">Type & Source</th>
                <th className="py-3.5 px-4 font-bold">Payment</th>
                <th className="py-3.5 px-4 font-bold">Status</th>
                <th className="py-3.5 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9E3]">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#58685F]">
                    Loading platform appointments...
                  </td>
                </tr>
              ) : appointments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#58685F]">
                    <Filter className="w-6 h-6 mx-auto mb-2 opacity-40" />
                    No appointments match the current filters.
                  </td>
                </tr>
              ) : (
                appointments.map((apt) => (
                  <tr key={apt.id} className="hover:bg-[#F6F4EC]/50 transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <p className="font-semibold text-[#26352F]">{apt.scheduled_date}</p>
                      <p className="text-[11px] text-[#58685F]">{apt.scheduled_time}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <Link
                        to={`/admin-dashboard/users/${apt.patient_id}`}
                        className="font-semibold text-[#244C40] hover:underline"
                      >
                        {apt.patientName}
                      </Link>
                      <p className="text-[11px] text-[#58685F]">{apt.patientPhone || apt.patientEmail || '—'}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <Link
                        to={`/admin-dashboard/doctors/${apt.doctor_id}`}
                        className="font-semibold text-[#26352F] hover:text-[#244C40] hover:underline"
                      >
                        {apt.doctorName}
                      </Link>
                      <p className="text-[11px] text-[#58685F]">{apt.doctorSpecialty || 'General'}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-[#26352F]">{apt.type || 'Consultation'}</p>
                      <span className="text-[10px] uppercase tracking-wider text-[#58685F]">
                        {apt.booking_source || 'online'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${PAY_BADGE[apt.paymentStatus] || PAY_BADGE.Unpaid}`}>
                        {apt.paymentStatus}
                      </span>
                      {apt.amount > 0 && (
                        <p className="text-[11px] font-semibold text-[#26352F] mt-0.5">
                          {apt.currency} {apt.amount}
                        </p>
                      )}
                      {apt.refundStatus && (
                        <p className="text-[10px] text-amber-700 font-semibold mt-0.5">
                          Refund: {apt.refundStatus}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_BADGE[apt.status] || STATUS_BADGE.Requested}`}>
                        {apt.status}
                      </span>
                      {apt.cancellation_reason && (
                        <p className="text-[10px] text-rose-600 mt-0.5 max-w-[160px] truncate" title={apt.cancellation_reason}>
                          {apt.cancellation_reason}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {canManage ? (
                        <button
                          onClick={() => {
                            setOverrideTarget(apt);
                            setNextStatus(apt.status === 'Cancelled' ? 'Upcoming' : 'Cancelled');
                            setOverrideReason('');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-[#E5E9E3] text-[#26352F] hover:border-[#244C40] hover:text-[#244C40] font-semibold text-[11px]"
                        >
                          Override Status
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#58685F]">View Only</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Override Status Modal */}
      {overrideTarget && (
        <Modal
          isOpen={Boolean(overrideTarget)}
          onClose={() => setOverrideTarget(null)}
          title="Admin Appointment Status Override"
          size="md"
        >
          <div className="space-y-4">
            <div className="bg-[#F6F4EC] border border-[#E5E9E3] rounded-xl p-3.5 text-xs space-y-1">
              <p className="font-bold text-[#26352F]">
                {overrideTarget.patientName} with {overrideTarget.doctorName}
              </p>
              <p className="text-[#58685F]">
                Scheduled: {overrideTarget.scheduled_date} {overrideTarget.scheduled_time} • Current: <strong>{overrideTarget.status}</strong>
              </p>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>Every status override writes an immutable audit log entry with administrator ID and justification.</span>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#26352F] mb-1">Target Status</label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value)}
                className="w-full border border-[#E5E9E3] rounded-xl px-3 py-2.5 text-sm text-[#26352F]"
              >
                {Object.keys(STATUS_BADGE).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#26352F] mb-1">Audit Reason</label>
              <textarea
                rows={3}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g., Technical video disruption refund approved / dispute resolved..."
                className="w-full border border-[#E5E9E3] rounded-xl px-3 py-2 text-sm text-[#26352F]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setOverrideTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E5E9E3] text-xs font-semibold text-[#58685F]"
              >
                Cancel
              </button>
              <button
                onClick={handleOverride}
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-[#244C40] text-white text-xs font-semibold hover:bg-[#1b3a30] disabled:opacity-60"
              >
                {saving ? 'Applying...' : 'Confirm Override'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
