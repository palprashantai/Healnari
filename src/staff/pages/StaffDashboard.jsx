import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck,
  Clock,
  CheckSquare,
  Wallet,
  Building2,
  Users,
  ShieldCheck,
  ArrowRight,
  CalendarDays,
  Stethoscope,
  FileText,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.js';
import { useStaffScope } from '../context/StaffScopeContext.jsx';
import { ROLE_TEMPLATES } from '../../lib/staffRbac.js';

export default function StaffDashboard() {
  const navigate = useNavigate();
  const { teams, activeTeam, activeHrms, can, isLoading, isError, refetch } = useStaffScope();

  const overviewQuery = useQuery({
    queryKey: ['staff-team-overview', activeTeam?.doctor_id],
    queryFn: () => apiFetch(`/staff/me/teams/${activeTeam.doctor_id}/overview`),
    enabled: Boolean(activeTeam?.doctor_id),
  });

  if (isLoading) {
    return <div className="p-8 text-sm text-[#58685F]">Loading your clinic workspace…</div>;
  }

  if (isError) {
    return (
      <div className="bg-white rounded-2xl border border-[#ECCACA] p-6">
        <p className="font-bold text-[#9E3A38]">Could not load your active clinic memberships.</p>
        <button onClick={() => refetch()} className="btn-primary mt-3 text-xs">Retry</button>
      </div>
    );
  }

  if (!teams.length || !activeTeam) {
    return (
      <div className="bg-white rounded-2xl border border-[#E5E9E3] p-8 text-center max-w-lg mx-auto mt-6">
        <ShieldCheck className="w-10 h-10 text-[#789985] mx-auto" />
        <h2 className="mt-3 font-bold text-lg text-[#26352F] font-display">No Active Clinic Access</h2>
        <p className="mt-1 text-sm text-[#58685F]">
          Your clinic access is pending or inactive. Ask your clinic doctor to send or reactivate your team invitation.
        </p>
      </div>
    );
  }

  const ov = overviewQuery.data || {};
  const roleKey = activeTeam.role_key || 'custom';
  const roleMeta = ROLE_TEMPLATES[roleKey] || ROLE_TEMPLATES.custom;
  const staffProfile = activeHrms?.staff;

  const kpis = [];
  if (can('appointments', 'view')) {
    kpis.push({ label: 'Pending Requests', value: ov.pendingApprovals ?? 0, icon: CalendarCheck, path: '/staff-dashboard/appointments', tone: 'bg-[#FBF5EA] text-[#8F601C]' });
    kpis.push({ label: "Today's Visits", value: ov.todayAppointments ?? 0, icon: Users, path: '/staff-dashboard/appointments', tone: 'bg-[#EBF1EE] text-[#244C40]' });
  }
  if (can('consultations', 'view') || can('prescriptions', 'view')) {
    kpis.push({ label: 'Clinical Prep & Rx', value: ov.waitingQueue ?? 0, icon: Stethoscope, path: '/staff-dashboard/clinical', tone: 'bg-[#EDF6F2] text-[#246649]' });
  }
  if (can('billing', 'view')) {
    kpis.push({ label: 'Billing Records', value: ov.billingRecordsCount ?? 0, icon: Wallet, path: '/staff-dashboard/billing', tone: 'bg-[#FBF2F1] text-[#824B45]' });
  }
  if (can('staff_management', 'view')) {
    kpis.push({ label: 'Clinic Operations', value: 'Manage', icon: Building2, path: '/staff-dashboard/team', tone: 'bg-[#EBF1EE] text-[#244C40]' });
  }
  kpis.push({ label: 'Assigned Tasks', value: ov.pendingTasks ?? 0, icon: CheckSquare, path: '/staff-dashboard/tasks', tone: 'bg-[#FBF5EA] text-[#8F601C]' });
  if (activeHrms) {
    kpis.push({ label: 'Payslips & Leave', value: `${activeHrms.remainingLeaveDays}d`, icon: FileText, path: '/staff-dashboard/payslips', tone: 'bg-[#F0F4F1] text-[#496655]' });
  }

  const rolePlaybook = {
    receptionist: {
      title: 'Front Desk Command Center',
      steps: [
        'Open Doctor Live Queue to add walk-in patients, generate T-01+ tokens, and monitor waiting durations.',
        'Approve pending appointment requests, check in arrivals, reschedule or cancel with patient notifications.',
        'Register new patients, record Cash/UPI/Card clinic payments, and print payment receipts.',
      ],
      cta: { label: 'Open Live Doctor Queue', path: '/staff-dashboard/queue' },
    },
    clinic_manager: {
      title: 'Clinic Operations Workflow',
      steps: [
        'Review and approve pending staff leave requests and attendance corrections.',
        'Assign clinic operational tasks and monitor daily roster check-ins.',
        'Oversee appointment queue and clinic billing summaries.',
      ],
      cta: { label: 'Open Clinic Operations', path: '/staff-dashboard/team' },
    },
    nurse: {
      title: 'Clinical Support Workflow',
      steps: [
        'Open Clinical Prep & Rx to log pre-consultation vitals (BP, Pulse, Temp, Weight).',
        'Review Waiting / Upcoming consultation prep queues for the clinic doctor.',
        'View issued prescriptions and active lifestyle plans (read-only).',
      ],
      cta: { label: 'Open Clinical Prep & Rx', path: '/staff-dashboard/clinical' },
    },
    billing: {
      title: 'Billing & Collections Workflow',
      steps: [
        'Track pending, paid, and refund-pending clinic invoices.',
        'Collect in-clinic Cash / UPI / Card payments and mark them Paid.',
        'Export authorized clinic billing CSV reports.',
      ],
      cta: { label: 'Open Billing Console', path: '/staff-dashboard/billing' },
    },
    patient_coordinator: {
      title: 'Patient Follow-Up Workflow',
      steps: [
        'Coordinate follow-up appointments and reschedule patient visits.',
        'Call patients using authorized contact numbers and view active lifestyle plans.',
        'Keep daily tasks and reminders up to date.',
      ],
      cta: { label: 'View Follow-Up Schedule', path: '/staff-dashboard/appointments' },
    },
  };
  const guide = rolePlaybook[roleKey] || {
    title: 'Your Clinic Workspace',
    steps: [
      'Use the left sidebar to open modules granted by your clinic doctor.',
      'Clock in at shift start and submit attendance corrections or leave requests cleanly.',
    ],
    cta: { label: 'Open Attendance & Shift', path: '/staff-dashboard/attendance' },
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Role & Clinic Header Banner */}
      <section className="bg-white rounded-2xl border border-[#E5E9E3] p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#EBF1EE] text-[#244C40] border border-[#C8D9CE]">
              {activeTeam.role_name || roleMeta.name}
            </span>
            <span className="text-[11px] font-semibold text-[#58685F]">
              Scope: {roleMeta.dataScope}
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#26352F] font-display">
            {activeTeam.doctorName}
          </h1>
          <p className="text-sm text-[#58685F]">{roleMeta.description}</p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button onClick={() => navigate('/staff-dashboard/attendance')} className="btn-primary text-xs">
            <Clock className="w-4 h-4" /> Clock In / Shift
          </button>
          {can('appointments', 'view') && (
            <button onClick={() => navigate('/staff-dashboard/appointments')} className="btn-outline text-xs">
              Open Schedule <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </section>

      {/* Permission-Driven KPI Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpis.slice(0, 4).map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              onClick={() => navigate(kpi.path)}
              className="text-left bg-white rounded-2xl border border-[#E5E9E3] p-4 sm:p-5 hover:border-[#C8D9CE] transition-all shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#58685F]">{kpi.label}</span>
                <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${kpi.tone}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="text-2xl font-extrabold text-[#26352F] mt-2">{kpi.value}</div>
            </button>
          );
        })}
      </section>

      {/* Role Action Guide */}
      <section className="bg-white rounded-2xl border border-[#C8D9CE] p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h2 className="font-bold text-base text-[#244C40]">{guide.title}</h2>
          <ul className="space-y-1 text-xs text-[#58685F] list-disc pl-4">
            {guide.steps.map((st) => <li key={st}>{st}</li>)}
          </ul>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {roleKey === 'receptionist' && (
            <>
              <button onClick={() => navigate('/staff-dashboard/patients')} className="btn-secondary text-xs">
                Register Patient
              </button>
              <button onClick={() => navigate('/staff-dashboard/billing')} className="btn-outline text-xs">
                Collect Payment
              </button>
            </>
          )}
          <button onClick={() => navigate(guide.cta.path)} className="btn-primary text-xs">
            {guide.cta.label} <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* Shift & Permissions Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-3">
          <h2 className="font-bold text-base text-[#26352F]">My Shift &amp; Working Schedule</h2>
          {staffProfile ? (
            <div className="space-y-2 text-xs text-[#58685F]">
              <p className="text-sm font-bold text-[#244C40]">{staffProfile.shift}</p>
              <p>Timings: <strong className="text-[#26352F]">{staffProfile.work_start_time || '09:00'} – {staffProfile.work_end_time || '17:00'}</strong> (Break: {staffProfile.break_minutes ?? 30} mins)</p>
              <p>Working Days: <strong className="text-[#26352F]">{(staffProfile.working_days || ['Mon','Tue','Wed','Thu','Fri','Sat']).join(', ')}</strong> • Off: {staffProfile.weekly_off_day || 'Sun'}</p>
              <p>Employee ID: <strong className="text-[#26352F]">{staffProfile.employee_code || 'Assigned'}</strong> • Dept: {staffProfile.department || 'Clinical Support'}</p>
            </div>
          ) : (
            <p className="text-xs text-[#58685F]">Shift details will appear once configured by your doctor.</p>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-3">
          <h2 className="font-bold text-base text-[#26352F]">Authorized Permissions &amp; Boundaries</h2>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(activeTeam.permissions_map || {}).map(([mod, actions]) => (
              <span key={mod} className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#EBF1EE] text-[#244C40] border border-[#C8D9CE]">
                {mod.replaceAll('_', ' ')}: {Array.isArray(actions) ? actions.join(', ') : ''}
              </span>
            ))}
          </div>
          <p className="text-xs text-[#58685F] bg-[#F6F4EC] p-3 rounded-xl border border-[#E5E9E3]">
            Your clinic access is enforced server-side for every action. Clinical prescribing, approvals, and unassigned records remain restricted.
          </p>
        </div>
      </section>
    </div>
  );
}
