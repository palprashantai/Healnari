import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, KeyRound, Edit3 } from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.js';
import { ADMIN_ROLE_TEMPLATES } from '../../lib/adminRbac.js';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { useAdminAccess } from '../../context/AdminAccessContext.jsx';

export default function AdminTeamRoles() {
  const toast = useToast();
  const { access, can, refreshAccess } = useAdminAccess();
  const canManage = can('admin_roles', 'manage');

  const [admins, setAdmins] = useState([]);
  const [templates, setTemplates] = useState(ADMIN_ROLE_TEMPLATES);
  const [loading, setLoading] = useState(true);

  const [editing, setEditing] = useState(null);
  const [roleKey, setRoleKey] = useState('support_admin');
  const [isActive, setIsActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadAdmins = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/admin/admins');
      setAdmins(res?.admins || []);
      if (res?.roleTemplates) setTemplates(res.roleTemplates);
    } catch (e) {
      toast(e?.message || 'Failed loading platform administrators', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAdmins();
  }, [loadAdmins]);

  const handleSaveRole = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await apiFetch(`/admin/admins/${editing.id}/role`, {
        method: 'PUT',
        body: { roleKey, isActive, notes },
      });
      toast(`Updated role for ${editing.fullName}`, 'success');
      setEditing(null);
      await loadAdmins();
      refreshAccess();
    } catch (e) {
      toast(e?.message || 'Role assignment failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#244C40] bg-[#E5E9E3] px-2.5 py-1 rounded-full mb-2">
          <ShieldCheck className="w-3.5 h-3.5" /> 7-Role Platform RBAC
        </span>
        <h1 className="text-2xl font-bold text-[#26352F] font-['Plus_Jakarta_Sans']">
          Admin Team & Access Roles
        </h1>
        <p className="text-sm text-[#58685F]">
          Configure least-privilege access across Super Admin, Operations, Verification, Finance, Support, Content, and Technical administrators.
        </p>
      </div>

      {/* Role Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {Object.entries(templates).map(([key, tpl]) => (
          <div key={key} className="bg-white rounded-2xl border border-[#E5E9E3] p-4">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-bold text-[#244C40]">{tpl.name || tpl.label}</span>
              <KeyRound className="w-3.5 h-3.5 text-[#789985]" />
            </div>
            <p className="text-xs text-[#58685F] leading-relaxed">{tpl.description}</p>
          </div>
        ))}
      </div>

      {/* Admin Accounts Table */}
      <div className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E5E9E3]">
          <h2 className="text-sm font-bold text-[#26352F]">Platform Administrators ({admins.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F6F4EC] text-[#58685F] uppercase text-[10px] tracking-wider border-b border-[#E5E9E3]">
              <tr>
                <th className="py-3 px-4 font-bold">Administrator</th>
                <th className="py-3 px-4 font-bold">Assigned Role</th>
                <th className="py-3 px-4 font-bold">RBAC Status</th>
                <th className="py-3 px-4 font-bold">Permitted Modules</th>
                <th className="py-3 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E9E3]">
              {loading ? (
                <tr><td colSpan={5} className="py-10 text-center text-[#58685F]">Loading administrators...</td></tr>
              ) : admins.map((a) => {
                const enabledMods = Object.entries(a.permissionsMap || a.permissions || {})
                  .filter(([, acts]) => Array.isArray(acts) ? acts.length > 0 : Boolean(acts?.view || acts?.manage || acts?.approve || acts?.export))
                  .map(([mod]) => mod);
                return (
                  <tr key={a.id} className="hover:bg-[#F6F4EC]/40">
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-[#26352F]">{a.fullName}</p>
                      <p className="text-[11px] text-[#58685F]">{a.email}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#E5E9E3] text-[#244C40]">
                        {a.roleName}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        a.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                      }`}>
                        {a.isActive ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[11px] text-[#58685F] max-w-xs truncate" title={enabledMods.join(', ')}>
                      {enabledMods.length} modules ({enabledMods.slice(0, 4).join(', ')}{enabledMods.length > 4 ? '...' : ''})
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {canManage ? (
                        <button
                          onClick={() => {
                            setEditing(a);
                            setRoleKey(a.roleKey);
                            setIsActive(a.isActive);
                            setNotes(a.notes || '');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E5E9E3] text-[#26352F] hover:border-[#244C40] font-semibold text-[11px]"
                        >
                          <Edit3 className="w-3 h-3" /> Edit Role
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#58685F]">Read-Only</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <Modal isOpen={Boolean(editing)} onClose={() => setEditing(null)} title={`Edit Role — ${editing.fullName}`} size="md">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#26352F] mb-1">Admin Role Template</label>
              <select
                value={roleKey}
                onChange={(e) => setRoleKey(e.target.value)}
                className="w-full border border-[#E5E9E3] rounded-xl px-3 py-2.5 text-sm text-[#26352F]"
              >
                {Object.entries(templates).map(([key, tpl]) => (
                  <option
                    key={key}
                    value={key}
                    disabled={key === 'super_admin' && !access.isSuperAdmin}
                  >
                    {tpl.name || tpl.label}{key === 'super_admin' && !access.isSuperAdmin ? ' (Super Admin Only)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center justify-between p-3 rounded-xl border border-[#E5E9E3] bg-[#F6F4EC]/50 cursor-pointer">
              <span className="text-xs font-semibold text-[#26352F]">Administrator Access Active</span>
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="w-4 h-4 accent-[#244C40]" />
            </label>
            <div>
              <label className="block text-xs font-bold text-[#26352F] mb-1">Assignment Notes</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Reason for role assignment..."
                className="w-full border border-[#E5E9E3] rounded-xl px-3 py-2 text-sm text-[#26352F]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setEditing(null)} className="px-4 py-2 rounded-xl border border-[#E5E9E3] text-xs font-semibold text-[#58685F]">
                Cancel
              </button>
              <button
                onClick={handleSaveRole}
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-[#244C40] text-white text-xs font-semibold hover:bg-[#1b3a30] disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Role Assignment'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
