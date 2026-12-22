import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, Search, Users, Ban, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.js';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { useAdminAccess } from '../../context/AdminAccessContext.jsx';

export default function AdminStaffOversight() {
  const toast = useToast();
  const { can } = useAdminAccess();
  const canManage = can('staff_oversight', 'manage');

  const [data, setData] = useState({ memberships: [], securityEvents: [], summary: {} });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');

  const [suspendTarget, setSuspendTarget] = useState(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadOversight = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'All') qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiFetch(`/admin/staff-oversight?${qs.toString()}`);
      setData(res || { memberships: [], securityEvents: [], summary: {} });
    } catch {
      toast('Failed to load clinic staff oversight data', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, toast]);

  useEffect(() => {
    loadOversight();
  }, [loadOversight]);

  const handleEmergencySuspend = async () => {
    if (!suspendTarget || suspendReason.trim().length < 10) {
      toast('Please provide at least 10 characters explaining the security suspension.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/admin/staff-oversight/${suspendTarget.id}/suspend`, {
        method: 'PUT',
        body: { reason: suspendReason.trim() },
      });
      toast(`${suspendTarget.name} suspended and doctor notified`, 'success');
      setSuspendTarget(null);
      setSuspendReason('');
      loadOversight();
    } catch (e) {
      toast(e?.message || 'Suspension failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const s = data.summary || {};

  return (
    <div className="space-y-6">
      <div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#244C40] bg-[#E5E9E3] px-2.5 py-1 rounded-full mb-2">
          <ShieldAlert className="w-3.5 h-3.5" /> Clinic Security Governance
        </span>
        <h1 className="text-2xl font-bold text-[#26352F] font-['Plus_Jakarta_Sans']">
          Doctor-Owned Staff Oversight
        </h1>
        <p className="text-sm text-[#58685F]">
          Read-only visibility into clinic staff memberships, RBAC authorization warnings, and emergency account suspension. Clinic clinical permissions stay controlled by each owning doctor.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Clinic Staff', value: s.totalMemberships ?? 0 },
          { label: 'Active Accounts', value: s.activeMemberships ?? 0 },
          { label: 'Suspended Accounts', value: s.suspendedMemberships ?? 0 },
          { label: 'Unauthorized Access Alerts', value: s.unauthorizedAttemptCount ?? 0, warn: (s.unauthorizedAttemptCount ?? 0) > 0 },
        ].map((card) => (
          <div key={card.label} className="bg-white rounded-2xl border border-[#E5E9E3] p-4">
            <p className="text-xs font-medium text-[#58685F]">{card.label}</p>
            <p className={`text-2xl font-bold mt-1 ${card.warn ? 'text-rose-600' : 'text-[#26352F]'}`}>
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#E5E9E3] p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#58685F] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff name, email, employee code, or doctor..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E5E9E3] text-xs text-[#26352F]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="border border-[#E5E9E3] rounded-xl px-3 py-2 text-xs text-[#26352F]"
        >
          <option value="All">All Statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {/* Staff Memberships */}
      <div className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E5E9E3] flex items-center gap-2">
          <Users className="w-4 h-4 text-[#244C40]" />
          <h2 className="text-sm font-bold text-[#26352F]">Clinic Staff Registry ({data.memberships?.length || 0})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F6F4EC] text-[#58685F] uppercase text-[10px] tracking-wider border-b border-[#E5E9E3]">
              <tr>
                <th className="py-3 px-4 font-bold">Staff Member</th>
                <th className="py-3 px-4 font-bold">Owning Doctor / Clinic</th>
                <th className="py-3 px-4 font-bold">Role</th>
                <th className="py-3 px-4 font-bold">Invite Status</th>
                <th className="py-3 px-4 font-bold">Account</th>
                <th className="py-3 px-4 font-bold text-right">Security Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9E3]">
              {loading ? (
                <tr><td colSpan={6} className="py-10 text-center text-[#58685F]">Loading staff memberships...</td></tr>
              ) : (data.memberships || []).length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-[#58685F]">No clinic staff memberships found.</td></tr>
              ) : (
                data.memberships.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F6F4EC]/40">
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-[#26352F]">{m.name}</p>
                      <p className="text-[11px] text-[#58685F]">{m.email} • {m.employee_code || 'STAFF'}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-medium text-[#26352F]">{m.doctorName}</p>
                      <p className="text-[11px] text-[#58685F]">{m.clinicName || m.doctorSpecialty || 'Private Practice'}</p>
                    </td>
                    <td className="py-3.5 px-4 capitalize font-medium text-[#26352F]">
                      {m.role_key || m.role || 'Staff'}
                    </td>
                    <td className="py-3.5 px-4 capitalize text-[#58685F]">{m.invitation_status || 'active'}</td>
                    <td className="py-3.5 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                        m.status === 'suspended'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}>
                        {m.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {canManage && m.status !== 'suspended' ? (
                        <button
                          onClick={() => { setSuspendTarget(m); setSuspendReason(''); }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold text-[11px]"
                        >
                          <Ban className="w-3 h-3" /> Emergency Suspend
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#58685F]">Read-Only</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Security Events Feed */}
      <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5">
        <h2 className="text-sm font-bold text-[#26352F] mb-3">Recent Staff Security & RBAC Events</h2>
        {(data.securityEvents || []).length === 0 ? (
          <p className="text-xs text-[#58685F]">No unauthorized access attempts or emergency suspensions recorded.</p>
        ) : (
          <div className="space-y-2">
            {data.securityEvents.slice(0, 20).map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#F6F4EC] rounded-xl px-3.5 py-2.5 border border-[#E5E9E3]">
                <div>
                  <span className="font-bold text-[#244C40]">{ev.action}</span>
                  <span className="text-[#58685F] ml-2">module: {ev.module || 'general'}</span>
                </div>
                <span className="text-[11px] text-[#58685F]">{new Date(ev.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {suspendTarget && (
        <Modal
          isOpen={Boolean(suspendTarget)}
          onClose={() => setSuspendTarget(null)}
          title="Emergency Staff Security Suspension"
          size="md"
        >
          <div className="space-y-4">
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 flex gap-2.5 text-xs text-rose-800">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Suspending <strong>{suspendTarget.name}</strong> revokes clinic staff access immediately and alerts <strong>{suspendTarget.doctorName}</strong>. Use only for security incidents or abuse.
              </span>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#26352F] mb-1">Security Justification (min 10 chars)</label>
              <textarea
                rows={3}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Describe compromised credentials, repeated unauthorized PHI access attempts, or abuse..."
                className="w-full border border-[#E5E9E3] rounded-xl px-3 py-2 text-sm text-[#26352F]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setSuspendTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#E5E9E3] text-xs font-semibold text-[#58685F]"
              >
                Cancel
              </button>
              <button
                onClick={handleEmergencySuspend}
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-60"
              >
                {submitting ? 'Suspending...' : 'Confirm Security Suspension'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
