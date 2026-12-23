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
  Stethoscope,
  FileText,
  ListOrdered,
  UserPlus,
  HeartPulse,
  ClipboardCheck,
  CreditCard,
  Receipt,
  PhoneCall,
} from 'lucide-react';
import { apiFetch } from '../../lib/apiClient.js';
import { useStaffScope } from '../context/StaffScopeContext.jsx';
import { ROLE_TEMPLATES } from '../../lib/staffRbac.js';
import { KPITrendCard } from '../../components/dashboard/KPITrendCard.jsx';
import {
  WelcomeBanner,
  StatusBadge,
  QuickActionGrid,
  TaskChecklistCard,
} from '../../components/dashboard/DashboardWidgets.jsx';
import { formatCurrency } from '../../lib/currency.js';

function ReceptionistView({ ov, navigate, can }) {
  const queueList = ov.todayQueuePreview || [];
  const actions = [
    can('doctor_queue', 'create') && { label: 'Add Walk-In to Queue', hint: 'Generate instant T-xx token', icon: ListOrdered, onClick: () => navigate('/staff-dashboard/queue') },
    can('appointments', 'create') && { label: 'New Clinic Appointment', hint: 'Book online or in-clinic visit', icon: CalendarCheck, onClick: () => navigate('/staff-dashboard/appointments') },
    (can('patient_registration', 'create') || can('patients', 'create')) && { label: 'Register New Patient', hint: 'Phone & profile intake', icon: UserPlus, onClick: () => navigate('/staff-dashboard/patients') },
    can('payments', 'view') && { label: 'Collect Offline Fee', hint: 'Cash, UPI, or card receipt', icon: Wallet, onClick: () => navigate('/staff-dashboard/billing') },
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KPITrendCard title="Today's Visits" value={ov.todayAppointments ?? 0} period="Scheduled + Walk-In" icon="fa-calendar-check" colorScheme="purple" onDrillDown={() => navigate('/staff-dashboard/appointments')} drillDownLabel="Appointments" />
        <KPITrendCard title="Checked In / Waiting" value={(ov.waitingQueue ?? 0) + (ov.checkedInCount ?? 0)} period={`${ov.walkInCount ?? 0} walk-ins today`} icon="fa-list-ol" colorScheme="amber" onDrillDown={() => navigate('/staff-dashboard/queue')} drillDownLabel="Open Queue" />
        <KPITrendCard title="Pending Requests" value={ov.pendingApprovals ?? 0} period="Awaiting front-desk review" icon="fa-clock" colorScheme="magenta" onDrillDown={() => navigate('/staff-dashboard/appointments')} drillDownLabel="Review" />
        {can('payments', 'view') ? (
          <KPITrendCard title="Today's Collections" value={formatCurrency(ov.todayCollectionAmount ?? 0, 'INR')} period={`${ov.pendingPaymentsCount ?? 0} unpaid visits`} icon="fa-wallet" colorScheme="emerald" onDrillDown={() => navigate('/staff-dashboard/billing')} drillDownLabel="Collect" />
        ) : (
          <KPITrendCard title="Completed Today" value={ov.completedToday ?? 0} period="Finished clinic visits" icon="fa-circle-check" colorScheme="emerald" />
        )}
      </section>

      <QuickActionGrid title="Front Desk Actions" actions={actions} />

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5E9E3] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#26352F]">Live Doctor Queue Today</h2>
            <button onClick={() => navigate('/staff-dashboard/queue')} className="text-xs font-semibold text-[#244C40] hover:underline">Manage Queue</button>
          </div>
          <div className="divide-y divide-[#E5E9E3]">
            {queueList.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#58685F]">No visits queued yet for today.</p>
            ) : (
              queueList.map((item) => (
                <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="px-2.5 py-1 rounded-lg bg-[#EBF1EE] text-[#244C40] font-mono font-bold shrink-0">
                      {item.queueToken || 'Slot'}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-[#26352F] truncate">{item.patientName}</p>
                      <p className="text-[11px] text-[#58685F]">{item.scheduledTime} • {item.type}</p>
                    </div>
                  </div>
                  <StatusBadge status={item.status} />
                </div>
              ))
            )}
          </div>
        </div>
        <div className="lg:col-span-5">
          <TaskChecklistCard title="Front Desk Tasks" tasks={ov.assignedTasksPreview || []} onOpenAll={() => navigate('/staff-dashboard/tasks')} />
        </div>
      </section>
    </div>
  );
}

function NurseView({ ov, navigate }) {
  const prepList = ov.prepQueuePreview || [];
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KPITrendCard title="Assigned Visits Today" value={ov.todayAppointments ?? 0} period="Clinic consultation schedule" icon="fa-user-nurse" colorScheme="purple" onDrillDown={() => navigate('/staff-dashboard/clinical')} drillDownLabel="Open Prep" />
        <KPITrendCard title="Awaiting Vitals / Triage" value={ov.pendingVitalsCount ?? 0} period="Pre-consultation intake" icon="fa-heart-pulse" colorScheme="amber" onDrillDown={() => navigate('/staff-dashboard/clinical')} drillDownLabel="Record Vitals" />
        <KPITrendCard title="Completed Visits" value={ov.completedToday ?? 0} period="Processed today" icon="fa-circle-check" colorScheme="emerald" />
        <KPITrendCard title="Nursing Tasks" value={ov.pendingTasks ?? 0} period="Open instructions" icon="fa-list-check" colorScheme="magenta" onDrillDown={() => navigate('/staff-dashboard/tasks')} drillDownLabel="Open Tasks" />
      </section>

      <QuickActionGrid
        title="Clinical Support Workflows"
        actions={[
          { label: 'Record Patient Vitals', hint: 'Log BP, pulse, temp, weight', icon: HeartPulse, onClick: () => navigate('/staff-dashboard/clinical') },
          { label: 'Open Nursing Tasks', hint: 'Doctor prep instructions', icon: ClipboardCheck, onClick: () => navigate('/staff-dashboard/tasks') },
        ]}
      />

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5E9E3] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#26352F]">Patients Waiting for Vitals &amp; Preparation</h2>
            <button onClick={() => navigate('/staff-dashboard/clinical')} className="text-xs font-semibold text-[#244C40] hover:underline">Open Clinical Prep</button>
          </div>
          <div className="divide-y divide-[#E5E9E3]">
            {prepList.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#58685F]">No active patients awaiting pre-consult preparation.</p>
            ) : (
              prepList.map((p) => (
                <div key={p.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#26352F]">{p.patientName}</p>
                    <p className="text-[11px] text-[#58685F]">{p.scheduledTime} • {p.type}</p>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
              ))
            )}
          </div>
        </div>
        <div className="lg:col-span-5">
          <TaskChecklistCard title="Nursing Task Checklist" tasks={ov.assignedTasksPreview || []} onOpenAll={() => navigate('/staff-dashboard/tasks')} />
        </div>
      </section>
    </div>
  );
}

function ClinicAssistantView({ ov, navigate }) {
  const prepList = ov.prepQueuePreview || [];
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KPITrendCard title="Assigned Schedule" value={ov.todayAppointments ?? 0} period="Today's clinic sessions" icon="fa-calendar-day" colorScheme="purple" />
        <KPITrendCard title="Awaiting Preparation" value={ov.pendingVitalsCount ?? 0} period="Ready room check-ins" icon="fa-hourglass-half" colorScheme="amber" />
        <KPITrendCard title="Completed Visits" value={ov.completedToday ?? 0} period="Finished sessions" icon="fa-check-double" colorScheme="emerald" />
        <KPITrendCard title="Pending Checklist Tasks" value={ov.pendingTasks ?? 0} period="Room & prep tasks" icon="fa-clipboard-list" colorScheme="magenta" onDrillDown={() => navigate('/staff-dashboard/tasks')} drillDownLabel="Open Checklist" />
      </section>

      <QuickActionGrid
        title="Assistant Quick Actions"
        actions={[
          { label: 'Patient Queue & Readiness', hint: 'Track arrivals & room readiness', icon: ListOrdered, onClick: () => navigate('/staff-dashboard/queue') },
          { label: 'Prep Task Checklist', hint: 'Update doctor prep instructions', icon: ClipboardCheck, onClick: () => navigate('/staff-dashboard/tasks') },
        ]}
      />

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5E9E3]">
            <h2 className="text-sm font-bold text-[#26352F]">Today's Patient Preparation List</h2>
          </div>
          <div className="divide-y divide-[#E5E9E3]">
            {prepList.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#58685F]">No visits scheduled in queue right now.</p>
            ) : (
              prepList.map((p) => (
                <div key={p.id} className="px-5 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-[#26352F]">{p.patientName}</p>
                    <p className="text-[11px] text-[#58685F]">{p.scheduledTime} • {p.type}</p>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
              ))
            )}
          </div>
        </div>
        <TaskChecklistCard title="Preparation Tasks" tasks={ov.assignedTasksPreview || []} onOpenAll={() => navigate('/staff-dashboard/tasks')} />
      </section>
    </div>
  );
}

function BillingView({ ov, navigate }) {
  const txns = ov.recentTransactionsPreview || [];
  const methods = Object.entries(ov.paymentMethodBreakdown || {});
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KPITrendCard title="Today's Collections" value={formatCurrency(ov.todayCollectionAmount ?? 0, 'INR')} period="Settled paid receipts today" icon="fa-indian-rupee-sign" colorScheme="emerald" onDrillDown={() => navigate('/staff-dashboard/billing')} drillDownLabel="Open Billing" />
        <KPITrendCard title="Pending Payments" value={ov.pendingPaymentsCount ?? 0} period="Awaiting collection" icon="fa-clock" colorScheme="amber" onDrillDown={() => navigate('/staff-dashboard/billing')} drillDownLabel="Collect" />
        <KPITrendCard title="Failed Transactions" value={ov.failedPaymentsCount ?? 0} period="Needs patient retry" icon="fa-triangle-exclamation" colorScheme="rose" />
        <KPITrendCard title="Refund Requests" value={ov.refundRequestsCount ?? 0} period="Pending settlement review" icon="fa-rotate-left" colorScheme="magenta" />
      </section>

      <QuickActionGrid
        title="Billing & Accounts Workflows"
        actions={[
          { label: 'Record Offline Payment', hint: 'Cash, UPI, or card collections', icon: CreditCard, onClick: () => navigate('/staff-dashboard/billing') },
          { label: 'Receipts & Refunds', hint: 'Generate receipt or refund request', icon: Receipt, onClick: () => navigate('/staff-dashboard/billing') },
        ]}
      />

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5E9E3] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#26352F]">Recent Clinic Transactions</h2>
            <button onClick={() => navigate('/staff-dashboard/billing')} className="text-xs font-semibold text-[#244C40] hover:underline">Open All</button>
          </div>
          <div className="divide-y divide-[#E5E9E3]">
            {txns.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#58685F]">No recent clinic transactions logged.</p>
            ) : (
              txns.map((tx) => (
                <div key={tx.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#26352F]">{tx.category} ({tx.paymentMethod})</p>
                    <p className="text-[11px] text-[#58685F]">{new Date(tx.createdAt).toLocaleString()}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-[#26352F]">{formatCurrency(tx.amount, tx.currency)}</p>
                    <StatusBadge status={tx.status} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#26352F]">Paid Collections by Method</h2>
          {methods.length === 0 ? (
            <p className="text-xs text-[#58685F]">No settled payments collected yet.</p>
          ) : (
            <div className="space-y-2.5">
              {methods.map(([method, amt]) => (
                <div key={method} className="flex items-center justify-between text-xs bg-[#F6F4EC] border border-[#E5E9E3] rounded-xl px-3.5 py-2.5">
                  <span className="font-semibold text-[#26352F] capitalize">{method}</span>
                  <span className="font-bold text-[#244C40]">{formatCurrency(amt, 'INR')}</span>
                </div>
              ))}
            </div>
          )}
          <p className="text-[11px] text-[#58685F] bg-[#F6F4EC] p-3 rounded-xl border border-[#E5E9E3]">
            Clinical notes, prescriptions, and private consultation summaries remain hidden for billing staff.
          </p>
        </div>
      </section>
    </div>
  );
}

function CoordinatorView({ ov, navigate }) {
  const visits = ov.todayQueuePreview || [];
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KPITrendCard title="Follow-Ups Today" value={ov.todayAppointments ?? 0} period="Scheduled check-ins" icon="fa-phone-volume" colorScheme="purple" onDrillDown={() => navigate('/staff-dashboard/appointments')} drillDownLabel="Appointments" />
        <KPITrendCard title="Upcoming Visits" value={ov.upcomingAppointments ?? 0} period="Active booked pipeline" icon="fa-calendar-plus" colorScheme="emerald" />
        <KPITrendCard title="Pending Requests" value={ov.pendingApprovals ?? 0} period="Reschedule / confirmation queue" icon="fa-clock" colorScheme="amber" />
        <KPITrendCard title="Outreach Tasks" value={ov.pendingTasks ?? 0} period="Reminders due" icon="fa-list-check" colorScheme="magenta" onDrillDown={() => navigate('/staff-dashboard/tasks')} drillDownLabel="Open Tasks" />
      </section>

      <QuickActionGrid
        title="Patient Coordination Shortcuts"
        actions={[
          { label: 'Schedule Follow-Up Visit', hint: 'Open calendar & patient bookings', icon: CalendarCheck, onClick: () => navigate('/staff-dashboard/appointments') },
          { label: 'Patient Outreach List', hint: 'Contact authorized patients', icon: PhoneCall, onClick: () => navigate('/staff-dashboard/patients') },
        ]}
      />

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-[#E5E9E3] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5E9E3]">
            <h2 className="text-sm font-bold text-[#26352F]">Today's Coordinated Visits</h2>
          </div>
          <div className="divide-y divide-[#E5E9E3]">
            {visits.length === 0 ? (
              <p className="p-6 text-center text-xs text-[#58685F]">No coordinated visits today.</p>
            ) : (
              visits.map((v) => (
                <div key={v.id} className="px-5 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-[#26352F]">{v.patientName}</p>
                    <p className="text-[11px] text-[#58685F]">{v.scheduledTime} • {v.type}</p>
                  </div>
                  <StatusBadge status={v.status} />
                </div>
              ))
            )}
          </div>
        </div>
        <TaskChecklistCard title="Coordination & Reminder Tasks" tasks={ov.assignedTasksPreview || []} onOpenAll={() => navigate('/staff-dashboard/tasks')} />
      </section>
    </div>
  );
}

function PracticeManagerView({ ov, navigate, can }) {
  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KPITrendCard title="Today's Appointments" value={ov.todayAppointments ?? 0} period={`${ov.completedToday ?? 0} completed • ${ov.waitingQueue ?? 0} waiting`} icon="fa-hospital" colorScheme="purple" onDrillDown={() => navigate('/staff-dashboard/appointments')} drillDownLabel="Schedule" />
        <KPITrendCard title="Active Clinic Team" value={ov.activeStaffCount ?? 0} period={`${ov.presentTodayCount ?? 0} present today`} icon="fa-users-gear" colorScheme="emerald" onDrillDown={() => navigate('/staff-dashboard/team')} drillDownLabel="Team Ops" />
        <KPITrendCard title="Pending Leave Approvals" value={ov.pendingLeaveApprovalsCount ?? 0} period="Staff requests awaiting review" icon="fa-calendar-minus" colorScheme="amber" onDrillDown={() => navigate('/staff-dashboard/team')} drillDownLabel="Review Leaves" />
        {can('billing', 'view') ? (
          <KPITrendCard title="Today's Collections" value={formatCurrency(ov.todayCollectionAmount ?? 0, 'INR')} period={`${ov.pendingPaymentsCount ?? 0} pending invoices`} icon="fa-wallet" colorScheme="magenta" onDrillDown={() => navigate('/staff-dashboard/billing')} drillDownLabel="Billing" />
        ) : (
          <KPITrendCard title="Open Operational Tasks" value={ov.pendingTasks ?? 0} period="Team tasks" icon="fa-check-square" colorScheme="magenta" />
        )}
      </section>

      <QuickActionGrid
        title="Practice Operations Control"
        actions={[
          { label: 'Review Attendance & Leaves', hint: 'Approve time-off and shift corrections', icon: Building2, onClick: () => navigate('/staff-dashboard/team') },
          { label: 'Monitor Doctor Queue', hint: 'Track clinic flow & wait counts', icon: ListOrdered, onClick: () => navigate('/staff-dashboard/queue') },
          can('billing', 'view') && { label: 'Clinic Collections Summary', hint: 'Authorized financial overview', icon: Wallet, onClick: () => navigate('/staff-dashboard/billing') },
        ].filter(Boolean)}
      />

      <TaskChecklistCard title="Operational Tasks Assigned to Me" tasks={ov.assignedTasksPreview || []} onOpenAll={() => navigate('/staff-dashboard/tasks')} />
    </div>
  );
}

function CustomRoleView({ ov, activeTeam, navigate, can }) {
  const actions = [
    (can('appointments', 'view') || can('doctor_queue', 'view')) && { label: 'Open Appointments / Queue', hint: 'Authorized scheduling scope', icon: CalendarCheck, onClick: () => navigate('/staff-dashboard/appointments') },
    (can('vitals', 'view') || can('consultations', 'view')) && { label: 'Clinical Prep', hint: 'Authorized vitals & prep', icon: Stethoscope, onClick: () => navigate('/staff-dashboard/clinical') },
    can('billing', 'view') && { label: 'Billing & Collections', hint: 'Authorized financial scope', icon: Wallet, onClick: () => navigate('/staff-dashboard/billing') },
    can('patients', 'view') && { label: 'Patient Directory', hint: 'Authorized patient list', icon: Users, onClick: () => navigate('/staff-dashboard/patients') },
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {can('appointments', 'view') && (
          <KPITrendCard title="Today's Visits" value={ov.todayAppointments ?? 0} period="Clinic schedule" icon="fa-calendar-check" colorScheme="purple" />
        )}
        {(can('vitals', 'view') || can('consultations', 'view')) && (
          <KPITrendCard title="Prep Queue" value={ov.pendingVitalsCount ?? 0} period="Awaiting preparation" icon="fa-stethoscope" colorScheme="amber" />
        )}
        {can('billing', 'view') && (
          <KPITrendCard title="Billing Records" value={ov.billingRecordsCount ?? 0} period="Authorized scope" icon="fa-wallet" colorScheme="emerald" />
        )}
        <KPITrendCard title="Assigned Tasks" value={ov.pendingTasks ?? 0} period="Personal queue" icon="fa-check-square" colorScheme="magenta" onDrillDown={() => navigate('/staff-dashboard/tasks')} drillDownLabel="Open" />
      </section>

      <QuickActionGrid title="Authorized Workspace Modules" actions={actions} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <TaskChecklistCard title="Assigned Tasks" tasks={ov.assignedTasksPreview || []} onOpenAll={() => navigate('/staff-dashboard/tasks')} />
        <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#26352F]">Configured Module Access</h2>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(activeTeam.permissions_map || {}).map(([mod, acts]) => (
              <span key={mod} className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#EBF1EE] text-[#244C40] border border-[#C8D9CE]">
                {mod.replaceAll('_', ' ')}: {Array.isArray(acts) ? acts.join(', ') : ''}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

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

  return (
    <div className="space-y-6 animate-fade-in">
      <WelcomeBanner
        badge={activeTeam.role_name || roleMeta.name}
        meta={`Clinic Scope: ${roleMeta.dataScope}`}
        title={activeTeam.doctorName}
        subtitle={roleMeta.description}
        actions={[
          { label: 'Clock In / Shift', icon: Clock, primary: true, onClick: () => navigate('/staff-dashboard/attendance') },
          activeHrms && { label: `Payslips & Leave (${activeHrms.remainingLeaveDays}d)`, icon: FileText, onClick: () => navigate('/staff-dashboard/payslips') },
        ].filter(Boolean)}
      />

      {roleKey === 'receptionist' && <ReceptionistView ov={ov} navigate={navigate} can={can} />}
      {roleKey === 'nurse' && <NurseView ov={ov} navigate={navigate} />}
      {roleKey === 'clinic_assistant' && <ClinicAssistantView ov={ov} navigate={navigate} />}
      {roleKey === 'billing' && <BillingView ov={ov} navigate={navigate} />}
      {roleKey === 'patient_coordinator' && <CoordinatorView ov={ov} navigate={navigate} />}
      {roleKey === 'clinic_manager' && <PracticeManagerView ov={ov} navigate={navigate} can={can} />}
      {!['receptionist', 'nurse', 'clinic_assistant', 'billing', 'patient_coordinator', 'clinic_manager'].includes(roleKey) && (
        <CustomRoleView ov={ov} activeTeam={activeTeam} navigate={navigate} can={can} />
      )}

      {/* Compact Shift & Permission Boundary Footer */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-2">
          <h2 className="font-bold text-sm text-[#26352F]">My Shift &amp; Working Schedule</h2>
          {staffProfile ? (
            <div className="space-y-1 text-xs text-[#58685F]">
              <p className="text-sm font-bold text-[#244C40]">{staffProfile.shift}</p>
              <p>Timings: <strong className="text-[#26352F]">{staffProfile.work_start_time || '09:00'} – {staffProfile.work_end_time || '17:00'}</strong> (Break: {staffProfile.break_minutes ?? 30} mins)</p>
              <p>Working Days: <strong className="text-[#26352F]">{(staffProfile.working_days || ['Mon','Tue','Wed','Thu','Fri','Sat']).join(', ')}</strong> • Off: {staffProfile.weekly_off_day || 'Sun'}</p>
              <p>Employee ID: <strong className="text-[#26352F]">{staffProfile.employee_code || 'Assigned'}</strong> • Dept: {staffProfile.department || 'Clinical Support'}</p>
            </div>
          ) : (
            <p className="text-xs text-[#58685F]">Shift details will appear once configured by your doctor.</p>
          )}
        </div>
        <div className="bg-white rounded-2xl border border-[#E5E9E3] p-5 space-y-2">
          <h2 className="font-bold text-sm text-[#26352F]">Role Authority &amp; Clinical Privacy Boundary</h2>
          <p className="text-xs text-[#58685F] leading-relaxed">
            Every KPI and workflow above is strictly enforced on HealNari backend APIs. Prescribing, clinical approvals, and other clinics remain inaccessible.
          </p>
        </div>
      </section>
    </div>
  );
}
