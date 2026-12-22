import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Users,
  UserPlus,
  Mail,
  Clock,
  CalendarCheck,
  Wallet,
  KeyRound,
  Printer,
  CheckCircle2,
  XCircle,
  Pencil,
  Trash2,
  Phone,
  ShieldCheck,
  ChevronDown,
  Send,
  CalendarDays,
  Building2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import { Modal, ConfirmModal } from '../../components/Modal.jsx';
import { apiFetch } from '../../lib/apiClient.js';
import { formatCurrency } from '../../lib/currency.js';
import { todayLocalStr } from '../../lib/dateUtils.js';
import { openPayslipPrintWindow } from '../../lib/payslipPrint.js';

const ROLES = [
  'Nurse Practitioner',
  'Staff Nurse',
  'Receptionist',
  'Clinic Coordinator',
  'Billing Executive',
  'Lab Technician',
  'Admin Assistant',
];
const ROLE_KEYS = [
  { value: 'receptionist', label: 'Receptionist (Appointments & Basic Patient Info)' },
  { value: 'clinic_assistant', label: 'Clinic Assistant (Appointments & Basic Patient Info)' },
  { value: 'nurse', label: 'Nurse (Appointments & Basic Patient Info)' },
  { value: 'billing', label: 'Billing Staff (Billing & Payment Status)' },
];
const DEPARTMENTS = [
  'Clinical Support',
  'Front Desk & Reception',
  'Nursing & Care',
  'Billing & Accounts',
  'Diagnostics & Lab',
  'Operations',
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
const CURRENCIES = ['INR', 'USD', 'GBP', 'AED', 'EUR', 'SGD'];
const SALARY_TYPES = ['Monthly', 'Hourly', 'Per-Shift'];
const ATTENDANCE_STATUSES = ['Present', 'Half Day', 'Absent', 'On Leave', 'Week Off', 'Holiday'];
const LEAVE_TYPES = ['Casual Leave', 'Sick Leave', 'Earned Leave', 'Maternity / Personal', 'Unpaid Leave'];

function calcHours(start, end) {
  if (!start || !end || !start.includes(':') || !end.includes(':')) return 8;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const diff = (eh * 60 + em - (sh * 60 + sm)) / 60;
  return diff > 0 ? Math.round(diff * 100) / 100 : 8;
}

/* ─── Bulk Message Modal ──────────────────────── */
function BulkMessageModal({ isOpen, onClose, channel, selectedCount, onSend }) {
  const [templateId, setTemplateId] = useState('');
  const [messageText, setMessageText] = useState('');
  const MSG_TEMPLATES = [
    { id: 'T1', name: 'Clinic Closed Tomorrow', text: 'Hi Team, the clinic will be closed tomorrow. Please plan accordingly and inform your assigned patients.' },
    { id: 'T2', name: 'Extra Shift Required', text: 'Dear Team, we need additional staff coverage this weekend. Please confirm your availability at the earliest.' },
    { id: 'T3', name: 'Staff Meeting Notice', text: 'Reminder: Mandatory staff meeting scheduled tomorrow morning. Attendance is required.' },
    { id: 'T4', name: 'Payroll & Protocol Update', text: 'Dear Team, monthly salary slips and updated clinic protocols are now live in your HealNari Staff Portal.' },
  ];
  const handleTemplateChange = (e) => {
    const val = e.target.value;
    setTemplateId(val);
    const tmpl = MSG_TEMPLATES.find((t) => t.id === val);
    if (tmpl) setMessageText(tmpl.text);
  };
  if (!isOpen) return null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Send ${channel}`} size="sm">
      <div className="space-y-4">
        <div className="bg-[#EBF1EE] border border-[#C8D9CE] text-[#244C40] rounded-xl p-3 text-sm font-semibold flex gap-2">
          <Users className="w-4 h-4 mt-0.5 shrink-0" />
          <p>Sending {channel} to {selectedCount} selected staff member(s).</p>
        </div>
        <div>
          <label className="text-xs font-semibold text-[#58685F] mb-1.5 block">Message Template (Optional)</label>
          <select value={templateId} onChange={handleTemplateChange} className="crm-input">
            <option value="">-- Start from scratch --</option>
            {MSG_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold text-[#58685F] mb-1.5 block">Message Content</label>
          <textarea rows={4} value={messageText} onChange={(e) => setMessageText(e.target.value)} placeholder="Type your message..."
            className="w-full border border-[#E5E9E3] rounded-xl px-4 py-2.5 text-sm bg-white focus:outline-none focus:border-[#244C40] resize-y" />
        </div>
        <button onClick={() => { onSend(messageText); onClose(); }} disabled={!messageText.trim()}
          className="btn-primary w-full">
          <Send className="w-4 h-4" /> Send {channel}
        </button>
      </div>
    </Modal>
  );
}

/* ─── Add/Edit Staff HRMS Modal ───────────────────── */
function StaffHrmsModal({ isOpen, onClose, onSave, existing }) {
  const defaultState = {
    name: '',
    email: '',
    phone: '',
    role: ROLES[0],
    roleKey: 'nurse',
    department: DEPARTMENTS[0],
    employmentType: 'Full-Time',
    employeeCode: '',
    shift: SHIFTS[1],
    workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    workStartTime: '09:00',
    workEndTime: '17:00',
    salaryType: 'Monthly',
    salaryCurrency: 'INR',
    baseSalary: '',
    allowances: '',
    defaultDeductions: '',
    payDay: 1,
    bankAccountHolder: '',
    bankName: '',
    bankAccountLast4: '',
    bankIfsc: '',
    upiId: '',
    annualLeaveQuota: 18,
    joiningDate: todayLocalStr(),
    notes: '',
    sendLoginEmail: true,
  };

  const [section, setSection] = useState('profile'); // profile | schedule | salary
  const [form, setForm] = useState(defaultState);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setSection('profile');
    setError('');
    if (existing) {
      setForm({
        ...defaultState,
        name: existing.name || '',
        email: existing.email || '',
        phone: existing.phone || '',
        role: existing.role || ROLES[0],
        roleKey: existing.role_key || 'clinic_assistant',
        department: existing.department || DEPARTMENTS[0],
        employmentType: existing.employment_type || 'Full-Time',
        employeeCode: existing.employee_code || '',
        shift: existing.shift || SHIFTS[1],
        workingDays: Array.isArray(existing.working_days) && existing.working_days.length ? existing.working_days : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        workStartTime: existing.work_start_time || '09:00',
        workEndTime: existing.work_end_time || '17:00',
        salaryType: existing.salary_type || 'Monthly',
        salaryCurrency: existing.salary_currency || 'INR',
        baseSalary: existing.base_salary ?? '',
        allowances: existing.allowances ?? '',
        defaultDeductions: existing.default_deductions ?? '',
        payDay: existing.pay_day || 1,
        bankAccountHolder: existing.bank_account_holder || '',
        bankName: existing.bank_name || '',
        bankAccountLast4: existing.bank_account_last4 || '',
        bankIfsc: existing.bank_ifsc || '',
        upiId: existing.upi_id || '',
        annualLeaveQuota: existing.annual_leave_quota ?? 18,
        joiningDate: existing.joined_on ? String(existing.joined_on).slice(0, 10) : todayLocalStr(),
        notes: existing.notes || '',
        sendLoginEmail: false,
      });
    } else {
      setForm(defaultState);
    }
  }, [isOpen, existing]);

  const toggleDay = (day) => {
    setForm((p) => {
      const has = p.workingDays.includes(day);
      const next = has ? p.workingDays.filter((d) => d !== day) : [...p.workingDays, day];
      return { ...p, workingDays: next.length ? next : p.workingDays };
    });
  };

  const weeklyHours = useMemo(
    () => Math.round(calcHours(form.workStartTime, form.workEndTime) * form.workingDays.length * 100) / 100,
    [form.workStartTime, form.workEndTime, form.workingDays],
  );

  const estimatedNet = useMemo(() => {
    const gross = Number(form.baseSalary || 0) + Number(form.allowances || 0);
    return Math.max(0, gross - Number(form.defaultDeductions || 0));
  }, [form.baseSalary, form.allowances, form.defaultDeductions]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name?.trim()) { setError('Full name is required.'); setSection('profile'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email || '')) {
      setError('Valid work email is required to send login credentials.');
      setSection('profile');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await onSave({
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone?.trim() || undefined,
        role: form.role,
        roleKey: form.roleKey,
        department: form.department,
        employmentType: form.employmentType,
        employeeCode: form.employeeCode?.trim() || undefined,
        shift: form.shift,
        workingDays: form.workingDays,
        workStartTime: form.workStartTime,
        workEndTime: form.workEndTime,
        weeklyHours,
        salaryType: form.salaryType,
        salaryCurrency: form.salaryCurrency,
        baseSalary: Number(form.baseSalary || 0),
        allowances: Number(form.allowances || 0),
        defaultDeductions: Number(form.defaultDeductions || 0),
        payDay: Number(form.payDay || 1),
        bankAccountHolder: form.bankAccountHolder?.trim() || undefined,
        bankName: form.bankName?.trim() || undefined,
        bankAccountLast4: form.bankAccountLast4?.trim() || undefined,
        bankIfsc: form.bankIfsc?.trim() || undefined,
        upiId: form.upiId?.trim() || undefined,
        annualLeaveQuota: Number(form.annualLeaveQuota ?? 18),
        joiningDate: form.joiningDate || undefined,
        notes: form.notes?.trim() || undefined,
        sendLoginEmail: !existing ? Boolean(form.sendLoginEmail) : undefined,
      });
      onClose();
    } catch (err) {
      setError(err?.message || 'Unable to save staff member.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={existing ? `Edit HRMS Profile — ${existing.name}` : 'Add Staff & Send Login Access'} size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Step/Section Pills */}
        <div className="flex flex-wrap gap-1.5 bg-[#F6F4EC] p-1.5 rounded-xl border border-[#E5E9E3]">
          {[
            ['profile', '1. Profile & Login'],
            ['schedule', '2. Working Hours & Leave'],
            ['salary', '3. Salary & Payout Info'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSection(key)}
              className={`flex-1 min-w-[130px] py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                section === key ? 'bg-[#244C40] text-white shadow-xs' : 'text-[#58685F] hover:text-[#26352F]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[#FBF0F0] border border-[#ECCACA] text-xs font-semibold text-[#9E3A38]">
            {error}
          </div>
        )}

        {section === 'profile' && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Full Name *</label>
                <input required value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="e.g. Ananya Verma" className="crm-input" />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Work Email (Used for Login) *</label>
                <input required type="email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} placeholder="ananya@clinic.com" className="crm-input" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Designation *</label>
                <select value={form.role} onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))} className="crm-input">
                  {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Department</label>
                <select value={form.department} onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))} className="crm-input">
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Employment Type</label>
                <select value={form.employmentType} onChange={(e) => setForm((p) => ({ ...p, employmentType: e.target.value }))} className="crm-input">
                  {EMPLOYMENT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Phone Number</label>
                <input type="tel" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} placeholder="+91 98765 00000" className="crm-input" />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Employee Code</label>
                <input value={form.employeeCode} onChange={(e) => setForm((p) => ({ ...p, employeeCode: e.target.value }))} placeholder="Auto (e.g. HN-001)" className="crm-input" />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Joining Date</label>
                <input type="date" value={form.joiningDate} onChange={(e) => setForm((p) => ({ ...p, joiningDate: e.target.value }))} className="crm-input" />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#26352F] mb-1 block">Portal Access Role</label>
              <select value={form.roleKey} onChange={(e) => setForm((p) => ({ ...p, roleKey: e.target.value }))} className="crm-input">
                {ROLE_KEYS.map((rk) => <option key={rk.value} value={rk.value}>{rk.label}</option>)}
              </select>
            </div>

            {!existing && (
              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#EBF1EE] border border-[#C8D9CE] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.sendLoginEmail}
                  onChange={(e) => setForm((p) => ({ ...p, sendLoginEmail: e.target.checked }))}
                  className="mt-0.5 w-4 h-4 accent-[#244C40]"
                />
                <div className="text-xs">
                  <p className="font-bold text-[#244C40]">Automatically create login &amp; email credentials now</p>
                  <p className="text-[#58685F] mt-0.5">
                    Creates a verified HealNari Staff account and emails their Login URL, work email, temporary password, working schedule, and salary summary immediately.
                  </p>
                </div>
              </label>
            )}
          </div>
        )}

        {section === 'schedule' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Shift Label</label>
                <select value={form.shift} onChange={(e) => setForm((p) => ({ ...p, shift: e.target.value }))} className="crm-input">
                  {SHIFTS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Annual Paid Leave Quota (Days)</label>
                <input type="number" min={0} max={365} value={form.annualLeaveQuota} onChange={(e) => setForm((p) => ({ ...p, annualLeaveQuota: e.target.value }))} className="crm-input" />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Work Start Time</label>
                <input type="time" value={form.workStartTime} onChange={(e) => setForm((p) => ({ ...p, workStartTime: e.target.value }))} className="crm-input" />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Work End Time</label>
                <input type="time" value={form.workEndTime} onChange={(e) => setForm((p) => ({ ...p, workEndTime: e.target.value }))} className="crm-input" />
              </div>
              <div className="col-span-2 sm:col-span-1 bg-[#F6F4EC] border border-[#E5E9E3] rounded-xl px-3.5 py-2 text-center">
                <p className="text-[11px] font-semibold text-[#58685F]">Weekly Hours</p>
                <p className="text-base font-extrabold text-[#244C40]">{weeklyHours} hrs/wk</p>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#26352F] mb-2 block">Working Days</label>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((day) => {
                  const active = form.workingDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => toggleDay(day)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                        active ? 'bg-[#244C40] text-white border-[#244C40]' : 'bg-white text-[#58685F] border-[#E5E9E3] hover:border-[#C8D9CE]'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#26352F] mb-1 block">HR / Contract Notes</label>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Probation period, responsibilities, shift notes..."
                className="w-full border border-[#E5E9E3] rounded-xl px-3.5 py-2 text-sm focus:outline-none focus:border-[#244C40]" />
            </div>
          </div>
        )}

        {section === 'salary' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Salary Basis</label>
                <select value={form.salaryType} onChange={(e) => setForm((p) => ({ ...p, salaryType: e.target.value }))} className="crm-input">
                  {SALARY_TYPES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Currency</label>
                <select value={form.salaryCurrency} onChange={(e) => setForm((p) => ({ ...p, salaryCurrency: e.target.value }))} className="crm-input">
                  {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Monthly Pay Day</label>
                <input type="number" min={1} max={31} value={form.payDay} onChange={(e) => setForm((p) => ({ ...p, payDay: e.target.value }))} className="crm-input" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Base Salary</label>
                <input type="number" min={0} step="0.01" value={form.baseSalary} onChange={(e) => setForm((p) => ({ ...p, baseSalary: e.target.value }))} placeholder="e.g. 25000" className="crm-input" />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Allowances (HRA / Travel)</label>
                <input type="number" min={0} step="0.01" value={form.allowances} onChange={(e) => setForm((p) => ({ ...p, allowances: e.target.value }))} placeholder="e.g. 3000" className="crm-input" />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#26352F] mb-1 block">Default Deductions</label>
                <input type="number" min={0} step="0.01" value={form.defaultDeductions} onChange={(e) => setForm((p) => ({ ...p, defaultDeductions: e.target.value }))} placeholder="e.g. 500" className="crm-input" />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#EBF1EE] border border-[#C8D9CE] flex items-center justify-between">
              <span className="text-xs font-bold text-[#244C40]">Estimated Net Payout ({form.salaryType})</span>
              <span className="text-lg font-extrabold text-[#244C40]">{formatCurrency(estimatedNet, form.salaryCurrency)}</span>
            </div>

            <div className="border-t border-[#E5E9E3] pt-3 space-y-3">
              <p className="text-xs font-bold text-[#58685F] uppercase tracking-wider">Bank &amp; UPI Payout Details (Optional)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input value={form.bankAccountHolder} onChange={(e) => setForm((p) => ({ ...p, bankAccountHolder: e.target.value }))} placeholder="Account Holder Name" className="crm-input" />
                <input value={form.bankName} onChange={(e) => setForm((p) => ({ ...p, bankName: e.target.value }))} placeholder="Bank Name" className="crm-input" />
                <input maxLength={10} value={form.bankAccountLast4} onChange={(e) => setForm((p) => ({ ...p, bankAccountLast4: e.target.value }))} placeholder="Account Last 4 Digits" className="crm-input" />
                <input value={form.bankIfsc} onChange={(e) => setForm((p) => ({ ...p, bankIfsc: e.target.value }))} placeholder="IFSC / Routing Code" className="crm-input" />
              </div>
              <input value={form.upiId} onChange={(e) => setForm((p) => ({ ...p, upiId: e.target.value }))} placeholder="UPI ID (e.g. staff@okicici)" className="crm-input" />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E5E9E3]">
          <div className="flex gap-2">
            {section !== 'profile' && (
              <button type="button" onClick={() => setSection(section === 'salary' ? 'schedule' : 'profile')} className="btn-secondary">
                Back
              </button>
            )}
            {section !== 'salary' && (
              <button type="button" onClick={() => setSection(section === 'profile' ? 'schedule' : 'salary')} className="btn-outline">
                Next Section
              </button>
            )}
          </div>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? 'Saving…' : existing ? 'Update HRMS Profile' : 'Save & Send Login Email'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ─── Invite Link Modal (Secondary Option) ───────── */
function InviteStaffModal({ isOpen, onClose, onInvite }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', designation: '', roleKey: 'receptionist' });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (isOpen) setForm({ name: '', email: '', phone: '', designation: '', roleKey: 'receptionist' });
  }, [isOpen]);
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try { await onInvite(form); onClose(); } catch {} finally { setSaving(false); }
  };
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Send Self-Setup Invitation Link" size="md">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-[#58685F]">The staff member receives a 7-day invitation link to choose their own password.</p>
        <label className="block text-xs font-bold text-[#26352F]">Full name *<input required maxLength={100} value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} className="crm-input mt-1" /></label>
        <label className="block text-xs font-bold text-[#26352F]">Work email *<input required type="email" maxLength={254} value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} className="crm-input mt-1" /></label>
        <label className="block text-xs font-bold text-[#26352F]">Phone<input type="tel" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} className="crm-input mt-1" /></label>
        <label className="block text-xs font-bold text-[#26352F]">Designation *<input required maxLength={100} value={form.designation} onChange={(e) => setForm((p) => ({ ...p, designation: e.target.value }))} placeholder="e.g. Receptionist" className="crm-input mt-1" /></label>
        <label className="block text-xs font-bold text-[#26352F]">Access role *<select value={form.roleKey} onChange={(e) => setForm((p) => ({ ...p, roleKey: e.target.value }))} className="crm-input mt-1">
          {ROLE_KEYS.map((rk) => <option key={rk.value} value={rk.value}>{rk.label}</option>)}
        </select></label>
        <button disabled={saving} className="btn-primary w-full">{saving ? 'Sending invitation…' : 'Send Invitation Link'}</button>
      </form>
    </Modal>
  );
}

/* ─── Log Leave Modal ───────────────────────────── */
function LogLeaveModal({ isOpen, onClose, staffList, onSubmit }) {
  const [form, setForm] = useState({
    staffId: '',
    leaveType: LEAVE_TYPES[0],
    fromDate: todayLocalStr(),
    toDate: todayLocalStr(),
    reason: '',
  });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (isOpen) {
      setForm({
        staffId: staffList[0]?.id || '',
        leaveType: LEAVE_TYPES[0],
        fromDate: todayLocalStr(),
        toDate: todayLocalStr(),
        reason: '',
      });
    }
  }, [isOpen, staffList]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.staffId) return;
    setSaving(true);
    try { await onSubmit(form); onClose(); } finally { setSaving(false); }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Log Staff Leave" size="sm">
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="text-xs font-semibold text-[#26352F] mb-1 block">Employee *</label>
          <select required value={form.staffId} onChange={(e) => setForm((p) => ({ ...p, staffId: e.target.value }))} className="crm-input">
            {staffList.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.role})</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold text-[#26352F] mb-1 block">Leave Type</label>
          <select value={form.leaveType} onChange={(e) => setForm((p) => ({ ...p, leaveType: e.target.value }))} className="crm-input">
            {LEAVE_TYPES.map((lt) => <option key={lt} value={lt}>{lt}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-[#26352F] mb-1 block">From *</label>
            <input required type="date" value={form.fromDate} onChange={(e) => setForm((p) => ({ ...p, fromDate: e.target.value }))} className="crm-input" />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#26352F] mb-1 block">To *</label>
            <input required type="date" value={form.toDate} onChange={(e) => setForm((p) => ({ ...p, toDate: e.target.value }))} className="crm-input" />
          </div>
        </div>
        <div>
          <label className="text-xs font-semibold text-[#26352F] mb-1 block">Reason</label>
          <textarea rows={2} value={form.reason} onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))} placeholder="Optional reason..." className="w-full border border-[#E5E9E3] rounded-xl px-3.5 py-2 text-sm" />
        </div>
        <button disabled={saving} className="btn-primary w-full">{saving ? 'Saving…' : 'Record Leave Request'}</button>
      </form>
    </Modal>
  );
}

/* ─── Payroll Edit / Pay Modal ──────────────────── */
function PayrollModal({ payroll, isOpen, onClose, onSave }) {
  const [form, setForm] = useState({
    bonus: 0,
    overtimePay: 0,
    deductions: 0,
    lossOfPayDeduction: 0,
    status: 'Processed',
    paymentMethod: 'Bank Transfer',
    paymentReference: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen && payroll) {
      setForm({
        bonus: Number(payroll.bonus || 0),
        overtimePay: Number(payroll.overtime_pay || 0),
        deductions: Number(payroll.deductions || 0),
        lossOfPayDeduction: Number(payroll.loss_of_pay_deduction || 0),
        status: payroll.status || 'Processed',
        paymentMethod: payroll.payment_method || (payroll.staffProfile?.upi_id ? 'UPI' : 'Bank Transfer'),
        paymentReference: payroll.payment_reference || '',
        notes: payroll.notes || '',
      });
    }
  }, [isOpen, payroll]);

  if (!payroll) return null;
  const currency = payroll.salary_currency || 'INR';
  const liveNet = Math.max(
    0,
    Number(payroll.base_salary || 0) +
      Number(payroll.allowances || 0) +
      Number(form.bonus || 0) +
      Number(form.overtimePay || 0) -
      Number(form.deductions || 0) -
      Number(form.lossOfPayDeduction || 0),
  );

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(payroll.id, {
        bonus: Number(form.bonus || 0),
        overtimePay: Number(form.overtimePay || 0),
        deductions: Number(form.deductions || 0),
        lossOfPayDeduction: Number(form.lossOfPayDeduction || 0),
        status: form.status,
        paymentMethod: form.paymentMethod,
        paymentReference: form.paymentReference,
        notes: form.notes,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Payroll & Payout — ${payroll.staffName}`} size="md">
      <form onSubmit={submit} className="space-y-4">
        <div className="bg-[#F6F4EC] border border-[#E5E9E3] rounded-xl p-3.5 text-xs flex justify-between items-center">
          <div>
            <p className="font-bold text-[#26352F]">{payroll.pay_period} • {payroll.staffRole}</p>
            <p className="text-[#58685F]">Present: {payroll.present_days}d • Leave: {payroll.leave_days}d • Absent: {payroll.absent_days}d</p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-bold uppercase text-[#58685F]">Base + Allow.</p>
            <p className="font-extrabold text-[#244C40]">{formatCurrency(Number(payroll.base_salary || 0) + Number(payroll.allowances || 0), currency)}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-[#26352F] mb-1 block">Bonus</label>
            <input type="number" min={0} step="0.01" value={form.bonus} onChange={(e) => setForm((p) => ({ ...p, bonus: e.target.value }))} className="crm-input" />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#26352F] mb-1 block">Overtime Pay ({payroll.overtime_hours}h)</label>
            <input type="number" min={0} step="0.01" value={form.overtimePay} onChange={(e) => setForm((p) => ({ ...p, overtimePay: e.target.value }))} className="crm-input" />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#26352F] mb-1 block">Deductions</label>
            <input type="number" min={0} step="0.01" value={form.deductions} onChange={(e) => setForm((p) => ({ ...p, deductions: e.target.value }))} className="crm-input" />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#26352F] mb-1 block">Loss of Pay (Absent)</label>
            <input type="number" min={0} step="0.01" value={form.lossOfPayDeduction} onChange={(e) => setForm((p) => ({ ...p, lossOfPayDeduction: e.target.value }))} className="crm-input" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold text-[#26352F] mb-1 block">Payroll Status</label>
            <select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))} className="crm-input">
              <option value="Draft">Draft</option>
              <option value="Processed">Processed (Ready for Payout)</option>
              <option value="Paid">Paid (Emails Payslip Notice)</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-[#26352F] mb-1 block">Payment Method</label>
            <select value={form.paymentMethod} onChange={(e) => setForm((p) => ({ ...p, paymentMethod: e.target.value }))} className="crm-input">
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
              <option value="Cheque">Cheque</option>
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold text-[#26352F] mb-1 block">Transaction / UTR Reference</label>
          <input value={form.paymentReference} onChange={(e) => setForm((p) => ({ ...p, paymentReference: e.target.value }))} placeholder="e.g. UTR-4829102" className="crm-input" />
        </div>

        <div className="p-3.5 rounded-xl bg-[#EBF1EE] border border-[#C8D9CE] flex items-center justify-between">
          <span className="text-xs font-bold text-[#244C40]">Net Payable Salary</span>
          <span className="text-xl font-extrabold text-[#244C40]">{formatCurrency(liveNet, currency)}</span>
        </div>

        <button disabled={saving} className="btn-primary w-full">
          {saving ? 'Updating…' : form.status === 'Paid' ? 'Confirm Payout & Notify Staff' : 'Save Payroll Changes'}
        </button>
      </form>
    </Modal>
  );
}

/* ─── Main Clinic HRMS Component ────────────────── */
function DoctorStaff() {
  const { user } = useAuth();
  const toast = useToast();

  const [rawStaff, setRawStaff] = useState([]);
  const [rawLeaves, setRawLeaves] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [activity, setActivity] = useState([]);
  const [summary, setSummary] = useState({ canManageAccess: false, monthlyPayrollBudget: 0, paidThisMonth: 0 });
  const [attendanceRows, setAttendanceRows] = useState([]);
  const [payrollRows, setPayrollRows] = useState([]);

  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('staff'); // staff | attendance | payroll | leaves | access
  const [attendanceDate, setAttendanceDate] = useState(() => todayLocalStr());
  const [payrollMonth, setPayrollMonth] = useState(() => todayLocalStr().slice(0, 7));

  const [showAdd, setShowAdd] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [showLogLeave, setShowLogLeave] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [payrollTarget, setPayrollTarget] = useState(null);

  const [selectedIds, setSelectedIds] = useState([]);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [bulkModalParams, setBulkModalParams] = useState({ isOpen: false, channel: '' });
  const [generatingPayroll, setGeneratingPayroll] = useState(false);
  const [sendingCredId, setSendingCredId] = useState(null);
  const [attendanceDrafts, setAttendanceDrafts] = useState({});
  const actionsMenuRef = useRef(null);

  const loadAll = useCallback(async () => {
    try {
      const [s, l, i, m, a, sum, att, pay] = await Promise.all([
        apiFetch('/staff'),
        apiFetch('/staff/leaves'),
        apiFetch('/staff/invitations'),
        apiFetch('/staff/memberships'),
        apiFetch('/staff/activity?limit=50'),
        apiFetch('/staff/summary'),
        apiFetch(`/staff/attendance?date=${attendanceDate}`),
        apiFetch(`/staff/payroll?month=${payrollMonth}`),
      ]);
      setRawStaff(s || []);
      setRawLeaves(l || []);
      setInvitations(i || []);
      setMemberships(m || []);
      setActivity(a || []);
      setSummary(sum || {});
      setAttendanceRows(att || []);
      setPayrollRows(pay || []);
    } catch (err) {
      toast(err.message || 'Failed to load clinic HRMS data', 'error');
    } finally {
      setLoading(false);
    }
  }, [attendanceDate, payrollMonth, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    setSelectedIds([]);
  }, [tab]);

  useEffect(() => {
    const handler = (e) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target)) {
        setShowActionsMenu(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const staff = useMemo(
    () =>
      rawStaff.map((s) => ({
        ...s,
        joinedLabel: s.joined_on
          ? new Date(s.joined_on).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
          : 'Recent',
        avatar: (s.name || 'S').split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2),
        grossSalary: Number(s.base_salary || 0) + Number(s.allowances || 0),
        netEstimate: Math.max(0, Number(s.base_salary || 0) + Number(s.allowances || 0) - Number(s.default_deductions || 0)),
      })),
    [rawStaff],
  );

  const staffById = useMemo(() => new Map(staff.map((s) => [s.id, s])), [staff]);
  const attendanceByStaff = useMemo(
    () => new Map(attendanceRows.map((a) => [a.staff_id, a])),
    [attendanceRows],
  );

  const addStaff = async (payload) => {
    const res = await apiFetch('/staff', { method: 'POST', body: payload });
    await loadAll();
    if (res?.emailSent) {
      toast(`${payload.name} added! Login credentials emailed to ${payload.email}.`, 'success');
    } else if (res?.loginWarning) {
      toast(res.loginWarning, 'warning');
    } else {
      toast(`${payload.name} added to Clinic HRMS.`, 'success');
    }
  };

  const updateStaff = async (payload) => {
    await apiFetch(`/staff/${editTarget.id}`, { method: 'PUT', body: payload });
    await loadAll();
    setEditTarget(null);
    toast('Staff HRMS profile updated.', 'success');
  };

  const sendCredentials = async (member) => {
    setSendingCredId(member.id);
    try {
      await apiFetch(`/staff/${member.id}/send-credentials`, { method: 'POST' });
      await loadAll();
      toast(`Fresh login credentials sent to ${member.email}.`, 'success');
    } catch (err) {
      toast(err.message || 'Could not send login credentials.', 'error');
    } finally {
      setSendingCredId(null);
    }
  };

  const toggleStatus = async (member) => {
    const nextStatus = member.status === 'On Duty' ? 'Off Duty' : 'On Duty';
    try {
      await apiFetch(`/staff/${member.id}`, { method: 'PUT', body: { status: nextStatus } });
      await loadAll();
      toast(`${member.name} marked as ${nextStatus}.`, 'info');
    } catch (err) {
      toast(err.message || 'Failed to update status', 'error');
    }
  };

  const removeStaff = async () => {
    const name = removeTarget.name;
    try {
      await apiFetch(`/staff/${removeTarget.id}`, { method: 'DELETE' });
      await loadAll();
      toast(`${name} deactivated and portal access revoked.`, 'info');
    } catch (err) {
      toast(err.message || 'Failed to deactivate staff', 'error');
    }
    setRemoveTarget(null);
  };

  const saveAttendanceRow = async (member, overrideStatus) => {
    const existing = attendanceByStaff.get(member.id);
    const draft = attendanceDrafts[member.id] || {};
    const status = overrideStatus || draft.status || existing?.status || 'Present';
    const checkInTime = draft.checkInTime ?? existing?.check_in_time ?? member.work_start_time ?? '09:00';
    const checkOutTime = draft.checkOutTime ?? existing?.check_out_time ?? member.work_end_time ?? '17:00';
    try {
      await apiFetch('/staff/attendance', {
        method: 'POST',
        body: {
          staffId: member.id,
          attendanceDate,
          status,
          checkInTime: status === 'Present' || status === 'Half Day' ? checkInTime : undefined,
          checkOutTime: status === 'Present' ? checkOutTime : undefined,
          notes: draft.notes ?? existing?.notes ?? undefined,
        },
      });
      await loadAll();
      toast(`${member.name} marked ${status} for ${attendanceDate}.`, 'success');
    } catch (err) {
      toast(err.message || 'Failed to save attendance', 'error');
    }
  };

  const markAllPresent = async () => {
    try {
      await apiFetch('/staff/attendance/bulk', {
        method: 'POST',
        body: { attendanceDate, status: 'Present' },
      });
      await loadAll();
      toast(`Marked active team present for ${attendanceDate}.`, 'success');
    } catch (err) {
      toast(err.message || 'Bulk attendance failed', 'error');
    }
  };

  const handleGeneratePayroll = async () => {
    setGeneratingPayroll(true);
    try {
      await apiFetch('/staff/payroll/generate', {
        method: 'POST',
        body: { month: payrollMonth },
      });
      await loadAll();
      toast(`Payroll generated for ${payrollMonth}.`, 'success');
    } catch (err) {
      toast(err.message || 'Failed to generate payroll', 'error');
    } finally {
      setGeneratingPayroll(false);
    }
  };

  const handleUpdatePayroll = async (id, body) => {
    await apiFetch(`/staff/payroll/${id}`, { method: 'PUT', body });
    await loadAll();
    toast(body.status === 'Paid' ? 'Salary marked Paid & staff notified by email.' : 'Payroll updated.', 'success');
  };

  const handleCreateLeave = async (payload) => {
    await apiFetch('/staff/leaves', { method: 'POST', body: payload });
    await loadAll();
    toast('Leave request logged.', 'success');
  };

  const handleLeaveDecision = async (id, approve) => {
    try {
      await apiFetch(`/staff/leaves/${id}`, {
        method: 'PUT',
        body: { status: approve ? 'Approved' : 'Rejected' },
      });
      await loadAll();
      toast(`Leave ${approve ? 'approved & synced with attendance' : 'rejected'}.`, approve ? 'success' : 'info');
    } catch (err) {
      toast(err.message || 'Failed to update leave', 'error');
    }
  };

  const inviteStaff = async (form) => {
    await apiFetch('/staff/invitations', { method: 'POST', body: form });
    await loadAll();
    toast(`Invitation link sent to ${form.email}.`, 'success');
  };

  const revokeInvitation = async (invitation) => {
    try {
      await apiFetch(`/staff/invitations/${invitation.id}`, { method: 'DELETE' });
      await loadAll();
      toast('Invitation revoked.', 'info');
    } catch (err) { toast(err.message || 'Failed to revoke invitation', 'error'); }
  };

  const resendInvitation = async (invitation) => {
    try {
      await apiFetch(`/staff/invitations/${invitation.id}/resend`, { method: 'POST' });
      await loadAll();
      toast(`Invitation resent to ${invitation.email}.`, 'success');
    } catch (err) { toast(err.message || 'Failed to resend invitation', 'error'); }
  };

  const updateMembership = async (membership, patch) => {
    try {
      await apiFetch(`/staff/memberships/${membership.id}`, { method: 'PUT', body: patch });
      await loadAll();
      toast('Staff access permissions updated.', 'success');
    } catch (err) { toast(err.message || 'Failed to update staff access', 'error'); }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === staff.length && staff.length > 0) setSelectedIds([]);
    else setSelectedIds(staff.map((s) => s.id));
  };
  const toggleSelect = (id) => setSelectedIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const sendBulkMessage = async (channel, messageText) => {
    const recipients = staff.filter((s) => selectedIds.includes(s.id));
    try {
      await apiFetch('/communications/broadcasts', {
        method: 'POST',
        body: {
          subject: channel,
          body: messageText,
          audience: `Selected Staff — ${recipients.length} member(s)`,
          channels: [channel],
          scheduleType: 'immediate',
        },
      });
      toast(`${channel} logged for ${recipients.length} staff member(s).`, 'success');
    } catch (err) {
      toast(err.message || `Failed to send ${channel}`, 'error');
    }
    setSelectedIds([]);
  };

  const presentTodayCount = attendanceRows.filter((a) => a.status === 'Present' || a.status === 'Half Day').length;
  const pendingLeaves = rawLeaves.filter((l) => l.status === 'Pending');
  const totalNetPayroll = payrollRows.reduce((sum, p) => sum + Number(p.net_salary || 0), 0);
  const totalPaidPayroll = payrollRows.filter((p) => p.status === 'Paid').reduce((sum, p) => sum + Number(p.net_salary || 0), 0);

  if (loading) {
    return <div className="p-10 text-center text-sm text-[#58685F]">Loading Clinic HRMS…</div>;
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#244C40] bg-[#EBF1EE] border border-[#C8D9CE] px-3 py-1 rounded-full mb-2">
            <Building2 className="w-3.5 h-3.5" /> Clinic HRMS &amp; Payroll
          </span>
          <h1 className="text-2xl font-extrabold text-[#26352F] font-display">Staff, Attendance &amp; Payroll</h1>
          <p className="text-sm text-[#58685F] mt-0.5">
            Onboard team members with instant login emails, manage working hours, track leaves, and run monthly payroll.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative" ref={actionsMenuRef}>
            <button onClick={() => setShowActionsMenu(!showActionsMenu)} className="btn-secondary">
              Broadcast <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {showActionsMenu && (
              <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 w-56 bg-white rounded-xl shadow-xl border border-[#E5E9E3] py-2 z-50">
                <p className="px-3.5 py-1 text-[10px] font-bold text-[#58685F] uppercase tracking-wider">Bulk Notice</p>
                {['Bulk Email', 'Push Notification', 'WhatsApp Message'].map((ch) => (
                  <button key={ch} onClick={() => {
                    setShowActionsMenu(false);
                    if (!selectedIds.length) { toast('Select at least one staff member first.', 'error'); return; }
                    setBulkModalParams({ isOpen: true, channel: ch });
                  }} className="w-full text-left px-4 py-2 text-sm font-semibold text-[#26352F] hover:bg-[#F6F4EC] flex items-center gap-2.5">
                    <Mail className="w-4 h-4 text-[#244C40]" /> {ch}
                  </button>
                ))}
              </div>
            )}
          </div>
          {summary.canManageAccess && (
            <button onClick={() => setShowInvite(true)} className="btn-outline">
              <KeyRound className="w-4 h-4" /> Invite Link
            </button>
          )}
          <button onClick={() => setShowAdd(true)} className="btn-primary">
            <UserPlus className="w-4 h-4" /> Add Staff &amp; Send Login
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: 'Active Team', value: `${staff.filter((s) => s.status === 'On Duty').length} / ${staff.length}`, sub: 'On duty roster', icon: Users, tone: 'bg-[#EBF1EE] text-[#244C40]' },
          { label: 'Present on Date', value: presentTodayCount, sub: attendanceDate, icon: CalendarCheck, tone: 'bg-[#EDF6F2] text-[#2E7D5B]' },
          { label: 'Monthly Salary Budget', value: formatCurrency(summary.monthlyPayrollBudget || 0, 'INR'), sub: `${formatCurrency(totalPaidPayroll, 'INR')} paid (${payrollMonth})`, icon: Wallet, tone: 'bg-[#FBF2F1] text-[#824B45]' },
          { label: 'Pending Leaves', value: pendingLeaves.length, sub: `${invitations.filter((i) => i.status === 'pending').length} pending invites`, icon: Clock, tone: 'bg-[#FBF5EA] text-[#8F601C]' },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="bg-white rounded-2xl border border-[#E5E9E3] p-4 sm:p-5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#58685F]">{kpi.label}</span>
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${kpi.tone}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="text-xl sm:text-2xl font-extrabold text-[#26352F] mt-2 tabular-nums">{kpi.value}</div>
              <p className="text-[11px] text-[#58685F] mt-0.5 truncate">{kpi.sub}</p>
            </div>
          );
        })}
      </div>

      {/* HRMS Workspace Tabs */}
      <div className="bg-white rounded-2xl border border-[#E5E9E3] shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between border-b border-[#E5E9E3] bg-[#FCFBF8] px-2 sm:px-4">
          <div className="flex overflow-x-auto hide-scrollbar">
            {[
              ['staff', 'Team & Salary', staff.length],
              ['attendance', 'Attendance & Hours', attendanceRows.length],
              ['payroll', 'Payroll & Slips', payrollRows.length],
              ['leaves', 'Leave Requests', pendingLeaves.length],
              ['access', 'Access & Activity', memberships.length],
            ].map(([key, label, count]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`px-4 sm:px-5 py-3.5 text-xs sm:text-sm font-bold whitespace-nowrap flex items-center gap-2 border-b-2 transition-colors ${
                  tab === key ? 'border-[#244C40] text-[#244C40] bg-white' : 'border-transparent text-[#58685F] hover:text-[#26352F]'
                }`}
              >
                {label}
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${tab === key ? 'bg-[#EBF1EE] text-[#244C40]' : 'bg-[#F0EFE9] text-[#58685F]'}`}>
                  {count}
                </span>
              </button>
            ))}
          </div>

          {tab === 'staff' && staff.length > 0 && (
            <label className="hidden sm:flex items-center gap-2 cursor-pointer text-xs font-semibold text-[#58685F] py-2 pr-2">
              <input type="checkbox" className="accent-[#244C40] w-4 h-4" checked={selectedIds.length === staff.length} onChange={toggleSelectAll} />
              Select All ({selectedIds.length})
            </label>
          )}
        </div>

        {/* TAB 1: TEAM & COMPENSATION */}
        {tab === 'staff' && (
          <div className="divide-y divide-[#F0EFE9]">
            {staff.length === 0 ? (
              <div className="text-center py-14 px-4">
                <Users className="w-10 h-10 text-[#789985] mx-auto mb-3" />
                <p className="font-bold text-[#26352F]">No team members added yet</p>
                <p className="text-xs text-[#58685F] mt-1">Click &ldquo;Add Staff &amp; Send Login&rdquo; to onboard nurses, receptionists, or billing staff with salary &amp; working hours.</p>
                <button onClick={() => setShowAdd(true)} className="btn-primary mt-4">Add First Team Member</button>
              </div>
            ) : staff.map((s) => (
              <div key={s.id} className="p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center gap-4 hover:bg-[#FCFBF8] transition-colors">
                <div className="flex items-start gap-3.5 flex-1 min-w-0">
                  <input type="checkbox" className="mt-2 accent-[#244C40] w-4 h-4 shrink-0" checked={selectedIds.includes(s.id)} onChange={() => toggleSelect(s.id)} />
                  <div className="w-12 h-12 rounded-2xl bg-[#EBF1EE] text-[#244C40] font-extrabold text-sm flex items-center justify-center shrink-0 border border-[#C8D9CE]">
                    {s.avatar}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-[#26352F] text-base">{s.name}</h3>
                      {s.employee_code && <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#F6F4EC] border border-[#E5E9E3] text-[#58685F]">{s.employee_code}</span>}
                      <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${s.status === 'On Duty' ? 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]' : 'bg-[#F0EFE9] text-[#58685F] border-[#E5E9E3]'}`}>{s.status}</span>
                      <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${s.staff_user_id ? 'bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE]' : 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]'}`}>
                        {s.staff_user_id ? 'Login Active' : 'No Login Yet'}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#244C40]">
                      {s.role} • {s.department || 'Clinical Support'} • {s.employment_type || 'Full-Time'}
                    </p>
                    <p className="text-xs text-[#58685F] break-all">{s.email || 'Email not set'} {s.phone ? `• ${s.phone}` : ''}</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-[#58685F]">
                      <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-[#789985]" /> {s.shift} ({s.work_start_time || '09:00'}–{s.work_end_time || '17:00'}, {s.weekly_hours || 48}h/wk)</span>
                      <span className="inline-flex items-center gap-1"><CalendarDays className="w-3.5 h-3.5 text-[#789985]" /> {(s.working_days || ['Mon','Tue','Wed','Thu','Fri','Sat']).join(', ')}</span>
                      <span className="inline-flex items-center gap-1 font-bold text-[#26352F]">
                        <Wallet className="w-3.5 h-3.5 text-[#244C40]" />
                        {Number(s.base_salary || 0) > 0 ? `${formatCurrency(s.netEstimate, s.salary_currency || 'INR')} net / ${s.salary_type || 'Monthly'}` : 'Salary not set'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 xl:pl-0">
                  <button
                    onClick={() => sendCredentials(s)}
                    disabled={sendingCredId === s.id || !s.email}
                    className="btn-outline text-xs h-9 px-3"
                    title="Send or reset staff login details via email"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {sendingCredId === s.id ? 'Sending…' : s.staff_user_id ? 'Resend Login' : 'Send Login'}
                  </button>
                  <button onClick={() => toggleStatus(s)} className="btn-secondary text-xs h-9 px-3">
                    {s.status === 'On Duty' ? 'Mark Off Duty' : 'Mark On Duty'}
                  </button>
                  <button onClick={() => setEditTarget(s)} className="w-9 h-9 rounded-xl border border-[#E5E9E3] bg-white hover:bg-[#F6F4EC] text-[#244C40] flex items-center justify-center" title="Edit HRMS Profile & Salary">
                    <Pencil className="w-4 h-4" />
                  </button>
                  {s.phone && (
                    <a href={`tel:${s.phone}`} className="w-9 h-9 rounded-xl border border-[#E5E9E3] bg-white hover:bg-[#EDF6F2] text-[#244C40] flex items-center justify-center" title="Call">
                      <Phone className="w-4 h-4" />
                    </a>
                  )}
                  <button onClick={() => setRemoveTarget(s)} className="w-9 h-9 rounded-xl border border-[#ECCACA] bg-[#FBF0F0] text-[#9E3A38] hover:bg-[#F6E0E0] flex items-center justify-center" title="Deactivate Staff">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 2: ATTENDANCE & WORKING HOURS */}
        {tab === 'attendance' && (
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F6F4EC] border border-[#E5E9E3] rounded-2xl p-4">
              <div className="flex items-center gap-3">
                <label className="text-xs font-bold text-[#26352F]">Attendance Date:</label>
                <input
                  type="date"
                  value={attendanceDate}
                  onChange={(e) => setAttendanceDate(e.target.value)}
                  className="crm-input w-auto bg-white"
                />
              </div>
              <button onClick={markAllPresent} className="btn-primary text-xs">
                <CheckCircle2 className="w-4 h-4" /> Mark All On-Duty Present
              </button>
            </div>

            {staff.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#58685F]">Add team members first to track daily attendance.</p>
            ) : (
              <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden">
                {staff.map((m) => {
                  const rec = attendanceByStaff.get(m.id);
                  const draft = attendanceDrafts[m.id] || {};
                  const currentStatus = draft.status ?? rec?.status ?? '';
                  const checkIn = draft.checkInTime ?? rec?.check_in_time ?? m.work_start_time ?? '09:00';
                  const checkOut = draft.checkOutTime ?? rec?.check_out_time ?? m.work_end_time ?? '17:00';
                  const liveHours = currentStatus === 'Present' ? calcHours(checkIn, checkOut) : currentStatus === 'Half Day' ? 4 : Number(rec?.hours_worked || 0);

                  return (
                    <div key={m.id} className="p-4 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-[#26352F]">{m.name}</span>
                          <span className="text-xs text-[#58685F]">({m.role})</span>
                          {rec && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#EBF1EE] text-[#244C40]">
                              Saved: {rec.status} ({rec.hours_worked}h)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#58685F] mt-0.5">Scheduled: {m.work_start_time || '09:00'}–{m.work_end_time || '17:00'}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex flex-wrap gap-1">
                          {ATTENDANCE_STATUSES.map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => {
                                setAttendanceDrafts((p) => ({ ...p, [m.id]: { ...p[m.id], status: st } }));
                                saveAttendanceRow(m, st);
                              }}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                                currentStatus === st
                                  ? 'bg-[#244C40] text-white border-[#244C40]'
                                  : 'bg-[#FCFBF8] text-[#58685F] border-[#E5E9E3] hover:border-[#244C40]'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <input
                            type="time"
                            value={checkIn}
                            onChange={(e) => setAttendanceDrafts((p) => ({ ...p, [m.id]: { ...p[m.id], checkInTime: e.target.value } }))}
                            className="border border-[#E5E9E3] rounded-lg px-2 py-1 text-xs"
                          />
                          <span className="text-xs text-[#58685F]">–</span>
                          <input
                            type="time"
                            value={checkOut}
                            onChange={(e) => setAttendanceDrafts((p) => ({ ...p, [m.id]: { ...p[m.id], checkOutTime: e.target.value } }))}
                            className="border border-[#E5E9E3] rounded-lg px-2 py-1 text-xs"
                          />
                          <span className="text-xs font-bold text-[#244C40] min-w-[44px] text-right">{liveHours}h</span>
                          <button onClick={() => saveAttendanceRow(m)} className="btn-secondary text-xs h-8 px-2.5">Save</button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PAYROLL & SALARY SLIPS */}
        {tab === 'payroll' && (
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F6F4EC] border border-[#E5E9E3] rounded-2xl p-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-bold text-[#26352F]">Pay Period:</label>
                <input
                  type="month"
                  value={payrollMonth}
                  onChange={(e) => setPayrollMonth(e.target.value)}
                  className="crm-input w-auto bg-white"
                />
                <span className="text-xs text-[#58685F]">
                  Net Total: <strong className="text-[#244C40]">{formatCurrency(totalNetPayroll, 'INR')}</strong> • Paid: <strong className="text-[#2E7D5B]">{formatCurrency(totalPaidPayroll, 'INR')}</strong>
                </span>
              </div>
              <button onClick={handleGeneratePayroll} disabled={generatingPayroll} className="btn-primary text-xs">
                <Wallet className="w-4 h-4" /> {generatingPayroll ? 'Calculating…' : 'Generate / Sync Payroll'}
              </button>
            </div>

            {payrollRows.length === 0 ? (
              <div className="py-12 text-center">
                <Wallet className="w-10 h-10 text-[#789985] mx-auto mb-2" />
                <p className="font-bold text-sm text-[#26352F]">No payroll generated for {payrollMonth}</p>
                <p className="text-xs text-[#58685F] mt-1">Set staff salaries in Team &amp; Salary, then click &ldquo;Generate / Sync Payroll&rdquo;.</p>
              </div>
            ) : (
              <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden">
                {payrollRows.map((p) => {
                  const curr = p.salary_currency || 'INR';
                  const member = staffById.get(p.staff_id) || p.staffProfile;
                  return (
                    <div key={p.id} className="p-4 sm:p-5 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-[#26352F]">{p.staffName}</h3>
                          <span className="text-xs text-[#58685F]">{p.staffRole}</span>
                          <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                            p.status === 'Paid'
                              ? 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]'
                              : p.status === 'Processed'
                                ? 'bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE]'
                                : 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]'
                          }`}>
                            {p.status}
                          </span>
                        </div>
                        <p className="text-xs text-[#58685F]">
                          Attendance: {p.present_days} Present • {p.leave_days} Leave • {p.absent_days} Absent • {p.overtime_hours}h Overtime
                        </p>
                        <p className="text-xs text-[#58685F]">
                          Base {formatCurrency(p.base_salary, curr)} + Allow. {formatCurrency(p.allowances, curr)}
                          {Number(p.bonus || 0) > 0 ? ` + Bonus ${formatCurrency(p.bonus, curr)}` : ''}
                          {Number(p.overtime_pay || 0) > 0 ? ` + OT ${formatCurrency(p.overtime_pay, curr)}` : ''}
                          {(Number(p.deductions || 0) + Number(p.loss_of_pay_deduction || 0)) > 0
                            ? ` − Ded. ${formatCurrency(Number(p.deductions || 0) + Number(p.loss_of_pay_deduction || 0), curr)}`
                            : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <div className="text-right mr-2">
                          <p className="text-[10px] font-bold uppercase text-[#58685F]">Net Payable</p>
                          <p className="text-lg font-extrabold text-[#244C40]">{formatCurrency(p.net_salary, curr)}</p>
                        </div>
                        <button
                          onClick={() => openPayslipPrintWindow({ payroll: p, staff: member, clinicName: user?.name ? `${user.name} Clinic` : 'HealNari Partner Clinic' })}
                          className="btn-secondary text-xs h-9 px-3"
                        >
                          <Printer className="w-3.5 h-3.5" /> Salary Slip
                        </button>
                        <button onClick={() => setPayrollTarget(p)} className="btn-primary text-xs h-9 px-3">
                          {p.status === 'Paid' ? 'View / Edit' : 'Adjust & Pay'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: LEAVE MANAGEMENT */}
        {tab === 'leaves' && (
          <div className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-[#58685F]">
                Approving a leave request automatically updates daily attendance as <strong>On Leave</strong>.
              </p>
              <button onClick={() => setShowLogLeave(true)} disabled={staff.length === 0} className="btn-primary text-xs">
                + Log Leave Request
              </button>
            </div>

            {staff.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {staff.map((m) => {
                  const used = rawLeaves
                    .filter((l) => l.staff_id === m.id && l.status === 'Approved')
                    .reduce((acc, l) => acc + Number(l.days_count || 1), 0);
                  const quota = Number(m.annual_leave_quota || 18);
                  return (
                    <div key={m.id} className="bg-[#FCFBF8] border border-[#E5E9E3] rounded-xl p-3 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold text-[#26352F]">{m.name}</p>
                        <p className="text-[#58685F]">{m.role}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-extrabold text-[#244C40]">{Math.max(0, quota - used)} / {quota} days</p>
                        <p className="text-[11px] text-[#58685F]">Remaining</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden">
              {rawLeaves.length === 0 ? (
                <div className="py-10 text-center text-sm text-[#58685F]">No leave requests recorded yet.</div>
              ) : rawLeaves.map((l) => {
                const member = staffById.get(l.staff_id);
                return (
                  <div key={l.id} className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#26352F]">{member?.name || 'Staff Member'}</span>
                        <span className="text-xs font-semibold text-[#244C40] bg-[#EBF1EE] px-2 py-0.5 rounded-full">{l.leave_type}</span>
                        <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                          l.status === 'Approved' ? 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]'
                            : l.status === 'Rejected' ? 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]'
                              : 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]'
                        }`}>{l.status}</span>
                      </div>
                      <p className="text-xs text-[#58685F] mt-1">
                        {l.from_date} → {l.to_date} ({l.days_count || 1} day{Number(l.days_count || 1) === 1 ? '' : 's'})
                        {l.applied_by_staff ? ' • Applied via Staff Portal' : ''}
                      </p>
                      {l.reason && <p className="text-xs text-[#26352F] mt-1 italic">&ldquo;{l.reason}&rdquo;</p>}
                    </div>

                    {l.status === 'Pending' && (
                      <div className="flex gap-2 shrink-0">
                        <button onClick={() => handleLeaveDecision(l.id, false)} className="btn-danger text-xs h-9 px-3">
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                        <button onClick={() => handleLeaveDecision(l.id, true)} className="btn-primary text-xs h-9 px-3">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 5: ACCESS, INVITATIONS & ACTIVITY */}
        {tab === 'access' && (
          <div className="p-4 sm:p-6 space-y-6">
            <div>
              <h3 className="text-sm font-bold text-[#26352F] mb-3 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#244C40]" /> Active Portal Memberships ({memberships.length})
              </h3>
              {memberships.length === 0 ? (
                <p className="text-xs text-[#58685F] bg-[#FCFBF8] p-4 rounded-xl border border-[#E5E9E3]">No active portal memberships yet. Adding staff with email automatically provisions active access.</p>
              ) : (
                <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden">
                  {memberships.map((member) => (
                    <div key={member.id} className="p-4 bg-white flex flex-col lg:flex-row lg:items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-sm text-[#26352F]">{member.fullName}</p>
                        <p className="text-xs text-[#58685F] break-all">{member.staff_email} • {member.designation}</p>
                        <p className="text-[11px] text-[#58685F] mt-1">
                          Permissions: {(member.permissions || []).map((p) => p.replaceAll('.', ' ').replaceAll('_', ' ')).join(' · ')}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <select disabled={!member.canManage} value={member.role_key} onChange={(e) => updateMembership(member, { roleKey: e.target.value })} className="crm-input w-auto text-xs h-9">
                          <option value="receptionist">Receptionist</option>
                          <option value="clinic_assistant">Clinic Assistant</option>
                          <option value="nurse">Nurse</option>
                          <option value="billing">Billing</option>
                        </select>
                        <select disabled={!member.canManage} value={member.status} onChange={(e) => updateMembership(member, { status: e.target.value })} className="crm-input w-auto text-xs h-9">
                          <option value="active">Active</option>
                          <option value="inactive">Inactive</option>
                          <option value="revoked">Revoked</option>
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {invitations.length > 0 && (
              <div>
                <h3 className="text-sm font-bold text-[#26352F] mb-3">Self-Setup Invitation Links ({invitations.length})</h3>
                <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden">
                  {invitations.map((invite) => (
                    <div key={invite.id} className="p-4 bg-white flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-sm text-[#26352F]">{invite.full_name}</p>
                        <p className="text-xs text-[#58685F] break-all">{invite.email} • {invite.designation}</p>
                      </div>
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#F6F4EC] text-[#244C40]">{invite.status}</span>
                      {invite.status !== 'accepted' && invite.status !== 'revoked' && (
                        <button onClick={() => resendInvitation(invite)} className="btn-outline text-xs h-8 px-3">Resend</button>
                      )}
                      {invite.status === 'pending' && (
                        <button onClick={() => revokeInvitation(invite)} className="btn-danger text-xs h-8 px-3">Revoke</button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h3 className="text-sm font-bold text-[#26352F] mb-3">HR &amp; Access Audit Log</h3>
              <div className="divide-y divide-[#F0EFE9] border border-[#E5E9E3] rounded-2xl overflow-hidden max-h-80 overflow-y-auto">
                {activity.length === 0 ? (
                  <p className="p-4 text-xs text-[#58685F]">No activity logged yet.</p>
                ) : activity.map((event) => (
                  <div key={event.id} className="p-3.5 bg-white flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-bold text-[#26352F] capitalize">{event.action.replaceAll('_', ' ')}</p>
                      <p className="text-[#58685F]">{event.membership?.staff_email || event.actor?.full_name || 'Clinic Owner'}</p>
                    </div>
                    <span className="text-[#58685F] shrink-0">{new Date(event.created_at).toLocaleString('en-IN')}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <StaffHrmsModal isOpen={showAdd} onClose={() => setShowAdd(false)} onSave={addStaff} existing={null} />
      <StaffHrmsModal isOpen={!!editTarget} onClose={() => setEditTarget(null)} onSave={updateStaff} existing={editTarget} />
      <InviteStaffModal isOpen={showInvite} onClose={() => setShowInvite(false)} onInvite={inviteStaff} />
      <LogLeaveModal isOpen={showLogLeave} onClose={() => setShowLogLeave(false)} staffList={staff} onSubmit={handleCreateLeave} />
      <PayrollModal payroll={payrollTarget} isOpen={!!payrollTarget} onClose={() => setPayrollTarget(null)} onSave={handleUpdatePayroll} />
      <ConfirmModal
        isOpen={!!removeTarget}
        onClose={() => setRemoveTarget(null)}
        onConfirm={removeStaff}
        title={`Deactivate ${removeTarget?.name}?`}
        message={`${removeTarget?.name} will be marked Off Duty and their portal login access for your clinic will be revoked. Historical attendance and payroll records remain preserved.`}
        confirmLabel="Deactivate Staff"
        confirmStyle="danger"
      />
      <BulkMessageModal
        isOpen={bulkModalParams.isOpen}
        onClose={() => setBulkModalParams({ isOpen: false, channel: '' })}
        channel={bulkModalParams.channel}
        selectedCount={selectedIds.length}
        onSend={(msg) => sendBulkMessage(bulkModalParams.channel, msg)}
      />
    </div>
  );
}

export default DoctorStaff;
