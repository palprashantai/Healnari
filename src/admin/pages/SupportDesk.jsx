import React, { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, Search, MessageSquare, Lock, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.js';
import { useToast } from '../../components/Toast.jsx';
import { useAdminAccess } from '../../context/AdminAccessContext.jsx';

const TICKET_STATUSES = ['Open', 'In Progress', 'Waiting for User', 'Escalated', 'Resolved', 'Closed'];
const PRIORITY_STYLE = {
  Critical: 'bg-rose-100 text-rose-800 border-rose-200',
  High: 'bg-amber-50 text-amber-800 border-amber-200',
  Medium: 'bg-[#E5E9E3] text-[#244C40] border-[#789985]/30',
  Low: 'bg-slate-100 text-slate-600 border-slate-200',
};

export default function AdminSupportDesk() {
  const toast = useToast();
  const { can } = useAdminAccess();
  const canManage = can('support', 'manage');

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);

  const [statusFilter, setStatusFilter] = useState('All');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [search, setSearch] = useState('');

  const [internalNote, setInternalNote] = useState('');
  const [replyMessage, setReplyMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'All') qs.set('status', statusFilter);
      if (priorityFilter !== 'All') qs.set('priority', priorityFilter);
      if (search.trim()) qs.set('search', search.trim());
      const rows = await apiFetch(`/admin/tickets?${qs.toString()}`);
      const list = Array.isArray(rows) ? rows : [];
      setTickets(list);
      setSelected((prev) => (prev ? list.find((t) => t.id === prev.id) || list[0] || null : list[0] || null));
    } catch {
      toast('Failed to load support tickets', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, search, toast]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const updateSelected = async (patch, successMsg = 'Ticket updated') => {
    if (!selected) return;
    setSaving(true);
    try {
      const updated = await apiFetch(`/admin/tickets/${selected.id}`, {
        method: 'PUT',
        body: patch,
      });
      toast(successMsg, 'success');
      setInternalNote('');
      setReplyMessage('');
      setTickets((prev) => prev.map((t) => (t.id === selected.id ? updated : t)));
      setSelected(updated);
    } catch (e) {
      toast(e?.message || 'Could not update ticket', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#244C40] bg-[#E5E9E3] px-2.5 py-1 rounded-full mb-2">
            <LifeBuoy className="w-3.5 h-3.5" /> Support & Disputes
          </span>
          <h1 className="text-2xl font-bold text-[#26352F] font-['Plus_Jakarta_Sans']">
            Support & Disputes Desk
          </h1>
          <p className="text-sm text-[#58685F]">
            Manage patient, doctor, and clinic staff inquiries, internal triage notes, escalations, and audited replies.
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#58685F] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ticket subject, code, user..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5E9E3] text-xs text-[#26352F]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="border border-[#E5E9E3] rounded-xl px-3 py-2 text-xs text-[#26352F]"
        >
          <option value="All">All Statuses</option>
          {TICKET_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="border border-[#E5E9E3] rounded-xl px-3 py-2 text-xs text-[#26352F]"
        >
          <option value="All">All Priorities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
      </div>

      {/* Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Ticket List */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E5E9E3] divide-y divide-[#E5E9E3] max-h-[680px] overflow-y-auto">
          {loading ? (
            <p className="p-8 text-center text-xs text-[#58685F]">Loading tickets...</p>
          ) : tickets.length === 0 ? (
            <p className="p-8 text-center text-xs text-[#58685F]">No support tickets match these filters.</p>
          ) : (
            tickets.map((t) => {
              const active = selected?.id === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setSelected(t)}
                  className={`w-full text-left p-4 transition-colors ${active ? 'bg-[#F6F4EC]' : 'hover:bg-[#F6F4EC]/50'}`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] font-mono text-[#58685F]">
                      {t.ticket_code || `TCK-${t.id}`} • {t.user_role || 'user'}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${PRIORITY_STYLE[t.priority] || PRIORITY_STYLE.Medium}`}>
                      {t.priority || 'Medium'}
                    </span>
                  </div>
                  <p className="font-semibold text-sm text-[#26352F] line-clamp-1">{t.subject}</p>
                  <div className="flex items-center justify-between mt-2 text-[11px] text-[#58685F]">
                    <span>{t.user_name || 'User'}</span>
                    <span className="font-semibold text-[#244C40]">{t.status}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Ticket Detail */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-5">
          {!selected ? (
            <div className="py-20 text-center text-xs text-[#58685F]">
              Select a ticket from the queue to inspect details and respond.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E9E3] pb-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-[#58685F] mb-1">
                    <span className="font-mono font-bold text-[#244C40]">{selected.ticket_code || `TCK-${selected.id}`}</span>
                    <span>•</span>
                    <span>{selected.category || 'General'}</span>
                    <span>•</span>
                    <span>{new Date(selected.created_at).toLocaleString()}</span>
                  </div>
                  <h2 className="text-lg font-bold text-[#26352F]">{selected.subject}</h2>
                  <p className="text-xs text-[#58685F] mt-1">
                    Raised by <strong>{selected.user_name || 'User'}</strong> ({selected.user_role}) {selected.user_email ? `• ${selected.user_email}` : ''}
                  </p>
                </div>

                {canManage && (
                  <div className="flex items-center gap-2">
                    <select
                      value={selected.status}
                      disabled={saving}
                      onChange={(e) => updateSelected({ status: e.target.value }, `Status set to ${e.target.value}`)}
                      className="border border-[#E5E9E3] rounded-xl px-3 py-1.5 text-xs font-semibold text-[#26352F]"
                    >
                      {TICKET_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <select
                      value={selected.priority || 'Medium'}
                      disabled={saving}
                      onChange={(e) => updateSelected({ priority: e.target.value }, `Priority updated`)}
                      className="border border-[#E5E9E3] rounded-xl px-3 py-1.5 text-xs font-semibold text-[#26352F]"
                    >
                      {['Low', 'Medium', 'High', 'Critical'].map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="bg-[#F6F4EC] rounded-xl p-4 border border-[#E5E9E3]">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#58685F] mb-1">Issue Description</p>
                <p className="text-sm text-[#26352F] whitespace-pre-line">{selected.issue || 'No description provided.'}</p>
              </div>

              {/* Conversation Replies */}
              <div>
                <p className="text-xs font-bold text-[#26352F] flex items-center gap-1.5 mb-2">
                  <MessageSquare className="w-3.5 h-3.5 text-[#244C40]" /> User-Visible Responses ({Array.isArray(selected.replies) ? selected.replies.length : 0})
                </p>
                <div className="space-y-2 max-h-40 overflow-y-auto mb-3">
                  {(selected.replies || []).map((r) => (
                    <div key={r.id || r.createdAt} className="bg-emerald-50/50 border border-[#E5E9E3] rounded-xl p-3 text-xs">
                      <div className="flex justify-between text-[11px] text-[#58685F] mb-1">
                        <strong className="text-[#244C40]">{r.senderName || 'Support Team'}</strong>
                        <span>{new Date(r.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="text-[#26352F]">{r.message}</p>
                    </div>
                  ))}
                </div>
                {canManage && (
                  <div className="flex gap-2">
                    <input
                      value={replyMessage}
                      onChange={(e) => setReplyMessage(e.target.value)}
                      placeholder="Write reply to user (sends notification + email)..."
                      className="flex-1 border border-[#E5E9E3] rounded-xl px-3 py-2 text-xs text-[#26352F]"
                    />
                    <button
                      onClick={() => updateSelected({ replyMessage }, 'Reply sent to user')}
                      disabled={saving || !replyMessage.trim()}
                      className="px-4 py-2 rounded-xl bg-[#244C40] text-white text-xs font-semibold disabled:opacity-50"
                    >
                      Send Reply
                    </button>
                  </div>
                )}
              </div>

              {/* Internal Admin Notes */}
              <div className="border-t border-[#E5E9E3] pt-4">
                <p className="text-xs font-bold text-[#26352F] flex items-center gap-1.5 mb-2">
                  <Lock className="w-3.5 h-3.5 text-[#58685F]" /> Internal Team Notes (Never shown to user)
                </p>
                <div className="space-y-2 max-h-32 overflow-y-auto mb-3">
                  {(selected.internal_notes || []).map((n) => (
                    <div key={n.id || n.createdAt} className="bg-amber-50/60 border border-amber-200/60 rounded-xl p-2.5 text-xs">
                      <div className="flex justify-between text-[10px] text-amber-900/70 mb-0.5">
                        <strong>{n.authorName || 'Admin'}</strong>
                        <span>{new Date(n.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="text-[#26352F]">{n.note}</p>
                    </div>
                  ))}
                </div>
                {canManage && (
                  <div className="flex gap-2">
                    <input
                      value={internalNote}
                      onChange={(e) => setInternalNote(e.target.value)}
                      placeholder="Add internal triage note..."
                      className="flex-1 border border-[#E5E9E3] rounded-xl px-3 py-2 text-xs text-[#26352F]"
                    />
                    <button
                      onClick={() => updateSelected({ internalNote }, 'Internal note saved')}
                      disabled={saving || !internalNote.trim()}
                      className="px-4 py-2 rounded-xl border border-[#244C40] text-[#244C40] text-xs font-semibold disabled:opacity-50"
                    >
                      Add Note
                    </button>
                  </div>
                )}
              </div>

              {canManage && (
                <div className="flex justify-end gap-2 border-t border-[#E5E9E3] pt-4">
                  <button
                    onClick={() => updateSelected({ status: 'Escalated' }, 'Ticket escalated')}
                    disabled={saving || selected.status === 'Escalated'}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-200 text-rose-700 text-xs font-semibold hover:bg-rose-50 disabled:opacity-50"
                  >
                    <AlertCircle className="w-3.5 h-3.5" /> Escalate
                  </button>
                  <button
                    onClick={() => updateSelected({ status: 'Resolved' }, 'Ticket marked resolved')}
                    disabled={saving || selected.status === 'Resolved'}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#244C40] text-white text-xs font-semibold hover:bg-[#1b3a30] disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Mark Resolved
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
