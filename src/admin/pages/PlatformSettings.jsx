import React, { useEffect, useState } from 'react';
import { Settings, Shield, Save, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.js';
import { useToast } from '../../components/Toast.jsx';
import { useAdminAccess } from '../../context/AdminAccessContext.jsx';

export default function AdminPlatformSettings() {
  const toast = useToast();
  const { can } = useAdminAccess();
  const canManage = can('settings', 'manage');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    supportEmail: 'support@healnari.app',
    supportPhone: '',
    defaultCurrency: 'INR',
    defaultTimezone: 'Asia/Kolkata',
    rescheduleCutoffHours: 8,
    refundWindowHours: 24,
    allowWalkInQueue: true,
    maintenanceMode: false,
    platformCommissionRate: 10,
    featureFlags: {
      aiHubEnabled: true,
      videoConsultationsEnabled: true,
      staffPortalEnabled: true,
    },
  });

  const loadPolicies = async () => {
    setLoading(true);
    try {
      const data = await apiFetch('/admin/settings/policies');
      if (data) setForm((prev) => ({ ...prev, ...data, featureFlags: { ...prev.featureFlags, ...(data.featureFlags || {}) } }));
    } catch {
      toast('Failed to load platform policies', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPolicies();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await apiFetch('/admin/settings/policies', {
        method: 'PUT',
        body: form,
      });
      setForm((prev) => ({ ...prev, ...updated }));
      toast('Platform policies updated and logged to audit trail.', 'success');
    } catch (err) {
      toast(err?.message || 'Failed saving platform policies', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#244C40] bg-[#E5E9E3] px-2.5 py-1 rounded-full mb-2">
            <Settings className="w-3.5 h-3.5" /> Governance & Policies
          </span>
          <h1 className="text-2xl font-bold text-[#26352F] font-['Plus_Jakarta_Sans']">
            Platform Settings
          </h1>
          <p className="text-sm text-[#58685F]">
            Centralized operational defaults, patient reschedule rules, commission reference, and non-secret feature flags.
          </p>
        </div>
        <button
          onClick={loadPolicies}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5E9E3] bg-white text-xs font-semibold text-[#26352F]"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Reload
        </button>
      </div>

      <div className="bg-[#F6F4EC] border border-[#E5E9E3] rounded-2xl p-4 flex gap-3 text-xs text-[#26352F]">
        <Shield className="w-4 h-4 text-[#244C40] shrink-0 mt-0.5" />
        <span>
          <strong>Security Isolation:</strong> Payment gateway credentials, SMTP passwords, encryption secrets, and Supabase keys are environment-managed only and are never displayed or edited here.
        </span>
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-[#E5E9E3] p-6 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-bold text-[#26352F] mb-1.5">Support Email</label>
            <input
              type="email"
              disabled={!canManage}
              value={form.supportEmail}
              onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
              className="w-full border border-[#E5E9E3] rounded-xl px-3.5 py-2.5 text-sm text-[#26352F]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#26352F] mb-1.5">Support Phone</label>
            <input
              type="text"
              disabled={!canManage}
              value={form.supportPhone || ''}
              onChange={(e) => setForm({ ...form, supportPhone: e.target.value })}
              placeholder="+91 ..."
              className="w-full border border-[#E5E9E3] rounded-xl px-3.5 py-2.5 text-sm text-[#26352F]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#26352F] mb-1.5">Default Reporting Currency</label>
            <select
              disabled={!canManage}
              value={form.defaultCurrency}
              onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value })}
              className="w-full border border-[#E5E9E3] rounded-xl px-3.5 py-2.5 text-sm text-[#26352F] bg-white"
            >
              <option value="INR">INR (Indian Rupee)</option>
              <option value="USD">USD (US Dollar)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#26352F] mb-1.5">Default Platform Timezone</label>
            <input
              type="text"
              disabled={!canManage}
              value={form.defaultTimezone}
              onChange={(e) => setForm({ ...form, defaultTimezone: e.target.value })}
              className="w-full border border-[#E5E9E3] rounded-xl px-3.5 py-2.5 text-sm text-[#26352F]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#26352F] mb-1.5">Patient Reschedule Cutoff (Hours)</label>
            <input
              type="number"
              min={0}
              max={72}
              disabled={!canManage}
              value={form.rescheduleCutoffHours}
              onChange={(e) => setForm({ ...form, rescheduleCutoffHours: Number(e.target.value) })}
              className="w-full border border-[#E5E9E3] rounded-xl px-3.5 py-2.5 text-sm text-[#26352F]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-[#26352F] mb-1.5">Platform Take Rate / Commission (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              step="0.5"
              disabled={!canManage}
              value={form.platformCommissionRate}
              onChange={(e) => setForm({ ...form, platformCommissionRate: Number(e.target.value) })}
              className="w-full border border-[#E5E9E3] rounded-xl px-3.5 py-2.5 text-sm text-[#26352F]"
            />
            <p className="text-[11px] text-[#58685F] mt-1">Applies prospectively from update timestamp; settled transactions are untouched.</p>
          </div>
        </div>

        <div className="border-t border-[#E5E9E3] pt-5 space-y-3">
          <h2 className="text-sm font-bold text-[#26352F]">Operational Switches & Feature Flags</h2>
          {[
            { key: 'allowWalkInQueue', label: 'Enable In-Clinic Walk-In Token Queue', type: 'root' },
            { key: 'maintenanceMode', label: 'Platform Maintenance Banner Mode', type: 'root' },
            { key: 'aiHubEnabled', label: 'Enable AI Product & Insights Hub', type: 'flag' },
            { key: 'videoConsultationsEnabled', label: 'Enable WebRTC Online Video Consultations', type: 'flag' },
            { key: 'staffPortalEnabled', label: 'Enable Doctor-Owned Clinic Staff Portal', type: 'flag' },
          ].map((item) => {
            const checked = item.type === 'root' ? Boolean(form[item.key]) : Boolean(form.featureFlags?.[item.key]);
            return (
              <label key={item.key} className="flex items-center justify-between p-3 rounded-xl border border-[#E5E9E3] bg-[#F6F4EC]/40 cursor-pointer">
                <span className="text-xs font-semibold text-[#26352F]">{item.label}</span>
                <input
                  type="checkbox"
                  disabled={!canManage}
                  checked={checked}
                  onChange={(e) => {
                    if (item.type === 'root') setForm({ ...form, [item.key]: e.target.checked });
                    else setForm({ ...form, featureFlags: { ...form.featureFlags, [item.key]: e.target.checked } });
                  }}
                  className="w-4 h-4 accent-[#244C40]"
                />
              </label>
            );
          })}
        </div>

        {canManage && (
          <div className="flex justify-end border-t border-[#E5E9E3] pt-4">
            <button
              type="submit"
              disabled={saving || loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#244C40] text-white text-xs font-semibold hover:bg-[#1b3a30] disabled:opacity-60"
            >
              <Save className="w-4 h-4" /> {saving ? 'Saving Policies...' : 'Save Platform Settings'}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
