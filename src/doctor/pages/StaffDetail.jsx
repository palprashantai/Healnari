import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar as CalendarIcon,
  CalendarCheck,
  Clock,
  CreditCard,
  FileText,
  Mail,
  Pencil,
  Printer,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
  Plus,
  Building2,
  UserCheck,
  History,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import { Modal } from '../../components/Modal.jsx';
import { DashboardSkeleton } from '../../components/ui/Skeletons.jsx';
import { LIFECYCLE_STATUS_STYLE, ROLE_TEMPLATES } from '../../lib/staffRbac.js';
import { openPayslipPrintWindow } from '../../lib/payslipPrint.js';
import { StaffWizardModal } from '../components/staff/StaffWizardModal.jsx';

const LIFECYCLE_OPTIONS = [
  'Draft',
  'Invited',
  'Active',
  'On Leave',
  'Suspended',
  'Resigned',
  'Terminated',
  'Deactivated',
];

const ATT_CELL_STYLE = {
  Present: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
  'Half Day': 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  'On Leave': 'bg-[#FBF2F1] text-[#824B45] border-[#EED4D0]',
  Absent: 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]',
  'Week Off': 'bg-[#F6F4EC] text-[#58685F] border-[#E5E9E3]',
  Holiday: 'bg-[#EBF1EE] text-[#244C40] border-[#C8D9CE]',
};

const PAYROLL_BADGE = {
  Draft: 'bg-[#F0EFE9] text-[#58685F] border-[#E5E9E3]',
  Processed: 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  Paid: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
};

const WEEKDAYS_MON_FIRST = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function currentMonthStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonth(monthStr, delta) {
  const [yr, mo] = monthStr.split('-').map(Number);
  const next = new Date(yr, mo - 1 + delta, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
}

function fmtMoney(amount, currency = 'INR') {
  const symbol = currency === 'USD' ? '$' : '₹';
  return `${symbol}${Number(amount || 0).toLocaleString('en-IN')}`;
}

export default function DoctorStaffDetail() {
  const { staffId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();

  const [tab, setTab] = useState('calendar');
  const [month, setMonth] = useState(currentMonthStr);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [roles, setRoles] = useState([]);
  const [wizardOpen, setWizardOpen] = useState(false);

  // Lifecycle state
  const [nextStatus, setNextStatus] = useState('Active');
  const [reason, setReason] = useState('');
  const [lifecycleBusy, setLifecycleBusy] = useState(false);

  // Attendance Day Edit Modal
  const [dayModal, setDayModal] = useState(null);
  const [dayForm, setDayForm] = useState({
    status: 'Present',
    checkInTime: '09:00',
    checkOutTime: '17:00',
    overtimeHours: 0,
    notes: '',
  });
  const [dayBusy, setDayBusy] = useState(false);

  // Compensation & Bank Form
  const [compForm, setCompForm] = useState({
    salaryType: 'Monthly',
    baseSalary: 0,
    allowances: 0,
    defaultDeductions: 0,
    salaryCurrency: 'INR',
    payDay: 1,
    bankAccountHolder: '',
    bankName: '',
    bankAccountLast4: '',
    bankIfsc: '',
    upiId: '',
  });
  const [compBusy, setCompBusy] = useState(false);

  // Payslip Generator
  const [slipForm, setSlipForm] = useState({
    payPeriod: currentMonthStr(),
    bonus: 0,
    overtimePay: 0,
    deductions: '',
    status: 'Draft',
    paymentMethod: 'Bank Transfer',
    paymentReference: '',
    notes: '',
  });
  const [slipBusy, setSlipBusy] = useState(false);

  // Inline Task Creation
  const [taskForm, setTaskForm] = useState({
    title: '',
    category: 'Operations',
    priority: 'Medium',
    dueDate: '',
  });
  const [taskBusy, setTaskBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const [detRes, rolesRes] = await Promise.all([
        apiFetch(`/staff/${staffId}/detail?month=${month}`),
        apiFetch('/staff/roles').catch(() => []),
      ]);
      setDetail(detRes);
      setRoles(Array.isArray(rolesRes) ? rolesRes : []);
      const s = detRes?.staff;
      if (s) {
        setNextStatus(s.lifecycle_status || (s.status === 'On Duty' ? 'Active' : 'Deactivated'));
        setCompForm({
          salaryType: s.salary_type || 'Monthly',
          baseSalary: Number(s.base_salary || 0),
          allowances: Number(s.allowances || 0),
          defaultDeductions: Number(s.default_deductions || 0),
          salaryCurrency: s.salary_currency || 'INR',
          payDay: Number(s.pay_day || 1),
          bankAccountHolder: s.bank_account_holder || '',
          bankName: s.bank_name || '',
          bankAccountLast4: s.bank_account_last4 || '',
          bankIfsc: s.bank_ifsc || '',
          upiId: s.upi_id || '',
        });
      }
    } catch (err) {
      toast(err.message || 'Unable to load staff profile detail', 'error');
    } finally {
      setLoading(false);
    }
  }, [staffId, month, toast]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const calendarCells = useMemo(() => {
    const [yr, mo] = month.split('-').map(Number);
    const daysInMonth = new Date(yr, mo, 0).getDate();
    const firstDowJs = new Date(yr, mo - 1, 1).getDay(); // 0=Sun
    const leadingBlanks = (firstDowJs + 6) % 7; // Mon=0..Sun=6
    const attByDate = new Map((detail?.attendance || []).map((a) => [a.attendance_date, a]));

    const cells = [];
    for (let i = 0; i < leadingBlanks; i += 1) {
      cells.push({ blank: true, key: `b-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = `${month}-${String(day).padStart(2, '0')}`;
      cells.push({
        blank: false,
        key: dateStr,
        day,
        dateStr,
        record: attByDate.get(dateStr) || null,
      });
    }
    return cells;
  }, [month, detail]);

  if (loading && !detail) {
    return (
      <div className="space-y-4">
        <button onClick={() => navigate('/doctor-dashboard/staff')} className="btn-secondary text-xs h-9 px-3">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Staff Directory
        </button>
        <DashboardSkeleton />
      </div>
    );
  }

  if (!detail?.staff) {
    return (
      <div className="bg-white rounded-2xl border border-[#E5E9E3] p-8 text-center space-y-3">
        <p className="font-bold text-[#26352F]">Staff member not found.</p>
        <button onClick={() => navigate('/doctor-dashboard/staff')} className="btn-primary text-xs">
          Return to Staff Directory
        </button>
      </div>
    );
  }

  const { staff, membership, invitations, attendance, attendanceSummary, leaves, leaveQuota, tasks, payroll, activity } = detail;
  const tpl =
    ROLE_TEMPLATES[staff.role_key] ||
    (staff.role_key === 'clinic_assistant' ? ROLE_TEMPLATES.nurse : ROLE_TEMPLATES.custom);
  const currentStatus = staff.lifecycle_status || (staff.status === 'On Duty' ? 'Active' : 'Deactivated');
  const avatar = (staff.name || 'S')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  const openDayEditor = (dateStr, rec) => {
    setDayModal(dateStr);
    setDayForm({
      status: rec?.status || 'Present',
      checkInTime: rec?.check_in_time || staff.work_start_time || '09:00',
      checkOutTime: rec?.check_out_time || staff.work_end_time || '17:00',
      overtimeHours: Number(rec?.overtime_hours || 0),
      notes: rec?.notes || '',
    });
  };

  const handleSaveDayAttendance = async (e) => {
    e.preventDefault();
    setDayBusy(true);
    try {
      await apiFetch('/staff/attendance', {
        method: 'POST',
        body: {
          staffId: staff.id,
          attendanceDate: dayModal,
          status: dayForm.status,
          checkInTime: dayForm.status === 'Present' || dayForm.status === 'Half Day' ? dayForm.checkInTime : undefined,
          checkOutTime: dayForm.status === 'Present' ? dayForm.checkOutTime : undefined,
          overtimeHours: Number(dayForm.overtimeHours || 0),
          notes: dayForm.notes || undefined,
        },
      });
      toast(`Attendance updated for ${dayModal}.`, 'success');
      setDayModal(null);
      await loadDetail();
    } catch (err) {
      toast(err.message || 'Unable to save attendance', 'error');
    } finally {
      setDayBusy(false);
    }
  };

  const handleReviewCorrection = async (attendanceId, decision) => {
    try {
      await apiFetch(`/staff/attendance/${attendanceId}/correction`, {
        method: 'PUT',
        body: { decision },
      });
      toast(`Correction ${decision.toLowerCase()}.`, 'success');
      await loadDetail();
    } catch (err) {
      toast(err.message || 'Unable to review correction', 'error');
    }
  };

  const handleSaveCompensation = async (e) => {
    e.preventDefault();
    setCompBusy(true);
    try {
      await apiFetch(`/staff/${staff.id}`, {
        method: 'PUT',
        body: {
          salaryType: compForm.salaryType,
          baseSalary: Number(compForm.baseSalary || 0),
          allowances: Number(compForm.allowances || 0),
          defaultDeductions: Number(compForm.defaultDeductions || 0),
          salaryCurrency: compForm.salaryCurrency,
          payDay: Number(compForm.payDay || 1),
          bankAccountHolder: compForm.bankAccountHolder,
          bankName: compForm.bankName,
          bankAccountLast4: compForm.bankAccountLast4,
          bankIfsc: compForm.bankIfsc,
          upiId: compForm.upiId,
        },
      });
      toast('Salary structure & payout details saved.', 'success');
      await loadDetail();
    } catch (err) {
      toast(err.message || 'Unable to save compensation', 'error');
    } finally {
      setCompBusy(false);
    }
  };

  const handleGenerateSlip = async (e) => {
    e.preventDefault();
    setSlipBusy(true);
    try {
      await apiFetch(`/staff/${staff.id}/payroll`, {
        method: 'POST',
        body: {
          payPeriod: slipForm.payPeriod,
          bonus: Number(slipForm.bonus || 0),
          overtimePay: Number(slipForm.overtimePay || 0),
          deductions: slipForm.deductions === '' ? undefined : Number(slipForm.deductions),
          status: slipForm.status,
          paymentMethod: slipForm.paymentMethod || undefined,
          paymentReference: slipForm.paymentReference || undefined,
          notes: slipForm.notes || undefined,
        },
      });
      toast(`Payslip generated for ${slipForm.payPeriod}.`, 'success');
      await loadDetail();
    } catch (err) {
      toast(err.message || 'Unable to generate payslip', 'error');
    } finally {
      setSlipBusy(false);
    }
  };

  const handleUpdateSlipStatus = async (slipId, status) => {
    try {
      await apiFetch(`/staff/payroll/${slipId}`, {
        method: 'PUT',
        body: { status },
      });
      toast(`Payslip marked ${status}.`, 'success');
      await loadDetail();
    } catch (err) {
      toast(err.message || 'Unable to update payslip', 'error');
    }
  };

  const handleLeaveDecision = async (leaveId, status) => {
    try {
      await apiFetch(`/staff/leaves/${leaveId}`, {
        method: 'PUT',
        body: { status },
      });
      toast(`Leave ${status.toLowerCase()}.`, 'success');
      await loadDetail();
    } catch (err) {
      toast(err.message || 'Unable to review leave', 'error');
    }
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    if (!taskForm.title.trim()) return;
    setTaskBusy(true);
    try {
      await apiFetch('/staff/tasks', {
        method: 'POST',
        body: {
          staffId: staff.id,
          title: taskForm.title,
          category: taskForm.category,
          priority: taskForm.priority,
          dueDate: taskForm.dueDate || undefined,
        },
      });
      setTaskForm({ title: '', category: 'Operations', priority: 'Medium', dueDate: '' });
      toast('Task assigned.', 'success');
      await loadDetail();
    } catch (err) {
      toast(err.message || 'Unable to create task', 'error');
    } finally {
      setTaskBusy(false);
    }
  };

  const handleLifecycleUpdate = async () => {
    setLifecycleBusy(true);
    try {
      await apiFetch(`/staff/${staff.id}`, {
        method: 'PUT',
        body: { lifecycleStatus: nextStatus, deactivationReason: reason },
      });
      toast(`Lifecycle status updated to ${nextStatus}.`, 'success');
      setReason('');
      await loadDetail();
    } catch (err) {
      toast(err.message || 'Unable to update status', 'error');
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleSendInvite = async () => {
    try {
      await apiFetch(`/staff/${staff.id}/send-invitation`, { method: 'POST' });
      toast('Secure 7-day invitation emailed.', 'success');
      await loadDetail();
    } catch (err) {
      toast(err.message || 'Unable to send invite', 'error');
    }
  };

  const handleWizardUpdate = async (payload) => {
    await apiFetch(`/staff/${staff.id}`, { method: 'PUT', body: payload });
    toast('Staff HRMS profile updated.', 'success');
    await loadDetail();
  };

  const permsMap = membership?.permissions_map || tpl?.permissionsMap || {};

  return (
    <div className="space-y-5 pb-16 animate-fade-in">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => navigate('/doctor-dashboard/staff')}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#244C40] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Staff Directory
        </button>
        <div className="flex flex-wrap gap-2">
          {!staff.staff_user_id && staff.email && (
            <button onClick={handleSendInvite} className="btn-outline text-xs h-9 px-3.5">
              <Mail className="w-3.5 h-3.5" /> Send 7-Day Invite
            </button>
          )}
          <button onClick={() => setWizardOpen(true)} className="btn-primary text-xs h-9 px-4">
            <Pencil className="w-3.5 h-3.5" /> Edit Staff Profile
          </button>
        </div>
      </div>

      {/* Staff Hero Summary Card */}
      <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[#EBF1EE] text-[#244C40] font-extrabold text-xl flex items-center justify-center border border-[#C8D9CE] shrink-0">
              {avatar}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-extrabold text-[#26352F] font-display">{staff.name}</h1>
                {staff.employee_code && (
                  <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-lg bg-[#F6F4EC] border border-[#E5E9E3] text-[#26352F]">
                    {staff.employee_code}
                  </span>
                )}
                <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${LIFECYCLE_STATUS_STYLE[currentStatus] || LIFECYCLE_STATUS_STYLE.Active}`}>
                  {currentStatus}
                </span>
              </div>
              <p className="text-sm text-[#58685F]">
                <strong className="text-[#244C40]">{staff.role}</strong> • {staff.department || 'Clinical Support'} • {staff.employment_type || 'Full-Time'}
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#58685F]">
                <span>{staff.email || 'No email'}</span>
                {staff.phone && <span>{staff.phone}</span>}
                <span>Joined: {staff.joined_on ? String(staff.joined_on).slice(0, 10) : '—'}</span>
                <span>Role: {membership?.role_name || tpl?.name || staff.role_key}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
            <div className="bg-[#FCFBF8] border border-[#E5E9E3] rounded-xl px-3.5 py-2.5 text-center">
              <p className="text-[11px] text-[#58685F] font-semibold">Present ({month})</p>
              <p className="text-lg font-extrabold text-[#246649]">{attendanceSummary?.presentDays ?? 0}</p>
            </div>
            <div className="bg-[#FCFBF8] border border-[#E5E9E3] rounded-xl px-3.5 py-2.5 text-center">
              <p className="text-[11px] text-[#58685F] font-semibold">Hours Logged</p>
              <p className="text-lg font-extrabold text-[#244C40]">{attendanceSummary?.totalHoursWorked ?? 0}h</p>
            </div>
            <div className="bg-[#FCFBF8] border border-[#E5E9E3] rounded-xl px-3.5 py-2.5 text-center">
              <p className="text-[11px] text-[#58685F] font-semibold">Leave Remaining</p>
              <p className="text-lg font-extrabold text-[#8F601C]">{leaveQuota?.remaining ?? 0}d</p>
            </div>
            <div className="bg-[#FCFBF8] border border-[#E5E9E3] rounded-xl px-3.5 py-2.5 text-center">
              <p className="text-[11px] text-[#58685F] font-semibold">Payslips</p>
              <p className="text-lg font-extrabold text-[#26352F]">{payroll.length}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#E5E9E3] pb-3">
        {[
          { key: 'calendar', label: 'Attendance & Calendar', icon: CalendarIcon },
          { key: 'payslips', label: 'Payslips & Salary', icon: CreditCard },
          { key: 'leaves', label: `Leaves & Tasks (${leaves.length + tasks.length})`, icon: CalendarCheck },
          { key: 'access', label: 'Profile, RBAC & Lifecycle', icon: ShieldCheck },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                active
                  ? 'bg-[#244C40] text-white'
                  : 'bg-white border border-[#E5E9E3] text-[#58685F] hover:text-[#244C40]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ATTENDANCE CALENDAR & DAILY LOGS */}
      {tab === 'calendar' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-base text-[#26352F]">Monthly Attendance Calendar</h2>
                <p className="text-xs text-[#58685F]">Click any date cell to mark or edit attendance for {staff.name}</p>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setMonth((m) => shiftMonth(m, -1))} className="btn-secondary h-9 px-2.5" aria-label="Previous month">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <input
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="crm-input h-9 text-xs w-40"
                />
                <button onClick={() => setMonth((m) => shiftMonth(m, 1))} className="btn-secondary h-9 px-2.5" aria-label="Next month">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Monthly Stats Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
              <div className="rounded-xl border border-[#C6E2D5] bg-[#EDF6F2] p-2.5">
                <p className="text-[#246649] font-semibold">Present</p>
                <p className="text-base font-extrabold text-[#246649]">{attendanceSummary?.presentDays ?? 0}</p>
              </div>
              <div className="rounded-xl border border-[#EAD5B0] bg-[#FBF5EA] p-2.5">
                <p className="text-[#8F601C] font-semibold">Half Day</p>
                <p className="text-base font-extrabold text-[#8F601C]">{attendanceSummary?.halfDays ?? 0}</p>
              </div>
              <div className="rounded-xl border border-[#EED4D0] bg-[#FBF2F1] p-2.5">
                <p className="text-[#824B45] font-semibold">On Leave</p>
                <p className="text-base font-extrabold text-[#824B45]">{attendanceSummary?.leaveDays ?? 0}</p>
              </div>
              <div className="rounded-xl border border-[#ECCACA] bg-[#FBF0F0] p-2.5">
                <p className="text-[#9E3A38] font-semibold">Absent</p>
                <p className="text-base font-extrabold text-[#9E3A38]">{attendanceSummary?.absentDays ?? 0}</p>
              </div>
              <div className="rounded-xl border border-[#E5E9E3] bg-[#FCFBF8] p-2.5">
                <p className="text-[#58685F] font-semibold">Late Days</p>
                <p className="text-base font-extrabold text-[#26352F]">{attendanceSummary?.lateCount ?? 0}</p>
              </div>
              <div className="rounded-xl border border-[#C8D9CE] bg-[#EBF1EE] p-2.5">
                <p className="text-[#244C40] font-semibold">Overtime</p>
                <p className="text-base font-extrabold text-[#244C40]">{attendanceSummary?.overtimeHours ?? 0}h</p>
              </div>
            </div>

            {/* Calendar Grid */}
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
              {WEEKDAYS_MON_FIRST.map((wd) => (
                <div key={wd} className="text-center text-[11px] font-bold uppercase tracking-wider text-[#718078] py-1">
                  {wd}
                </div>
              ))}
              {calendarCells.map((cell) => {
                if (cell.blank) {
                  return <div key={cell.key} className="min-h-[68px] sm:min-h-[82px] rounded-xl bg-[#FCFBF8]/60 border border-dashed border-[#E5E9E3]/60" />;
                }
                const rec = cell.record;
                const badgeCls = rec ? (ATT_CELL_STYLE[rec.status] || ATT_CELL_STYLE['Week Off']) : 'bg-white text-[#58685F] border-[#E5E9E3] hover:border-[#789985]';
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => openDayEditor(cell.dateStr, rec)}
                    className={`min-h-[68px] sm:min-h-[82px] rounded-xl border p-1.5 sm:p-2 text-left flex flex-col justify-between transition-all ${badgeCls}`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-extrabold">{cell.day}</span>
                      {rec?.is_late && (
                        <span className="text-[9px] font-bold px-1 rounded bg-[#9E3A38] text-white">Late</span>
                      )}
                    </div>
                    {rec ? (
                      <div className="space-y-0.5">
                        <p className="text-[10px] font-bold leading-tight truncate">{rec.status}</p>
                        {(rec.check_in_time || rec.hours_worked > 0) && (
                          <p className="text-[9px] opacity-85 truncate">
                            {rec.check_in_time || ''}{rec.check_out_time ? `–${rec.check_out_time}` : ''} • {rec.hours_worked || 0}h
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="text-[10px] opacity-50">Unmarked</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Monthly Detailed Log & Correction Requests */}
          <div className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E5E9E3] bg-[#FCFBF8] flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#26352F]">Attendance Logs ({month})</h3>
              <span className="text-xs text-[#58685F]">{attendance.length} records</span>
            </div>
            {attendance.length === 0 ? (
              <p className="p-6 text-xs text-center text-[#718078]">No attendance records logged for {month}.</p>
            ) : (
              <div className="divide-y divide-[#F0EFE9]">
                {attendance.map((a) => (
                  <div key={a.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#26352F]">{a.attendance_date}</span>
                        <span className={`px-2 py-0.5 rounded-full font-bold border text-[11px] ${ATT_CELL_STYLE[a.status] || ATT_CELL_STYLE['Week Off']}`}>
                          {a.status}
                        </span>
                        {a.is_late && <span className="text-[11px] font-bold text-[#9E3A38]">Late {a.late_minutes || 0}m</span>}
                        {a.is_early_departure && <span className="text-[11px] font-bold text-[#8F601C]">Early Leave</span>}
                      </div>
                      <p className="text-[#58685F] mt-1">
                        In: {a.check_in_time || '—'} • Out: {a.check_out_time || '—'} • Worked: {a.hours_worked || 0}h
                        {a.notes ? ` • ${a.notes}` : ''}
                      </p>
                      {a.correction_status === 'Pending' && (
                        <p className="text-[#8F601C] font-semibold mt-1">
                          Correction requested: {a.requested_status} ({a.requested_check_in || '--'}–{a.requested_check_out || '--'}) — {a.correction_reason}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {a.correction_status === 'Pending' && (
                        <>
                          <button onClick={() => handleReviewCorrection(a.id, 'Approved')} className="px-2.5 py-1 rounded-lg bg-[#EBF7F1] text-[#2E7D5B] font-bold">
                            Approve
                          </button>
                          <button onClick={() => handleReviewCorrection(a.id, 'Rejected')} className="px-2.5 py-1 rounded-lg bg-[#FBF0F0] text-[#9E3A38] font-bold">
                            Reject
                          </button>
                        </>
                      )}
                      <button onClick={() => openDayEditor(a.attendance_date, a)} className="btn-secondary text-xs h-8 px-2.5">
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ALL PAYSLIPS & COMPENSATION */}
      {tab === 'payslips' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left 2 Columns: All Payslips + Generator */}
          <div className="lg:col-span-2 space-y-5">
            {/* Generate / Recalculate Payslip */}
            <form onSubmit={handleGenerateSlip} className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-base text-[#26352F]">Generate Monthly Payslip</h2>
                  <p className="text-xs text-[#58685F]">Automatically pulls attendance, LOP deductions, and saved base salary</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-[#58685F]">Pay Period</label>
                  <input type="month" value={slipForm.payPeriod} onChange={(e) => setSlipForm((p) => ({ ...p, payPeriod: e.target.value }))} className="crm-input mt-1" required />
                </div>
                <div>
                  <label className="font-semibold text-[#58685F]">Bonus</label>
                  <input type="number" min="0" value={slipForm.bonus} onChange={(e) => setSlipForm((p) => ({ ...p, bonus: e.target.value }))} className="crm-input mt-1" />
                </div>
                <div>
                  <label className="font-semibold text-[#58685F]">Overtime Pay</label>
                  <input type="number" min="0" value={slipForm.overtimePay} onChange={(e) => setSlipForm((p) => ({ ...p, overtimePay: e.target.value }))} className="crm-input mt-1" />
                </div>
                <div>
                  <label className="font-semibold text-[#58685F]">Extra Deductions</label>
                  <input type="number" min="0" placeholder={String(staff.default_deductions || 0)} value={slipForm.deductions} onChange={(e) => setSlipForm((p) => ({ ...p, deductions: e.target.value }))} className="crm-input mt-1" />
                </div>
                <div>
                  <label className="font-semibold text-[#58685F]">Status</label>
                  <select value={slipForm.status} onChange={(e) => setSlipForm((p) => ({ ...p, status: e.target.value }))} className="crm-input mt-1">
                    <option value="Draft">Draft</option>
                    <option value="Processed">Processed</option>
                    <option value="Paid">Paid</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-[#58685F]">Method</label>
                  <select value={slipForm.paymentMethod} onChange={(e) => setSlipForm((p) => ({ ...p, paymentMethod: e.target.value }))} className="crm-input mt-1">
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="font-semibold text-[#58685F]">Payment Reference / Note</label>
                  <input value={slipForm.paymentReference} onChange={(e) => setSlipForm((p) => ({ ...p, paymentReference: e.target.value }))} placeholder="UTR / Transaction Ref" className="crm-input mt-1" />
                </div>
              </div>
              <button type="submit" disabled={slipBusy} className="btn-primary text-xs">
                <Plus className="w-3.5 h-3.5" /> {slipBusy ? 'Generating…' : 'Generate / Update Payslip'}
              </button>
            </form>

            {/* All Payslips List */}
            <div className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E5E9E3] bg-[#FCFBF8] flex items-center justify-between">
                <h3 className="font-bold text-sm text-[#26352F] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#244C40]" /> All Payslips History
                </h3>
                <span className="text-xs text-[#58685F]">{payroll.length} slips</span>
              </div>
              {payroll.length === 0 ? (
                <p className="p-6 text-xs text-center text-[#718078]">
                  No salary slips generated for {staff.name} yet. Set their salary on the right and generate their first payslip above.
                </p>
              ) : (
                <div className="divide-y divide-[#F0EFE9]">
                  {payroll.map((slip) => (
                    <div key={slip.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-sm text-[#26352F]">{slip.pay_period}</span>
                          <span className={`px-2 py-0.5 rounded-full font-bold border text-[11px] ${PAYROLL_BADGE[slip.status] || PAYROLL_BADGE.Draft}`}>
                            {slip.status}
                          </span>
                          {slip.payment_method && <span className="text-[#58685F]">• {slip.payment_method}</span>}
                          {slip.payment_reference && <span className="font-mono text-[#58685F]">({slip.payment_reference})</span>}
                        </div>
                        <p className="text-[#58685F]">
                          Base: {fmtMoney(slip.base_salary, slip.salary_currency)} + Allow: {fmtMoney(slip.allowances, slip.salary_currency)}
                          {Number(slip.bonus) > 0 ? ` + Bonus: ${fmtMoney(slip.bonus, slip.salary_currency)}` : ''}
                          {' '}− Ded/LOP: {fmtMoney(Number(slip.deductions || 0) + Number(slip.loss_of_pay_deduction || 0), slip.salary_currency)}
                        </p>
                        <p className="text-[11px] text-[#718078]">
                          Attendance: {slip.present_days}P / {slip.half_days}HD / {slip.leave_days}L / {slip.absent_days}A (of {slip.working_days_in_month} days)
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-extrabold text-[#244C40] mr-2">
                          {fmtMoney(slip.net_salary, slip.salary_currency)}
                        </span>
                        {slip.status !== 'Paid' && (
                          <button
                            onClick={() => handleUpdateSlipStatus(slip.id, 'Paid')}
                            className="px-2.5 py-1.5 rounded-lg bg-[#EDF6F2] text-[#246649] font-bold hover:bg-[#D9EFE4]"
                          >
                            Mark Paid
                          </button>
                        )}
                        <button
                          onClick={() =>
                            openPayslipPrintWindow({
                              payroll: slip,
                              staff,
                              clinicName: user?.clinicName || `${user?.name || 'HealNari'} Clinic`,
                            })
                          }
                          className="btn-secondary text-xs h-8 px-3"
                        >
                          <Printer className="w-3.5 h-3.5" /> Print Slip
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Salary Structure & Bank Details */}
          <form onSubmit={handleSaveCompensation} className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-3.5 h-fit text-xs">
            <h3 className="font-bold text-sm text-[#26352F] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#244C40]" /> Salary Structure &amp; Bank Details
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-[#58685F]">Salary Type</label>
                <select value={compForm.salaryType} onChange={(e) => setCompForm((p) => ({ ...p, salaryType: e.target.value }))} className="crm-input mt-1">
                  <option value="Monthly">Monthly</option>
                  <option value="Hourly">Hourly</option>
                  <option value="Per-Shift">Per-Shift</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-[#58685F]">Currency</label>
                <select value={compForm.salaryCurrency} onChange={(e) => setCompForm((p) => ({ ...p, salaryCurrency: e.target.value }))} className="crm-input mt-1">
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-[#58685F]">Base Salary</label>
                <input type="number" min="0" value={compForm.baseSalary} onChange={(e) => setCompForm((p) => ({ ...p, baseSalary: e.target.value }))} className="crm-input mt-1" />
              </div>
              <div>
                <label className="font-semibold text-[#58685F]">Allowances</label>
                <input type="number" min="0" value={compForm.allowances} onChange={(e) => setCompForm((p) => ({ ...p, allowances: e.target.value }))} className="crm-input mt-1" />
              </div>
              <div>
                <label className="font-semibold text-[#58685F]">Default Deductions</label>
                <input type="number" min="0" value={compForm.defaultDeductions} onChange={(e) => setCompForm((p) => ({ ...p, defaultDeductions: e.target.value }))} className="crm-input mt-1" />
              </div>
              <div>
                <label className="font-semibold text-[#58685F]">Pay Day (1-31)</label>
                <input type="number" min="1" max="31" value={compForm.payDay} onChange={(e) => setCompForm((p) => ({ ...p, payDay: e.target.value }))} className="crm-input mt-1" />
              </div>
            </div>

            <hr className="border-[#E5E9E3]" />

            <div className="space-y-2.5">
              <div>
                <label className="font-semibold text-[#58685F]">Account Holder Name</label>
                <input value={compForm.bankAccountHolder} onChange={(e) => setCompForm((p) => ({ ...p, bankAccountHolder: e.target.value }))} className="crm-input mt-1" />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-[#58685F]">Bank Name</label>
                  <input value={compForm.bankName} onChange={(e) => setCompForm((p) => ({ ...p, bankName: e.target.value }))} className="crm-input mt-1" />
                </div>
                <div>
                  <label className="font-semibold text-[#58685F]">Account Last 4</label>
                  <input maxLength={4} value={compForm.bankAccountLast4} onChange={(e) => setCompForm((p) => ({ ...p, bankAccountLast4: e.target.value }))} className="crm-input mt-1" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold text-[#58685F]">IFSC Code</label>
                  <input value={compForm.bankIfsc} onChange={(e) => setCompForm((p) => ({ ...p, bankIfsc: e.target.value.toUpperCase() }))} className="crm-input mt-1" />
                </div>
                <div>
                  <label className="font-semibold text-[#58685F]">UPI ID</label>
                  <input value={compForm.upiId} onChange={(e) => setCompForm((p) => ({ ...p, upiId: e.target.value }))} className="crm-input mt-1" />
                </div>
              </div>
            </div>

            <button type="submit" disabled={compBusy} className="btn-primary w-full text-xs">
              {compBusy ? 'Saving…' : 'Save Salary & Bank Info'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: LEAVES & TASKS */}
      {tab === 'leaves' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Leaves */}
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#26352F]">Leave History &amp; Quota</h3>
              <span className="text-xs font-bold text-[#244C40]">
                {leaveQuota?.used ?? 0} / {leaveQuota?.annual ?? 18} days used
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#F0EFE9] overflow-hidden">
              <div
                className="h-full bg-[#244C40]"
                style={{
                  width: `${Math.min(100, Math.round(((leaveQuota?.used || 0) / Math.max(1, leaveQuota?.annual || 18)) * 100))}%`,
                }}
              />
            </div>

            {leaves.length === 0 ? (
              <p className="text-xs text-[#718078] py-4 text-center">No leave requests recorded.</p>
            ) : (
              <div className="divide-y divide-[#F0EFE9]">
                {leaves.map((l) => (
                  <div key={l.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-[#26352F]">{l.leave_type} ({l.days_count}d)</p>
                      <p className="text-[#58685F]">{l.from_date} to {l.to_date} {l.reason ? `• ${l.reason}` : ''}</p>
                    </div>
                    {l.status === 'Pending' ? (
                      <div className="flex gap-1.5">
                        <button onClick={() => handleLeaveDecision(l.id, 'Approved')} className="p-1.5 rounded-lg bg-[#EDF6F2] text-[#246649]" title="Approve">
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleLeaveDecision(l.id, 'Rejected')} className="p-1.5 rounded-lg bg-[#FBF0F0] text-[#9E3A38]" title="Reject">
                          <XCircle className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full font-bold bg-[#F6F4EC] text-[#26352F] border border-[#E5E9E3]">
                        {l.status}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tasks */}
          <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-4">
            <h3 className="font-bold text-sm text-[#26352F]">Assigned Operational Tasks</h3>
            <form onSubmit={handleCreateTask} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <input
                value={taskForm.title}
                onChange={(e) => setTaskForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="Assign task to this member..."
                className="crm-input sm:col-span-2"
                required
              />
              <input
                type="date"
                value={taskForm.dueDate}
                onChange={(e) => setTaskForm((p) => ({ ...p, dueDate: e.target.value }))}
                className="crm-input"
              />
              <button type="submit" disabled={taskBusy} className="btn-primary text-xs">
                {taskBusy ? 'Adding…' : 'Assign'}
              </button>
            </form>

            {tasks.length === 0 ? (
              <p className="text-xs text-[#718078] py-4 text-center">No tasks assigned yet.</p>
            ) : (
              <div className="divide-y divide-[#F0EFE9]">
                {tasks.map((t) => (
                  <div key={t.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-[#26352F]">{t.title}</p>
                      <p className="text-[#58685F]">{t.category} • Priority: {t.priority} {t.due_date ? `• Due: ${t.due_date}` : ''}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full font-bold bg-[#EBF1EE] text-[#244C40]">
                      {t.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: PROFILE, RBAC, LIFECYCLE & AUDIT */}
      {tab === 'access' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 text-xs space-y-2">
              <h3 className="font-bold text-sm text-[#26352F] flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#244C40]" /> Employment &amp; Shift Details
              </h3>
              <p className="text-[#58685F]">Reporting Manager: <strong className="text-[#26352F]">{staff.reporting_manager || 'Clinic Doctor'}</strong></p>
              <p className="text-[#58685F]">Shift Label: <strong className="text-[#26352F]">{staff.shift}</strong></p>
              <p className="text-[#58685F]">Shift Window: <strong className="text-[#26352F]">{staff.work_start_time || '09:00'}–{staff.work_end_time || '17:00'}</strong> (Break {staff.break_minutes ?? 30}m)</p>
              <p className="text-[#58685F]">Working Days: <strong className="text-[#26352F]">{(staff.working_days || ['Mon','Tue','Wed','Thu','Fri','Sat']).join(', ')}</strong> • Off: {staff.weekly_off_day || 'Sun'}</p>
              {staff.notes && <p className="text-[#58685F]">Notes: <strong className="text-[#26352F]">{staff.notes}</strong></p>}
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 text-xs space-y-2.5">
              <h3 className="font-bold text-sm text-[#26352F] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#244C40]" /> Assigned RBAC Permissions ({membership?.role_name || tpl?.name})
              </h3>
              <p className="text-[#58685F]">{tpl?.description || 'Role capabilities assigned by clinic doctor.'}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {Object.entries(permsMap).map(([mod, acts]) =>
                  Array.isArray(acts) && acts.length > 0 ? (
                    <span key={mod} className="px-2.5 py-1 rounded-lg bg-[#EBF1EE] text-[#244C40] font-semibold">
                      {mod.replaceAll('_', ' ')}: {acts.join(', ')}
                    </span>
                  ) : null,
                )}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-3 text-xs">
              <h3 className="font-bold text-sm text-[#26352F] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#824B45]" /> Employment Lifecycle &amp; Access Control
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select value={nextStatus} onChange={(e) => setNextStatus(e.target.value)} className="crm-input text-xs">
                  {LIFECYCLE_OPTIONS.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Optional reason / audit note..."
                  className="crm-input text-xs"
                />
              </div>
              <p className="text-[11px] text-[#58685F]">
                Setting status to <strong>Suspended, Resigned, Terminated, or Deactivated</strong> revokes portal membership, signs out sessions, and preserves audit history.
              </p>
              <button type="button" disabled={lifecycleBusy} onClick={handleLifecycleUpdate} className="btn-primary text-xs">
                {lifecycleBusy ? 'Updating…' : 'Apply Lifecycle Status'}
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-2.5 text-xs">
              <h3 className="font-bold text-sm text-[#26352F] flex items-center gap-2">
                <History className="w-4 h-4 text-[#244C40]" /> Recent Audit &amp; Invitation History
              </h3>
              {invitations.map((inv) => (
                <div key={inv.id} className="p-2.5 rounded-xl bg-[#FCFBF8] border border-[#E5E9E3] flex items-center justify-between">
                  <span>Invitation ({inv.designation})</span>
                  <span className="font-bold text-[#244C40]">{inv.status}</span>
                </div>
              ))}
              {activity.length === 0 ? (
                <p className="text-[#718078]">No staff-specific audit logs recorded yet.</p>
              ) : (
                activity.slice(0, 8).map((ev) => (
                  <div key={ev.id} className="py-1.5 border-b border-[#F0EFE9] last:border-0 flex items-center justify-between">
                    <span className="font-semibold text-[#26352F] capitalize">{String(ev.action || '').replaceAll('_', ' ')}</span>
                    <span className="text-[#718078]">{String(ev.created_at || '').slice(0, 10)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Attendance Calendar Day Edit Modal */}
      <Modal isOpen={!!dayModal} onClose={() => setDayModal(null)} title={`Mark Attendance — ${dayModal}`} size="md">
        <form onSubmit={handleSaveDayAttendance} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold text-[#58685F]">Status</label>
            <select value={dayForm.status} onChange={(e) => setDayForm((p) => ({ ...p, status: e.target.value }))} className="crm-input mt-1">
              {['Present', 'Half Day', 'On Leave', 'Absent', 'Week Off', 'Holiday'].map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </div>
          {(dayForm.status === 'Present' || dayForm.status === 'Half Day') && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-[#58685F]">Check-In</label>
                <input type="time" value={dayForm.checkInTime} onChange={(e) => setDayForm((p) => ({ ...p, checkInTime: e.target.value }))} className="crm-input mt-1" />
              </div>
              <div>
                <label className="font-semibold text-[#58685F]">Check-Out</label>
                <input type="time" value={dayForm.checkOutTime} onChange={(e) => setDayForm((p) => ({ ...p, checkOutTime: e.target.value }))} className="crm-input mt-1" />
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-[#58685F]">Overtime Hours</label>
              <input type="number" step="0.5" min="0" value={dayForm.overtimeHours} onChange={(e) => setDayForm((p) => ({ ...p, overtimeHours: e.target.value }))} className="crm-input mt-1" />
            </div>
            <div>
              <label className="font-semibold text-[#58685F]">Note</label>
              <input value={dayForm.notes} onChange={(e) => setDayForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Optional note" className="crm-input mt-1" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDayModal(null)} className="btn-secondary text-xs">Cancel</button>
            <button type="submit" disabled={dayBusy} className="btn-primary text-xs">
              {dayBusy ? 'Saving…' : 'Save Attendance'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Staff Wizard */}
      <StaffWizardModal
        isOpen={wizardOpen}
        onClose={() => setWizardOpen(false)}
        onSubmit={handleWizardUpdate}
        roles={roles}
        existing={staff}
        defaultManager={user?.name || ''}
      />
    </div>
  );
}
