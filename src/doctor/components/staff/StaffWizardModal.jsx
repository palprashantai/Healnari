import React, { useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Check, Mail, Save, AlertCircle } from 'lucide-react';
import { Modal } from '../../../components/Modal.jsx';
import { StepIndicator } from '../../../components/StepIndicator.jsx';
import { todayLocalStr } from '../../../lib/dateUtils.js';
import {
  BLOCKED_STAFF_ACTIONS,
  RBAC_ACTIONS,
  RBAC_MODULES,
  ROLE_TEMPLATES,
} from '../../../lib/staffRbac.js';

const DESIGNATIONS = [
  'Receptionist',
  'Clinic Manager',
  'Nurse Practitioner',
  'Staff Nurse',
  'Billing Executive',
  'Patient Coordinator',
  'Clinic Assistant',
  'Lab Technician',
];
const DEPARTMENTS = [
  'Front Desk & Reception',
  'Clinical Support',
  'Nursing & Care',
  'Billing & Accounts',
  'Operations & Admin',
  'Diagnostics & Lab',
];
const EMPLOYMENT_TYPES = ['Full-Time', 'Part-Time', 'Contract', 'Intern'];
const SHIFTS = [
  'Morning (8AM–4PM)',
  'Morning (9AM–5PM)',
  'Morning (8AM–2PM)',
  'Evening (2PM–9PM)',
  'Night (9PM–6AM)',
  'Custom Shift',
];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function calcHours(start, end, breakMins = 30) {
  if (!start || !end || !start.includes(':') || !end.includes(':')) return 7.5;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const mins = Math.max(0, eh * 60 + em - (sh * 60 + sm) - Number(breakMins || 0));
  return Math.round((mins / 60) * 100) / 100;
}

export function StaffWizardModal({ isOpen, onClose, onSubmit, roles = [], existing = null, defaultManager = '' }) {
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    employeeCode: '',
    department: DEPARTMENTS[0],
    role: DESIGNATIONS[0],
    employmentType: 'Full-Time',
    reportingManager: defaultManager || '',
    joiningDate: todayLocalStr(),
    shift: SHIFTS[1],
    workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    workStartTime: '09:00',
    workEndTime: '17:00',
    breakMinutes: 30,
    weeklyOffDay: 'Sun',
    annualLeaveQuota: 18,
    roleKey: 'receptionist',
    roleId: '',
    roleName: ROLE_TEMPLATES.receptionist.name,
    permissionsMap: ROLE_TEMPLATES.receptionist.permissionsMap,
    notes: '',
  });

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setError('');
    if (existing) {
      const rk = existing.role_key || 'receptionist';
      const tpl = ROLE_TEMPLATES[rk] || ROLE_TEMPLATES.custom;
      setForm({
        name: existing.name || '',
        email: existing.email || '',
        phone: existing.phone || '',
        employeeCode: existing.employee_code || '',
        department: existing.department || DEPARTMENTS[0],
        role: existing.role || DESIGNATIONS[0],
        employmentType: existing.employment_type || 'Full-Time',
        reportingManager: existing.reporting_manager || defaultManager || '',
        joiningDate: existing.joined_on ? String(existing.joined_on).slice(0, 10) : todayLocalStr(),
        shift: existing.shift || SHIFTS[1],
        workingDays: Array.isArray(existing.working_days) && existing.working_days.length ? existing.working_days : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        workStartTime: existing.work_start_time || '09:00',
        workEndTime: existing.work_end_time || '17:00',
        breakMinutes: existing.break_minutes ?? 30,
        weeklyOffDay: existing.weekly_off_day || 'Sun',
        annualLeaveQuota: existing.annual_leave_quota ?? 18,
        roleKey: rk,
        roleId: existing.role_id || '',
        roleName: tpl.name,
        permissionsMap: existing.permissions_map || tpl.permissionsMap || {},
        notes: existing.notes || '',
      });
    } else {
      setForm({
        name: '',
        email: '',
        phone: '',
        employeeCode: '',
        department: DEPARTMENTS[0],
        role: DESIGNATIONS[0],
        employmentType: 'Full-Time',
        reportingManager: defaultManager || '',
        joiningDate: todayLocalStr(),
        shift: SHIFTS[1],
        workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        workStartTime: '09:00',
        workEndTime: '17:00',
        breakMinutes: 30,
        weeklyOffDay: 'Sun',
        annualLeaveQuota: 18,
        roleKey: 'receptionist',
        roleId: '',
        roleName: ROLE_TEMPLATES.receptionist.name,
        permissionsMap: ROLE_TEMPLATES.receptionist.permissionsMap,
        notes: '',
      });
    }
  }, [isOpen, existing, defaultManager]);

  const weeklyHours = useMemo(
    () => Math.round(calcHours(form.workStartTime, form.workEndTime, form.breakMinutes) * form.workingDays.length * 100) / 100,
    [form.workStartTime, form.workEndTime, form.breakMinutes, form.workingDays],
  );

  const selectRoleTemplate = (slugOrId) => {
    const customRole = roles.find((r) => r.id === slugOrId && !r.is_system);
    if (customRole) {
      setForm((p) => ({
        ...p,
        roleKey: 'custom',
        roleId: customRole.id,
        roleName: customRole.name,
        permissionsMap: customRole.permissions_map || {},
      }));
      return;
    }
    const tpl = ROLE_TEMPLATES[slugOrId] || ROLE_TEMPLATES.custom;
    setForm((p) => ({
      ...p,
      roleKey: tpl.slug,
      roleId: '',
      roleName: tpl.name,
      permissionsMap: tpl.permissionsMap || {},
    }));
  };

  const togglePermission = (modKey, actKey) => {
    if (BLOCKED_STAFF_ACTIONS[modKey]?.has(actKey)) return;
    setForm((p) => {
      const prev = p.permissionsMap?.[modKey] || [];
      const next = prev.includes(actKey) ? prev.filter((a) => a !== actKey) : [...prev, actKey];
      const nextMap = { ...p.permissionsMap };
      if (next.length) nextMap[modKey] = next;
      else delete nextMap[modKey];
      return { ...p, permissionsMap: nextMap };
    });
  };

  const toggleDay = (day) => {
    setForm((p) => {
      const has = p.workingDays.includes(day);
      const next = has ? p.workingDays.filter((d) => d !== day) : [...p.workingDays, day];
      return { ...p, workingDays: next.length ? next : p.workingDays };
    });
  };

  const validateStep = (s) => {
    if (s === 1) {
      if (!form.name.trim()) return 'Full name is required.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return 'Enter a valid work email address.';
    }
    if (s === 2 && !form.role.trim()) return 'Designation is required.';
    return '';
  };

  const nextStep = () => {
    const err = validateStep(step);
    if (err) { setError(err); return; }
    setError('');
    setStep((s) => Math.min(4, s + 1));
  };

  const finish = async (onboardingAction) => {
    const err = validateStep(1) || validateStep(2);
    if (err) { setError(err); return; }
    setSaving(true);
    setError('');
    try {
      await onSubmit({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim() || undefined,
        employeeCode: form.employeeCode.trim() || undefined,
        department: form.department,
        role: form.role.trim(),
        employmentType: form.employmentType,
        reportingManager: form.reportingManager.trim() || undefined,
        joiningDate: form.joiningDate || undefined,
        shift: form.shift,
        workingDays: form.workingDays,
        workStartTime: form.workStartTime,
        workEndTime: form.workEndTime,
        breakMinutes: Number(form.breakMinutes || 30),
        weeklyOffDay: form.weeklyOffDay,
        weeklyHours,
        annualLeaveQuota: Number(form.annualLeaveQuota ?? 18),
        roleKey: form.roleKey,
        roleId: form.roleId || undefined,
        roleName: form.roleName,
        permissionsMap: form.permissionsMap,
        notes: form.notes.trim() || undefined,
        ...(!existing && onboardingAction ? { onboardingAction } : {}),
      });
      onClose();
    } catch (e) {
      setError(e?.message || 'Unable to save staff member.');
    } finally {
      setSaving(false);
    }
  };

  const activeTemplate = ROLE_TEMPLATES[form.roleKey] || ROLE_TEMPLATES.custom;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={existing ? `Edit Staff Profile — ${existing.name}` : 'Add & Invite Clinic Staff'}
      size="xl"
    >
      <div className="space-y-4">
        <StepIndicator
          step={step}
          total={4}
          labels={['Personal', 'Employment & Shift', 'Role & RBAC', 'Review & Invite']}
        />

        {error && (
          <div className="p-3 rounded-xl bg-[#FBF0F0] border border-[#ECCACA] text-xs font-semibold text-[#9E3A38] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3.5 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-[#26352F]">
                Full Name *
                <input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Riya Kapoor" className="crm-input mt-1" />
              </label>
              <label className="block text-xs font-semibold text-[#26352F]">
                Work Email *
                <input type="email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} placeholder="riya@clinic.com" className="crm-input mt-1" />
              </label>
            </div>
            <label className="block text-xs font-semibold text-[#26352F]">
              Phone Number
              <input type="tel" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} placeholder="+91 98765 00000" className="crm-input mt-1" />
            </label>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3.5 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block text-xs font-semibold text-[#26352F]">
                Employee ID
                <input value={form.employeeCode} onChange={(e) => setForm((p) => ({ ...p, employeeCode: e.target.value }))} placeholder="Auto (HN-001)" className="crm-input mt-1" />
              </label>
              <label className="block text-xs font-semibold text-[#26352F]">
                Department
                <select value={form.department} onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))} className="crm-input mt-1">
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#26352F]">
                Designation *
                <select value={form.role} onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))} className="crm-input mt-1">
                  {DESIGNATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block text-xs font-semibold text-[#26352F]">
                Employment Type
                <select value={form.employmentType} onChange={(e) => setForm((p) => ({ ...p, employmentType: e.target.value }))} className="crm-input mt-1">
                  {EMPLOYMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#26352F]">
                Reporting Manager
                <input value={form.reportingManager} onChange={(e) => setForm((p) => ({ ...p, reportingManager: e.target.value }))} className="crm-input mt-1" />
              </label>
              <label className="block text-xs font-semibold text-[#26352F]">
                Joining Date
                <input type="date" value={form.joiningDate} onChange={(e) => setForm((p) => ({ ...p, joiningDate: e.target.value }))} className="crm-input mt-1" />
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
              <label className="col-span-2 sm:col-span-1 block text-xs font-semibold text-[#26352F]">
                Shift
                <select value={form.shift} onChange={(e) => setForm((p) => ({ ...p, shift: e.target.value }))} className="crm-input mt-1">
                  {SHIFTS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#26352F]">
                Start Time
                <input type="time" value={form.workStartTime} onChange={(e) => setForm((p) => ({ ...p, workStartTime: e.target.value }))} className="crm-input mt-1" />
              </label>
              <label className="block text-xs font-semibold text-[#26352F]">
                End Time
                <input type="time" value={form.workEndTime} onChange={(e) => setForm((p) => ({ ...p, workEndTime: e.target.value }))} className="crm-input mt-1" />
              </label>
              <label className="block text-xs font-semibold text-[#26352F]">
                Break (mins)
                <input type="number" min={0} max={240} value={form.breakMinutes} onChange={(e) => setForm((p) => ({ ...p, breakMinutes: e.target.value }))} className="crm-input mt-1" />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#26352F] mb-1.5">Working Days ({weeklyHours} hrs/wk net)</p>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((day) => (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleDay(day)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                        form.workingDays.includes(day) ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-white text-[#58685F] border-[#E5E9E3]'
                      }`}
                    >
                      {day}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block text-xs font-semibold text-[#26352F] w-32">
                Weekly Off
                <select value={form.weeklyOffDay} onChange={(e) => setForm((p) => ({ ...p, weeklyOffDay: e.target.value }))} className="crm-input mt-1">
                  {WEEKDAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {Object.values(ROLE_TEMPLATES).map((tpl) => {
                const selected = form.roleKey === tpl.slug && !form.roleId;
                return (
                  <button
                    key={tpl.slug}
                    type="button"
                    onClick={() => selectRoleTemplate(tpl.slug)}
                    className={`text-left p-3 rounded-xl border transition-all ${
                      selected ? 'bg-[#EBF1EE] border-[#244C40] ring-1 ring-[#244C40]' : 'bg-white border-[#E5E9E3] hover:border-[#C8D9CE]'
                    }`}
                  >
                    <p className="font-bold text-xs text-[#26352F]">{tpl.name}</p>
                    <p className="text-[11px] text-[#58685F] mt-1 line-clamp-2">{tpl.description}</p>
                  </button>
                );
              })}
              {roles.filter((r) => !r.is_system).map((cr) => {
                const selected = form.roleId === cr.id;
                return (
                  <button
                    key={cr.id}
                    type="button"
                    onClick={() => selectRoleTemplate(cr.id)}
                    className={`text-left p-3 rounded-xl border transition-all ${
                      selected ? 'bg-[#EBF1EE] border-[#244C40] ring-1 ring-[#244C40]' : 'bg-white border-[#E5E9E3] hover:border-[#C8D9CE]'
                    }`}
                  >
                    <p className="font-bold text-xs text-[#244C40]">{cr.name} (Custom)</p>
                    <p className="text-[11px] text-[#58685F] mt-1 line-clamp-2">{cr.description || 'Custom clinic role'}</p>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl bg-[#FBF2F1] border border-[#EED4D0] p-3 text-xs text-[#824B45]">
              <strong>Restrictions ({activeTemplate.name}):</strong> {activeTemplate.restrictions.join(' · ')}
            </div>

            <div className="overflow-x-auto border border-[#E5E9E3] rounded-xl max-h-56">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#FCFBF8] sticky top-0 z-10 border-b border-[#E5E9E3]">
                  <tr>
                    <th className="px-3 py-2 font-bold text-[#26352F]">Module</th>
                    {RBAC_ACTIONS.map((a) => (
                      <th key={a.key} className="px-2 py-2 text-center font-bold text-[#58685F]">{a.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EFE9]">
                  {RBAC_MODULES.map((m) => (
                    <tr key={m.key}>
                      <td className="px-3 py-2 font-semibold text-[#26352F] whitespace-nowrap">{m.label}</td>
                      {RBAC_ACTIONS.map((a) => {
                        const blocked = BLOCKED_STAFF_ACTIONS[m.key]?.has(a.key);
                        const checked = (form.permissionsMap?.[m.key] || []).includes(a.key);
                        return (
                          <td key={a.key} className="px-2 py-2 text-center">
                            <button
                              type="button"
                              disabled={blocked}
                              onClick={() => togglePermission(m.key, a.key)}
                              title={blocked ? 'Clinically or security restricted for staff' : `${m.label}: ${a.label}`}
                              className={`w-6 h-6 rounded-md inline-flex items-center justify-center border ${
                                blocked
                                  ? 'bg-[#F0EFE9] border-[#E5E9E3] opacity-35 cursor-not-allowed'
                                  : checked
                                    ? 'bg-[#244C40] border-[#244C40] text-white'
                                    : 'bg-white border-[#C8D9CE] hover:border-[#244C40]'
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
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4 pt-2">
            <div className="bg-[#F6F4EC] border border-[#E5E9E3] rounded-2xl p-4 space-y-2 text-xs">
              <p className="font-bold text-sm text-[#26352F]">{form.name} — {form.role}</p>
              <p className="text-[#58685F]">Email: <strong className="text-[#26352F]">{form.email}</strong> • Dept: {form.department} • {form.employmentType}</p>
              <p className="text-[#58685F]">Schedule: <strong className="text-[#26352F]">{form.shift}</strong> ({form.workStartTime}–{form.workEndTime}, {weeklyHours}h/wk, Off: {form.weeklyOffDay})</p>
              <p className="text-[#58685F]">Role &amp; Access: <strong className="text-[#244C40]">{form.roleName}</strong> ({Object.keys(form.permissionsMap || {}).length} modules granted)</p>
            </div>

            {!existing && (
              <div className="p-3.5 rounded-xl bg-[#EBF1EE] border border-[#C8D9CE] text-xs text-[#244C40] flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <p className="font-bold">Secure Invitation-Only Onboarding</p>
                  <p className="mt-0.5 text-[#58685F]">
                    No shared or default password is ever emailed. Sending the invitation emails a 7-day verification link where {form.name} sets their own personal password and activates their Staff Portal account.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Nav */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E5E9E3]">
          <div>
            {step > 1 && (
              <button type="button" onClick={() => setStep((s) => s - 1)} className="btn-secondary text-xs">
                Back
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {step < 4 ? (
              <button type="button" onClick={nextStep} className="btn-primary text-xs">
                Continue
              </button>
            ) : existing ? (
              <button type="button" disabled={saving} onClick={() => finish('draft')} className="btn-primary text-xs">
                <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save Profile Changes'}
              </button>
            ) : (
              <>
                <button type="button" disabled={saving} onClick={() => finish('draft')} className="btn-secondary text-xs">
                  <Save className="w-4 h-4" /> Save Draft
                </button>
                <button type="button" disabled={saving} onClick={() => finish('invite')} className="btn-primary text-xs">
                  <Mail className="w-4 h-4" /> {saving ? 'Sending…' : 'Save & Send 7-Day Invite'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
