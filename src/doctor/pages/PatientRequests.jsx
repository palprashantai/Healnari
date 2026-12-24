import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  X,
  Calendar,
  Search,
  Inbox,
  AlertCircle,
  Phone,
  Mail,
} from 'lucide-react';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { apiFetch } from '../../lib/apiClient.js';
import { todayLocalStr } from '../../lib/dateUtils.js';
import { AppointmentSkeleton } from '../../components/ui/Skeletons.jsx';

const OPEN_STAGES = new Set(['New', 'Contacted', 'Qualified', 'Follow Up']);

const STATUS_STYLE = {
  New: 'bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE]',
  Contacted: 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  Qualified: 'bg-[#F0F4F1] text-[#244C40] border-[#789985]/40',
  'Follow Up': 'bg-[#FBF2F1] text-[#824B45] border-[#EED4D0]',
  Converted: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
  Closed: 'bg-[#F6F4EC] text-[#58685F] border-[#E5E9E3]',
};

function DoctorPatientRequests() {
  const navigate = useNavigate();
  const toast = useToast();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('Open'); // 'Open' | 'Converted' | 'Closed' | 'All'
  const [search, setSearch] = useState('');
  const [approvingId, setApprovingId] = useState(null);

  // Reschedule & Approve Modal (when slot needs adjustment)
  const [scheduleTarget, setScheduleTarget] = useState(null);
  const [overrideDate, setOverrideDate] = useState('');
  const [overrideTime, setOverrideTime] = useState('');

  // Decline Modal with optional reason
  const [declineTarget, setDeclineTarget] = useState(null);
  const [declineReason, setDeclineReason] = useState('');
  const [declining, setDeclining] = useState(false);

  const load = () =>
    apiFetch('/leads/consultation-requests/mine')
      .then((d) => setRequests(Array.isArray(d) ? d : []))
      .catch((err) => toast(err.message || 'Failed to load patient requests', 'error'))
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
  }, []);

  const pendingCount = useMemo(
    () => requests.filter((r) => OPEN_STAGES.has(r.status || 'New')).length,
    [requests],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      const st = r.status || 'New';
      if (tab === 'Open' && !OPEN_STAGES.has(st)) return false;
      if (tab === 'Converted' && st !== 'Converted') return false;
      if (tab === 'Closed' && st !== 'Closed') return false;
      if (!q) return true;
      return [r.name, r.email, r.mobile, r.concern, r.notes].some((v) =>
        String(v || '').toLowerCase().includes(q),
      );
    });
  }, [requests, tab, search]);

  const approve = async (id, body = undefined) => {
    setApprovingId(id);
    try {
      await apiFetch(`/leads/consultation-requests/${id}/approve`, {
        method: 'PUT',
        ...(body ? { body } : {}),
      });
      toast('Consultation approved and patient invitation sent.', 'success');
      setScheduleTarget(null);
      load();
    } catch (err) {
      toast(err.message || 'Failed to approve request', 'error');
    } finally {
      setApprovingId(null);
    }
  };

  const openRescheduleApprove = (r) => {
    setScheduleTarget(r);
    setOverrideDate(r.preferred_date || todayLocalStr());
    setOverrideTime(r.preferred_time || '10:00 AM');
  };

  const decline = async (e) => {
    e.preventDefault();
    if (!declineTarget) return;
    setDeclining(true);
    try {
      await apiFetch(`/leads/consultation-requests/${declineTarget.id}/decline`, {
        method: 'PUT',
        body: declineReason.trim() ? { reason: declineReason.trim() } : {},
      });
      toast('Request declined and patient notified.', 'info');
      setDeclineTarget(null);
      setDeclineReason('');
      load();
    } catch (err) {
      toast(err.message || 'Failed to decline request', 'error');
    } finally {
      setDeclining(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#26352F] font-display">Patient Requests</h1>
          <p className="text-sm text-[#58685F] mt-0.5">
            Review consultation leads from your profile link and Care Team pre-qualifications.
          </p>
        </div>

        <div className="flex gap-1.5 sm:gap-2 overflow-x-auto hide-scrollbar w-full sm:w-auto pb-1 sm:pb-0">
          {[
            { key: 'Open', label: `Pending Review (${pendingCount})` },
            { key: 'Converted', label: 'Converted' },
            { key: 'Closed', label: 'Closed' },
            { key: 'All', label: 'All' },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 border ${
                tab === t.key
                  ? 'bg-[#244C40] text-white border-[#244C40] shadow-xs'
                  : 'bg-white text-[#58685F] border-[#E5E9E3] hover:bg-[#F6F4EC] hover:text-[#26352F]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#58685F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by patient name, phone, or health concern..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#E5E9E3] bg-white text-xs text-[#26352F] placeholder:text-[#8D9B93] outline-none focus:border-[#244C40] focus:ring-2 focus:ring-[#244C40]/15"
        />
      </div>

      {loading ? (
        <AppointmentSkeleton rows={4} />
      ) : (
        <div className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden shadow-card">
          {filtered.length === 0 ? (
            <div className="text-center py-16 text-[#58685F]">
              <Inbox className="w-9 h-9 mx-auto mb-2.5 text-[#789985]" />
              <p className="text-sm font-bold text-[#26352F]">No requests in this view</p>
              <p className="text-xs text-[#58685F] mt-1">Share your HealNari booking link to receive new patient inquiries.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#F0EFE9]">
              {filtered.map((r) => {
                const st = r.status || 'New';
                const isOpen = OPEN_STAGES.has(st);
                return (
                  <div
                    key={r.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 hover:bg-[#FCFBF8] transition-colors"
                  >
                    <div className="space-y-1.5 w-full lg:w-auto min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#26352F] text-sm">{r.name}</span>
                        <span className="text-xs text-[#58685F]">
                          ({r.age ? `${r.age} yrs` : 'Age not provided'})
                        </span>
                        <span className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${STATUS_STYLE[st] || STATUS_STYLE.New}`}>
                          {st === 'New' ? 'Pending Review' : st}
                        </span>
                        {r.priority === 'High' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FBF0F0] text-[#9E3A38] border border-[#ECCACA]">
                            <AlertCircle className="w-3 h-3" /> High Priority
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#58685F]">
                        <span className="inline-flex items-center gap-1">
                          <Mail className="w-3 h-3" /> {r.email || '—'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" /> {r.mobile}
                        </span>
                      </div>

                      <p className="text-xs text-[#244C40] font-semibold pt-0.5">
                        {r.concern || 'General consultation inquiry'}
                      </p>

                      {r.internal_notes && (
                        <p className="text-[11px] text-[#58685F] bg-[#F6F4EC] border border-[#E5E9E3] rounded-lg px-2.5 py-1.5 max-w-xl">
                          Care Team Note: {r.internal_notes}
                        </p>
                      )}

                      <p className="text-[11px] text-[#58685F]">
                        Preferred: <strong className="text-[#26352F]">{r.preferred_date || 'Flexible'} {r.preferred_time || ''}</strong> •
                        Received {r.created_at ? new Date(r.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                      </p>
                    </div>

                    {isOpen ? (
                      <div className="flex flex-wrap gap-2 w-full lg:w-auto shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-[#E5E9E3]">
                        <button
                          type="button"
                          onClick={() => setDeclineTarget(r)}
                          disabled={approvingId === r.id || declining}
                          className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3.5 py-2.5 rounded-xl border border-[#E5E9E3] text-[#58685F] hover:bg-[#FBF0F0] hover:text-[#9E3A38] hover:border-[#ECCACA] disabled:opacity-50 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" /> Decline
                        </button>
                        <button
                          type="button"
                          onClick={() => openRescheduleApprove(r)}
                          disabled={approvingId === r.id || declining}
                          className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3.5 py-2.5 rounded-xl border border-[#C8D9CE] bg-[#EBF1EE] text-[#244C40] hover:bg-[#DCE7E1] disabled:opacity-50 transition-colors"
                        >
                          <Calendar className="w-3.5 h-3.5" /> Pick Slot
                        </button>
                        <button
                          type="button"
                          onClick={() => approve(r.id)}
                          disabled={approvingId === r.id || declining}
                          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-4 py-2.5 rounded-xl bg-[#244C40] hover:bg-[#1B3B31] disabled:opacity-60 text-white transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {approvingId === r.id ? 'Approving…' : (r.patient_id ? 'Approve' : 'Approve & Onboard')}
                        </button>
                      </div>
                    ) : st === 'Converted' ? (
                      <div className="flex items-center gap-2 w-full lg:w-auto shrink-0 pt-2 lg:pt-0">
                        <button
                          type="button"
                          onClick={() => navigate('/doctor-dashboard/appointments')}
                          className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3.5 py-2.5 rounded-xl bg-[#EBF1EE] text-[#244C40] border border-[#C8D9CE] hover:bg-[#DCE7E1] transition-colors"
                        >
                          <Calendar className="w-3.5 h-3.5" /> View in Appointments
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Adjust Date/Time & Approve Modal */}
      <Modal
        isOpen={Boolean(scheduleTarget)}
        onClose={() => setScheduleTarget(null)}
        title={scheduleTarget ? `Schedule & Approve — ${scheduleTarget.name}` : 'Schedule Consultation'}
        size="md"
      >
        {scheduleTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              approve(scheduleTarget.id, {
                scheduledDate: overrideDate || undefined,
                scheduledTime: overrideTime || undefined,
              });
            }}
            className="space-y-4"
          >
            <p className="text-xs text-[#58685F]">
              Confirm or adjust the consultation slot before sending the patient booking &amp; payment link.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Consultation Date</label>
                <input
                  type="date"
                  min={todayLocalStr()}
                  required
                  value={overrideDate}
                  onChange={(e) => setOverrideDate(e.target.value)}
                  className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs text-[#26352F] outline-none focus:border-[#244C40]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Time Slot (HH:MM AM/PM)</label>
                <input
                  type="text"
                  required
                  value={overrideTime}
                  onChange={(e) => setOverrideTime(e.target.value)}
                  placeholder="10:00 AM"
                  className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs text-[#26352F] outline-none focus:border-[#244C40]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setScheduleTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E5E9E3] text-xs font-semibold text-[#58685F]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={approvingId === scheduleTarget.id}
                className="px-4 py-2 rounded-xl bg-[#244C40] hover:bg-[#1B3B31] text-white text-xs font-semibold"
              >
                {approvingId === scheduleTarget.id ? 'Approving...' : 'Confirm Slot & Approve'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Decline Reason Modal */}
      <Modal
        isOpen={Boolean(declineTarget)}
        onClose={() => setDeclineTarget(null)}
        title={declineTarget ? `Decline Request — ${declineTarget.name}` : 'Decline Request'}
        size="md"
      >
        {declineTarget && (
          <form onSubmit={decline} className="space-y-4">
            <p className="text-xs text-[#58685F]">
              The visitor will receive a polite email letting them know this slot is unavailable and guiding them to pick another specialist or time.
            </p>
            <div>
              <label className="block text-[11px] font-semibold text-[#58685F] mb-1">Internal Note / Reason (Optional)</label>
              <input
                type="text"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                placeholder="e.g. Slot full / outside specialty scope"
                className="w-full rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] px-3 py-2 text-xs text-[#26352F] outline-none focus:border-[#244C40]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeclineTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E5E9E3] text-xs font-semibold text-[#58685F]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={declining}
                className="px-4 py-2 rounded-xl bg-[#9E3A38] hover:bg-[#822E2C] text-white text-xs font-semibold"
              >
                {declining ? 'Declining...' : 'Decline Request'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export default DoctorPatientRequests;
