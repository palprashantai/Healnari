export const RBAC_MODULES = [
  { key: 'dashboard', label: 'Dashboard', hint: 'Role-specific KPIs & overview' },
  { key: 'appointments', label: 'Appointments', hint: 'Scheduling, check-in, queue & rescheduling' },
  { key: 'patients', label: 'Patients', hint: 'Contact intake vs authorized care vs billing only' },
  { key: 'consultations', label: 'Consultations', hint: 'Visit preparation & clinical support' },
  { key: 'prescriptions', label: 'Prescriptions', hint: 'View-only issued Rx (never create/approve)' },
  { key: 'lifestyle_plans', label: 'Lifestyle Plans', hint: 'Diet & wellness plan viewing/download' },
  { key: 'doctor_calendar', label: 'Doctor Calendar', hint: 'View clinician slot availability' },
  { key: 'billing', label: 'Billing', hint: 'Payment status, invoices & receipts' },
  { key: 'reports', label: 'Reports', hint: 'Operational & billing summaries' },
  { key: 'staff_management', label: 'Staff Management', hint: 'Team operations (non-privileged)' },
  { key: 'attendance', label: 'Attendance', hint: 'Clock-in/out, working hours & corrections' },
  { key: 'leave_management', label: 'Leave Management', hint: 'Leave requests & approvals' },
  { key: 'notifications', label: 'Notifications', hint: 'Clinic operational alerts' },
  { key: 'settings', label: 'Settings', hint: 'Restricted read-only unless doctor' },
];

export const RBAC_ACTIONS = [
  { key: 'view', label: 'View' },
  { key: 'create', label: 'Create' },
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
  { key: 'approve', label: 'Approve' },
  { key: 'export', label: 'Export' },
  { key: 'download', label: 'Download' },
  { key: 'manage', label: 'Manage' },
];

export const BLOCKED_STAFF_ACTIONS = {
  prescriptions: new Set(['create', 'edit', 'delete', 'approve', 'manage']),
  consultations: new Set(['delete', 'approve', 'manage']),
  settings: new Set(['create', 'edit', 'delete', 'approve', 'manage']),
  staff_management: new Set(['create', 'delete', 'approve', 'manage']),
};

export const ROLE_TEMPLATES = {
  receptionist: {
    slug: 'receptionist',
    name: 'Receptionist / Front Desk',
    description: 'Manages clinic scheduling, check-in queue, rescheduling, and patient coordination.',
    dataScope: 'Scheduling & Basic Intake',
    permissionsMap: {
      dashboard: ['view'],
      appointments: ['view', 'create', 'edit', 'manage'],
      patients: ['view', 'create', 'edit'],
      doctor_calendar: ['view'],
      billing: ['view'],
      attendance: ['view', 'create'],
      leave_management: ['view', 'create'],
      notifications: ['view'],
    },
    restrictions: [
      'No access to full medical records or private consultation notes',
      'No prescription creation or approval',
      'No doctor financial payouts or staff permission management',
    ],
  },
  clinic_manager: {
    slug: 'clinic_manager',
    name: 'Clinic Manager / Practice Manager',
    description: 'Oversees clinic staff operations, schedules, attendance/leave reviews, and reports.',
    dataScope: 'Clinic Operations',
    permissionsMap: {
      dashboard: ['view'],
      appointments: ['view', 'create', 'edit', 'manage'],
      patients: ['view'],
      doctor_calendar: ['view'],
      billing: ['view', 'export'],
      reports: ['view', 'export', 'download'],
      staff_management: ['view', 'edit'],
      attendance: ['view', 'edit', 'approve', 'manage'],
      leave_management: ['view', 'create', 'approve', 'manage'],
      notifications: ['view', 'create'],
    },
    restrictions: [
      'No independent diagnosis or prescription approval',
      'Adding staff or elevating permissions requires explicit doctor authorization',
    ],
  },
  nurse: {
    slug: 'nurse',
    name: 'Nurse / Clinical Assistant',
    description: 'Supports assigned appointments, consultation prep, observations, and lifestyle plans.',
    dataScope: 'Assigned Clinical Support',
    permissionsMap: {
      dashboard: ['view'],
      appointments: ['view', 'edit'],
      patients: ['view'],
      consultations: ['view', 'create'],
      prescriptions: ['view'],
      lifestyle_plans: ['view', 'download'],
      doctor_calendar: ['view'],
      attendance: ['view', 'create'],
      leave_management: ['view', 'create'],
      notifications: ['view'],
    },
    restrictions: [
      'No independent diagnosis or prescription creation/approval',
      'No unrestricted access to unassigned patients',
      'No financial administration access',
    ],
  },
  billing: {
    slug: 'billing',
    name: 'Billing Executive',
    description: 'Manages authorized billing records, payment status, invoices, and billing reports.',
    dataScope: 'Billing Records Only',
    permissionsMap: {
      dashboard: ['view'],
      appointments: ['view'],
      patients: ['view'],
      billing: ['view', 'create', 'edit', 'download', 'manage'],
      reports: ['view', 'export', 'download'],
      attendance: ['view', 'create'],
      leave_management: ['view', 'create'],
      notifications: ['view'],
    },
    restrictions: [
      'No private consultation notes, prescriptions, or medical records',
      'No unauthorized refunds or doctor payout configuration',
    ],
  },
  patient_coordinator: {
    slug: 'patient_coordinator',
    name: 'Patient Coordinator',
    description: 'Manages follow-up scheduling, patient outreach, reminders, and visit preparation.',
    dataScope: 'Follow-Up Coordination',
    permissionsMap: {
      dashboard: ['view'],
      appointments: ['view', 'create', 'edit'],
      patients: ['view'],
      consultations: ['view'],
      lifestyle_plans: ['view'],
      doctor_calendar: ['view'],
      attendance: ['view', 'create'],
      leave_management: ['view', 'create'],
      notifications: ['view'],
    },
    restrictions: [
      'Limited patient contact & follow-up scheduling only',
      'No access to clinical notes, prescriptions, or billing settings',
    ],
  },
  custom: {
    slug: 'custom',
    name: 'Custom Role',
    description: 'Starts with zero permissions — explicitly grant only required capabilities.',
    dataScope: 'Explicitly Configured',
    permissionsMap: {},
    restrictions: [
      'Cannot exceed the doctor’s clinical or security authority',
      'Clinical prescribing and permission elevation remain blocked',
    ],
  },
};

export const LIFECYCLE_STATUS_STYLE = {
  Draft: 'bg-[#F0EFE9] text-[#58685F] border-[#E5E9E3]',
  Invited: 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  Active: 'bg-[#EDF6F2] text-[#246649] border-[#C6E2D5]',
  'On Leave': 'bg-[#FBF2F1] text-[#824B45] border-[#EED4D0]',
  Suspended: 'bg-[#FBF5EA] text-[#8F601C] border-[#EAD5B0]',
  Resigned: 'bg-[#F0EFE9] text-[#58685F] border-[#E5E9E3]',
  Terminated: 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]',
  Deactivated: 'bg-[#FBF0F0] text-[#9E3A38] border-[#ECCACA]',
};

export function hasStaffPermission(membership, moduleKey, actionKey = 'view') {
  if (!membership) return false;
  const map = membership.permissions_map || ROLE_TEMPLATES[membership.role_key]?.permissionsMap || {};
  const actions = map?.[moduleKey];
  if (Array.isArray(actions)) {
    if (actions.includes(actionKey)) return true;
    if (actions.includes('manage') && actionKey !== 'delete' && actionKey !== 'approve') return true;
  }
  const flat = membership.permissions || [];
  if (flat.includes(`${moduleKey}.${actionKey}`)) return true;
  if (moduleKey === 'appointments' && actionKey === 'view' && flat.includes('appointments.view')) return true;
  if (moduleKey === 'patients' && actionKey === 'view' && flat.includes('patients.basic.view')) return true;
  if (moduleKey === 'billing' && actionKey === 'view' && flat.includes('billing.view')) return true;
  return false;
}
