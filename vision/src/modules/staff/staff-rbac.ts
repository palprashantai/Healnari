export const RBAC_MODULES = [
  'dashboard',
  'appointments',
  'patients',
  'consultations',
  'prescriptions',
  'lifestyle_plans',
  'doctor_calendar',
  'billing',
  'reports',
  'staff_management',
  'attendance',
  'leave_management',
  'notifications',
  'settings',
] as const;

export type RbacModule = (typeof RBAC_MODULES)[number];

export const RBAC_ACTIONS = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'export',
  'download',
  'manage',
] as const;

export type RbacAction = (typeof RBAC_ACTIONS)[number];

export type PermissionsMap = Partial<Record<RbacModule, RbacAction[]>>;

export type StaffRoleKey =
  | 'receptionist'
  | 'clinic_manager'
  | 'clinic_assistant'
  | 'nurse'
  | 'billing'
  | 'patient_coordinator'
  | 'custom';

export const STAFF_ROLE_KEYS: StaffRoleKey[] = [
  'receptionist',
  'clinic_manager',
  'clinic_assistant',
  'nurse',
  'billing',
  'patient_coordinator',
  'custom',
];

export const STAFF_LIFECYCLE_STATUSES = [
  'Draft',
  'Invited',
  'Active',
  'On Leave',
  'Suspended',
  'Resigned',
  'Terminated',
  'Deactivated',
] as const;

export type StaffLifecycleStatus = (typeof STAFF_LIFECYCLE_STATUSES)[number];

export interface RoleTemplateDefinition {
  slug: StaffRoleKey;
  name: string;
  description: string;
  dataScope: string;
  permissionsMap: PermissionsMap;
  restrictions: string[];
}

export const SYSTEM_ROLE_TEMPLATES: Record<
  Exclude<StaffRoleKey, 'custom'>,
  RoleTemplateDefinition
> = {
  receptionist: {
    slug: 'receptionist',
    name: 'Receptionist / Front Desk',
    description:
      'Manages appointment schedules, check-ins, rescheduling, and basic patient intake.',
    dataScope: 'scheduling_and_basic_intake',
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
    description:
      'Coordinates clinic operations, staff scheduling, attendance/leave reviews, and operational reports.',
    dataScope: 'clinic_operations',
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
      'No independent diagnosis, prescription approval, or consultation editing',
      'Adding staff, changing roles/permissions, or security settings requires explicit doctor approval',
    ],
  },
  nurse: {
    slug: 'nurse',
    name: 'Nurse / Clinical Assistant',
    description:
      'Supports assigned consultation preparation, clinical triage observations, and care plans.',
    dataScope: 'assigned_clinical_support',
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
      'No financial administration unless separately authorized',
    ],
  },
  clinic_assistant: {
    slug: 'clinic_assistant',
    name: 'Clinic Assistant',
    description:
      'Assists with appointment preparation, basic patient check-in, and assigned clinic tasks.',
    dataScope: 'scheduling_and_basic_intake',
    permissionsMap: {
      dashboard: ['view'],
      appointments: ['view', 'edit'],
      patients: ['view'],
      doctor_calendar: ['view'],
      attendance: ['view', 'create'],
      leave_management: ['view', 'create'],
      notifications: ['view'],
    },
    restrictions: [
      'No access to full medical records or private consultation notes',
      'No prescription creation or approval',
      'No financial or permission management',
    ],
  },
  billing: {
    slug: 'billing',
    name: 'Billing Executive',
    description:
      'Manages payment status, patient invoices, billing operations, and financial reports.',
    dataScope: 'billing_records_only',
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
      'No access to private consultation notes, prescriptions, or full medical records',
      'No unauthorized refunds or doctor payout configuration',
    ],
  },
  patient_coordinator: {
    slug: 'patient_coordinator',
    name: 'Patient Coordinator',
    description:
      'Coordinates follow-ups, patient reminders, appointment preparation, and outreach tasks.',
    dataScope: 'follow_up_coordination',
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
      'Limited to patient contact and scheduling coordination',
      'No access to private clinical notes, prescriptions, or billing settings',
    ],
  },
};

/**
 * Legacy flat permission keys kept in sync with permissions_map for
 * backward-compatibility with existing endpoint guards and tests.
 */
export const STAFF_ROLE_PERMISSIONS = {
  receptionist: ['appointments.view', 'patients.basic.view'],
  clinic_manager: [
    'appointments.view',
    'patients.basic.view',
    'billing.view',
    'staff.manage',
  ],
  clinic_assistant: ['appointments.view', 'patients.basic.view'],
  nurse: ['appointments.view', 'patients.basic.view'],
  billing: ['billing.view', 'payments.status.view'],
  patient_coordinator: ['appointments.view', 'patients.basic.view'],
} as const;

/** Hard clinical & privilege boundaries staff can NEVER be granted. */
const DISALLOWED_STAFF_PERMISSIONS: Partial<Record<RbacModule, RbacAction[]>> =
  {
    prescriptions: ['create', 'edit', 'delete', 'approve', 'manage'],
    consultations: ['delete', 'approve', 'manage'],
    settings: ['create', 'edit', 'delete', 'approve', 'manage'],
    staff_management: ['create', 'delete', 'approve', 'manage'],
  };

/**
 * Strips unknown modules/actions and blocks clinical-safety / privilege-escalation grants
 * (e.g., prescription issuance/approval or modifying doctor security settings).
 */
export function sanitizePermissionsMap(raw: unknown): PermissionsMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const cleaned: PermissionsMap = {};
  for (const mod of RBAC_MODULES) {
    const candidate = (raw as Record<string, unknown>)[mod];
    if (!Array.isArray(candidate)) continue;
    const blocked = new Set(DISALLOWED_STAFF_PERMISSIONS[mod] || []);
    const actions = Array.from(
      new Set(
        candidate.filter(
          (act): act is RbacAction =>
            typeof act === 'string' &&
            (RBAC_ACTIONS as readonly string[]).includes(act) &&
            !blocked.has(act as RbacAction),
        ),
      ),
    );
    if (actions.length > 0) {
      cleaned[mod] = actions;
    }
  }
  return cleaned;
}

export function flattenPermissionsMap(map: PermissionsMap): string[] {
  const flat: string[] = [];
  for (const [mod, actions] of Object.entries(map)) {
    if (!Array.isArray(actions)) continue;
    for (const act of actions) {
      flat.push(`${mod}.${act}`);
    }
  }
  if (hasModulePermission(map, [], 'appointments', 'view')) {
    flat.push('appointments.view');
  }
  if (hasModulePermission(map, [], 'patients', 'view')) {
    flat.push('patients.basic.view');
  }
  if (hasModulePermission(map, [], 'billing', 'view')) {
    flat.push('billing.view', 'payments.status.view');
  }
  return Array.from(new Set(flat));
}

export function defaultPermissionsForRole(
  roleKey: StaffRoleKey,
): PermissionsMap {
  if (roleKey === 'custom') return {};
  return { ...(SYSTEM_ROLE_TEMPLATES[roleKey]?.permissionsMap || {}) };
}

export function hasModulePermission(
  permissionsMap: PermissionsMap | null | undefined,
  legacyPermissions: string[] | null | undefined,
  module: RbacModule,
  action: RbacAction,
): boolean {
  const actions = permissionsMap?.[module];
  if (Array.isArray(actions)) {
    if (actions.includes(action)) return true;
    if (
      actions.includes('manage') &&
      action !== 'delete' &&
      action !== 'approve'
    ) {
      return true;
    }
  }
  if (Array.isArray(legacyPermissions)) {
    if (legacyPermissions.includes(`${module}.${action}`)) return true;
    if (
      module === 'appointments' &&
      action === 'view' &&
      legacyPermissions.includes('appointments.view')
    )
      return true;
    if (
      module === 'patients' &&
      action === 'view' &&
      legacyPermissions.includes('patients.basic.view')
    )
      return true;
    if (
      module === 'billing' &&
      action === 'view' &&
      legacyPermissions.includes('billing.view')
    )
      return true;
  }
  return false;
}
