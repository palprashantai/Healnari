export const RBAC_MODULES = [
  { key: 'dashboard', label: 'Dashboard', hint: 'Role-specific KPIs & overview' },
  { key: 'appointments', label: 'Appointments', hint: 'Scheduling, approvals & rescheduling' },
  { key: 'doctor_queue', label: 'Doctor Queue', hint: 'Live OPD tokens, walk-ins & queue status' },
  { key: 'patient_registration', label: 'Patient Registration', hint: 'Front-desk registration & intake' },
  { key: 'patients', label: 'Patient Directory', hint: 'Contact directory vs clinical scope' },
  { key: 'consultations', label: 'Consultation Status', hint: 'Visit preparation & consultation status' },
  { key: 'clinical_records', label: 'Clinical Records', hint: 'View-only authorized care context' },
  { key: 'vitals', label: 'Vitals', hint: 'Pre-consultation vitals (BP, Pulse, Temp, Weight)' },
  { key: 'prescriptions', label: 'Prescriptions', hint: 'View-only issued Rx (never create/approve)' },
  { key: 'lifestyle_plans', label: 'Lifestyle Plans', hint: 'Diet & wellness plan viewing/download' },
  { key: 'doctor_calendar', label: 'Doctor Calendar', hint: 'View clinician slot availability' },
  { key: 'billing', label: 'Billing', hint: 'Consultation invoices & fee summaries' },
  { key: 'payments', label: 'Payments', hint: 'Offline Cash / UPI / Card collections' },
  { key: 'refunds', label: 'Refunds', hint: 'Submit refund requests (never self-approve)' },
  { key: 'receipts', label: 'Receipts', hint: 'Generate & print official payment receipts' },
  { key: 'reports', label: 'Reports', hint: 'Operational & billing summaries' },
  { key: 'staff_management', label: 'Staff Management', hint: 'Team operations (non-privileged)' },
  { key: 'attendance', label: 'Attendance', hint: 'Clock-in/out, working hours & corrections' },
  { key: 'leave_management', label: 'Leave Management', hint: 'Leave requests & approvals' },
  { key: 'notifications', label: 'Notifications', hint: 'Clinic operational alerts' },
  { key: 'audit_logs', label: 'Audit Logs', hint: 'Read-only clinic staff activity logs' },
  { key: 'settings', label: 'Clinic Settings', hint: 'Restricted read-only unless doctor' },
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
  clinical_records: new Set(['create', 'edit', 'delete', 'approve', 'manage']),
  refunds: new Set(['approve', 'delete', 'manage']),
  audit_logs: new Set(['create', 'edit', 'delete', 'approve', 'manage']),
  settings: new Set(['create', 'edit', 'delete', 'approve', 'manage']),
  staff_management: new Set(['create', 'delete', 'approve', 'manage']),
};

export const ROLE_TEMPLATES = {
  receptionist: {
    slug: 'receptionist',
    name: 'Receptionist / Front Desk',
    description: 'Manages appointments, live doctor queue tokens, patient registration, offline payments, and receipts.',
    dataScope: 'Scheduling & Front Desk',
    permissionsMap: {
      dashboard: ['view'],
      appointments: ['view', 'create', 'edit', 'manage'],
      doctor_queue: ['view', 'create', 'edit', 'manage'],
      patient_registration: ['view', 'create'],
      patients: ['view', 'edit'],
      doctor_calendar: ['view'],
      billing: ['view'],
      payments: ['view', 'create', 'edit'],
      refunds: ['view', 'create'],
      receipts: ['view', 'create', 'download'],
      attendance: ['view', 'create'],
      leave_management: ['view', 'create'],
      notifications: ['view', 'create'],
    },
    restrictions: [
      'No access to full medical records or private consultation notes',
      'No prescription creation or approval',
      'Cannot approve own refunds or alter doctor fees',
    ],
  },
  clinic_manager: {
    slug: 'clinic_manager',
    name: 'Clinic Manager / Practice Manager',
    description: 'Oversees clinic operations, queue overview, attendance/leave approvals, reports, and audit logs.',
    dataScope: 'Clinic Operations',
    permissionsMap: {
      dashboard: ['view'],
      appointments: ['view', 'create', 'edit', 'manage'],
      doctor_queue: ['view', 'manage'],
      patients: ['view'],
      doctor_calendar: ['view'],
      billing: ['view', 'export'],
      payments: ['view', 'export'],
      refunds: ['view'],
      receipts: ['view', 'download'],
      reports: ['view', 'export', 'download'],
      staff_management: ['view', 'edit'],
      attendance: ['view', 'edit', 'approve', 'manage'],
      leave_management: ['view', 'create', 'approve', 'manage'],
      notifications: ['view', 'create'],
      audit_logs: ['view', 'export'],
    },
    restrictions: [
      'No independent diagnosis or prescription approval',
      'Adding staff or elevating permissions requires explicit doctor authorization',
    ],
  },
  nurse: {
    slug: 'nurse',
    name: 'Nurse / Clinical Assistant',
    description: 'Records triage vitals, prepares consultations, and views authorized care plans & issued Rx (read-only).',
    dataScope: 'Assigned Clinical Support',
    permissionsMap: {
      dashboard: ['view'],
      appointments: ['view', 'edit'],
      doctor_queue: ['view'],
      patients: ['view'],
      consultations: ['view', 'create'],
      vitals: ['view', 'create', 'edit'],
      clinical_records: ['view'],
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
  clinic_assistant: {
    slug: 'clinic_assistant',
    name: 'Clinic Assistant',
    description: 'Assists with appointment preparation, queue check-in, and assigned clinic support tasks.',
    dataScope: 'Scheduling & Visit Prep',
    permissionsMap: {
      dashboard: ['view'],
      appointments: ['view', 'edit'],
      doctor_queue: ['view', 'edit'],
      patients: ['view'],
      consultations: ['view'],
      doctor_calendar: ['view'],
      attendance: ['view', 'create'],
      leave_management: ['view', 'create'],
      notifications: ['view'],
    },
    restrictions: [
      'No access to private consultation notes or prescriptions',
      'No financial or permission management',
    ],
  },
  billing: {
    slug: 'billing',
    name: 'Billing / Accounts Executive',
    description: 'Manages invoices, offline collections, payment verification, receipts, refunds, and reports.',
    dataScope: 'Billing Records Only',
    permissionsMap: {
      dashboard: ['view'],
      appointments: ['view'],
      patients: ['view'],
      billing: ['view', 'create', 'edit', 'download', 'manage'],
      payments: ['view', 'create', 'edit', 'export'],
      refunds: ['view', 'create'],
      receipts: ['view', 'create', 'download'],
      reports: ['view', 'export', 'download'],
      attendance: ['view', 'create'],
      leave_management: ['view', 'create'],
      notifications: ['view'],
    },
    restrictions: [
      'No private consultation notes, vitals, or prescriptions',
      'No self-approval of refunds or doctor payout configuration',
    ],
  },
  patient_coordinator: {
    slug: 'patient_coordinator',
    name: 'Patient Coordinator',
    description: 'Manages follow-up scheduling, patient outreach, registration coordination, and wellness plans.',
    dataScope: 'Follow-Up Coordination',
    permissionsMap: {
      dashboard: ['view'],
      appointments: ['view', 'create', 'edit'],
      doctor_queue: ['view'],
      patient_registration: ['view', 'create'],
      patients: ['view'],
      consultations: ['view'],
      lifestyle_plans: ['view'],
      doctor_calendar: ['view'],
      attendance: ['view', 'create'],
      leave_management: ['view', 'create'],
      notifications: ['view', 'create'],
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
      'Clinical prescribing, audit modification, and refund approval remain blocked',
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

const HOSPITAL_EXPANSION_MODULES = [
  'doctor_queue',
  'patient_registration',
  'payments',
  'refunds',
  'receipts',
  'vitals',
  'clinical_records',
  'audit_logs',
];

export function resolveEffectiveStaffPermissionsMap(membership) {
  if (!membership) return {};
  const roleKey = String(membership.role_key || '').trim().toLowerCase();
  const baseMap = ROLE_TEMPLATES[roleKey]?.permissionsMap || {};
  const stored = membership.permissions_map;
  if (!stored || typeof stored !== 'object' || Object.keys(stored).length === 0) {
    return baseMap;
  }
  if (roleKey === 'custom' || membership.role_id) {
    return stored;
  }
  const hasExpanded = HOSPITAL_EXPANSION_MODULES.some(
    (mod) => Array.isArray(stored[mod]) && stored[mod].length > 0,
  );
  if (hasExpanded) return stored;
  const merged = { ...baseMap };
  for (const [mod, acts] of Object.entries(stored)) {
    const combined = Array.from(new Set([...(baseMap[mod] || []), ...(Array.isArray(acts) ? acts : [])]));
    if (combined.length > 0) merged[mod] = combined;
  }
  return merged;
}

export function hasStaffPermission(membership, moduleKey, actionKey = 'view') {
  if (!membership) return false;
  const map = resolveEffectiveStaffPermissionsMap(membership);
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
