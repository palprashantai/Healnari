import React, { useState } from 'react';
import { Check, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { Modal } from '../../../components/Modal.jsx';
import {
  BLOCKED_STAFF_ACTIONS,
  RBAC_ACTIONS,
  RBAC_MODULES,
  ROLE_TEMPLATES,
} from '../../../lib/staffRbac.js';

export function RolePermissionsPanel({
  roles = [],
  memberships = [],
  canManageAccess,
  onCreateRole,
  onUpdateRole,
  onDeleteRole,
  onUpdateMembership,
}) {
  const [selectedRoleKey, setSelectedRoleKey] = useState('receptionist');
  const [createOpen, setCreateOpen] = useState(false);
  const [customForm, setCustomForm] = useState({
    name: '',
    description: '',
    permissionsMap: {},
  });
  const [busy, setBusy] = useState(false);

  const selectedCustom = roles.find((r) => r.id === selectedRoleKey && !r.is_system);
  const activeTemplate = selectedCustom
    ? {
        name: selectedCustom.name,
        description: selectedCustom.description,
        dataScope: selectedCustom.data_scope || 'Custom Clinic Scope',
        permissionsMap: selectedCustom.permissions_map || {},
        restrictions: selectedCustom.restrictions || [],
        isCustom: true,
        id: selectedCustom.id,
      }
    : {
        ...(ROLE_TEMPLATES[selectedRoleKey] || ROLE_TEMPLATES.receptionist),
        isCustom: false,
      };

  const toggleCustomPerm = (modKey, actKey) => {
    if (BLOCKED_STAFF_ACTIONS[modKey]?.has(actKey)) return;
    setCustomForm((p) => {
      const prev = p.permissionsMap[modKey] || [];
      const next = prev.includes(actKey) ? prev.filter((a) => a !== actKey) : [...prev, actKey];
      const nextMap = { ...p.permissionsMap };
      if (next.length) nextMap[modKey] = next;
      else delete nextMap[modKey];
      return { ...p, permissionsMap: nextMap };
    });
  };

  const toggleExistingCustomPerm = async (modKey, actKey) => {
    if (!selectedCustom || BLOCKED_STAFF_ACTIONS[modKey]?.has(actKey)) return;
    const prevMap = selectedCustom.permissions_map || {};
    const prev = prevMap[modKey] || [];
    const next = prev.includes(actKey) ? prev.filter((a) => a !== actKey) : [...prev, actKey];
    const nextMap = { ...prevMap };
    if (next.length) nextMap[modKey] = next;
    else delete nextMap[modKey];
    await onUpdateRole(selectedCustom.id, { permissionsMap: nextMap });
  };

  const submitCustomRole = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await onCreateRole(customForm);
      if (created?.id) setSelectedRoleKey(created.id);
      setCustomForm({ name: '', description: '', permissionsMap: {} });
      setCreateOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-[#26352F]">Role Templates &amp; Custom RBAC</h3>
          <p className="text-xs text-[#58685F]">
            Review the 22-module × 8-action hospital RBAC matrix or create custom least-privilege clinic roles.
          </p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          disabled={!canManageAccess}
          className="btn-primary text-xs disabled:opacity-50"
        >
          <Plus className="w-4 h-4" /> Create Custom Role
        </button>
      </div>

      {/* Role Pill Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {Object.values(ROLE_TEMPLATES)
          .filter((r) => r.slug !== 'custom')
          .map((tpl) => (
            <button
              key={tpl.slug}
              onClick={() => setSelectedRoleKey(tpl.slug)}
              className={`text-left p-4 rounded-2xl border transition-all ${
                selectedRoleKey === tpl.slug
                  ? 'bg-[#EBF1EE] border-[#244C40] ring-1 ring-[#244C40]'
                  : 'bg-[#FCFBF8] border-[#E5E9E3] hover:border-[#C8D9CE]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-sm text-[#26352F]">{tpl.name}</p>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-[#244C40] border border-[#E5E9E3]">Preset</span>
              </div>
              <p className="text-xs text-[#58685F] mt-1">{tpl.description}</p>
            </button>
          ))}

        {roles.filter((r) => !r.is_system).map((cr) => (
          <div
            key={cr.id}
            onClick={() => setSelectedRoleKey(cr.id)}
            className={`cursor-pointer p-4 rounded-2xl border transition-all ${
              selectedRoleKey === cr.id
                ? 'bg-[#EBF1EE] border-[#244C40] ring-1 ring-[#244C40]'
                : 'bg-white border-[#E5E9E3] hover:border-[#C8D9CE]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-sm text-[#244C40]">{cr.name}</p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteRole(cr.id);
                  if (selectedRoleKey === cr.id) setSelectedRoleKey('receptionist');
                }}
                className="text-[#9E3A38] hover:bg-[#FBF0F0] p-1 rounded"
                title="Delete custom role"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs text-[#58685F] mt-1">{cr.description || 'Custom clinic role'}</p>
          </div>
        ))}
      </div>

      {/* Selected Role Details + 14x8 Matrix */}
      <div className="bg-[#FCFBF8] border border-[#E5E9E3] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="font-bold text-base text-[#26352F] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#244C40]" /> {activeTemplate.name}
            </h4>
            <p className="text-xs text-[#58685F] mt-0.5">
              Data Scope: <strong>{activeTemplate.dataScope}</strong>
              {activeTemplate.isCustom ? ' — Click cells below to edit custom permissions live.' : ' — Standard clinic template (customize per staff inside Wizard or create a Custom Role).'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(activeTemplate.restrictions || []).map((r) => (
            <span key={r} className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#FBF2F1] border border-[#EED4D0] text-[#824B45]">
              {r}
            </span>
          ))}
        </div>

        <div className="overflow-x-auto bg-white border border-[#E5E9E3] rounded-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#F6F4EC] border-b border-[#E5E9E3]">
              <tr>
                <th className="px-3.5 py-2.5 font-bold text-[#26352F]">Module</th>
                {RBAC_ACTIONS.map((a) => (
                  <th key={a.key} className="px-2 py-2.5 text-center font-bold text-[#58685F]">{a.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EFE9]">
              {RBAC_MODULES.map((m) => (
                <tr key={m.key}>
                  <td className="px-3.5 py-2 font-semibold text-[#26352F] whitespace-nowrap">
                    {m.label}
                    <span className="block text-[10px] font-normal text-[#58685F]">{m.hint}</span>
                  </td>
                  {RBAC_ACTIONS.map((a) => {
                    const blocked = BLOCKED_STAFF_ACTIONS[m.key]?.has(a.key);
                    const granted = (activeTemplate.permissionsMap?.[m.key] || []).includes(a.key);
                    return (
                      <td key={a.key} className="px-2 py-2 text-center">
                        <button
                          type="button"
                          disabled={!activeTemplate.isCustom || blocked}
                          onClick={() => activeTemplate.isCustom && toggleExistingCustomPerm(m.key, a.key)}
                          className={`w-6 h-6 rounded-md inline-flex items-center justify-center border ${
                            blocked
                              ? 'bg-[#F0EFE9] border-[#E5E9E3] opacity-30'
                              : granted
                                ? 'bg-[#244C40] border-[#244C40] text-white'
                                : 'bg-white border-[#E5E9E3]'
                          }`}
                        >
                          {granted && <Check className="w-3.5 h-3.5" />}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Active Portal Memberships */}
      <div className="space-y-3">
        <h4 className="font-bold text-sm text-[#26352F]">Active Staff Portal Memberships ({memberships.length})</h4>
        {memberships.length === 0 ? (
          <p className="text-xs text-[#58685F] bg-[#FCFBF8] border border-[#E5E9E3] rounded-xl p-4">
            No staff members have accepted an invitation yet.
          </p>
        ) : (
          <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden bg-white">
            {memberships.map((m) => (
              <div key={m.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-sm text-[#26352F]">{m.fullName}</p>
                  <p className="text-xs text-[#58685F]">{m.staff_email} • {m.designation}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    disabled={!m.canManage}
                    value={m.role_key}
                    onChange={(e) => onUpdateMembership(m, { roleKey: e.target.value })}
                    className="crm-input w-auto text-xs h-9"
                  >
                    <option value="receptionist">Receptionist</option>
                    <option value="clinic_manager">Clinic Manager</option>
                    <option value="nurse">Nurse / Clinical Asst.</option>
                    <option value="billing">Billing Executive</option>
                    <option value="patient_coordinator">Patient Coordinator</option>
                    <option value="clinic_assistant">Clinic Assistant</option>
                    <option value="custom">Custom</option>
                  </select>
                  <select
                    disabled={!m.canManage}
                    value={m.status}
                    onChange={(e) => onUpdateMembership(m, { status: e.target.value })}
                    className="crm-input w-auto text-xs h-9"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Suspended / Inactive</option>
                    <option value="revoked">Revoked</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Custom Role Modal */}
      <Modal isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create Custom Role (Starts at Zero Permissions)" size="xl">
        <form onSubmit={submitCustomRole} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-[#26352F]">
              Custom Role Name *
              <input required value={customForm.name} onChange={(e) => setCustomForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Lab Intake Lead" className="crm-input mt-1" />
            </label>
            <label className="block text-xs font-semibold text-[#26352F]">
              Description
              <input value={customForm.description} onChange={(e) => setCustomForm((p) => ({ ...p, description: e.target.value }))} placeholder="Short operational summary" className="crm-input mt-1" />
            </label>
          </div>

          <div className="overflow-x-auto border border-[#E5E9E3] rounded-xl max-h-72">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F6F4EC] sticky top-0 border-b border-[#E5E9E3]">
                <tr>
                  <th className="px-3 py-2 font-bold text-[#26352F]">Module</th>
                  {RBAC_ACTIONS.map((a) => <th key={a.key} className="px-2 py-2 text-center font-bold text-[#58685F]">{a.label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0EFE9]">
                {RBAC_MODULES.map((m) => (
                  <tr key={m.key}>
                    <td className="px-3 py-2 font-semibold text-[#26352F] whitespace-nowrap">{m.label}</td>
                    {RBAC_ACTIONS.map((a) => {
                      const blocked = BLOCKED_STAFF_ACTIONS[m.key]?.has(a.key);
                      const checked = (customForm.permissionsMap[m.key] || []).includes(a.key);
                      return (
                        <td key={a.key} className="px-2 py-2 text-center">
                          <button
                            type="button"
                            disabled={blocked}
                            onClick={() => toggleCustomPerm(m.key, a.key)}
                            className={`w-6 h-6 rounded-md inline-flex items-center justify-center border ${
                              blocked ? 'bg-[#F0EFE9] border-[#E5E9E3] opacity-35' : checked ? 'bg-[#244C40] border-[#244C40] text-white' : 'bg-white border-[#C8D9CE]'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button disabled={busy} className="btn-primary w-full">{busy ? 'Saving Role…' : 'Create Custom Role'}</button>
        </form>
      </Modal>
    </div>
  );
}
