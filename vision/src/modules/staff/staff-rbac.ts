export const RBAC_MODULES = [
  'dashboard',
  'appointments',
  'doctor_queue',
  'patient_registration',
  'patients',
  'consultations',
  'clinical_records',
  'vitals',
  'prescriptions',
  'lifestyle_plans',
  'doctor_calendar',
  'billing',
  'payments',
  'refunds',
  'receipts',
  'reports',
  'staff_management',
  'attendance',
  'leave_management',
  'notifications',
  'audit_logs',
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
      'Manages appointments, live doctor queue tokens, patient registration, offline payments, and receipts.',
    dataScope: 'scheduling_and_basic_intake',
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
    description:
      'Coordinates clinic operations, staff scheduling, attendance/leave reviews, operational reports, and audit logs.',
    dataScope: 'clinic_operations',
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
      'No independent diagnosis, prescription approval, or consultation editing',
      'Adding staff, changing roles/permissions, or security settings requires explicit doctor approval',
    ],
  },
  nurse: {
    slug: 'nurse',
    name: 'Nurse / Clinical Assistant',
    description:
      'Records triage vitals, prepares consultations, and views authorized care plans & issued Rx (read-only).',
    dataScope: 'assigned_clinical_support',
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
      'No financial administration unless separately authorized',
    ],
  },
  clinic_assistant: {
    slug: 'clinic_assistant',
    name: 'Clinic Assistant',
    description:
      'Assists with appointment preparation, queue check-in, and assigned clinic support tasks.',
    dataScope: 'scheduling_and_basic_intake',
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
      'No access to full medical records or private consultation notes',
      'No prescription creation or approval',
      'No financial or permission management',
    ],
  },
  billing: {
    slug: 'billing',
    name: 'Billing / Accounts Executive',
    description:
      'Manages payment verification, patient invoices, offline collections, receipts, refunds, and financial reports.',
    dataScope: 'billing_records_only',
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
      'No access to private consultation notes, vitals, or prescriptions',
      'No self-approval of refunds or doctor payout configuration',
    ],
  },
  patient_coordinator: {
    slug: 'patient_coordinator',
    name: 'Patient Coordinator',
    description:
      'Coordinates follow-ups, patient reminders, intake coordination, and lifestyle plan check-ins.',
    dataScope: 'follow_up_coordination',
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
      'Limited to patient contact and scheduling coordination',
      'No access to private clinical notes, prescriptions, or billing settings',
    ],
  },
};

export const STAFF_ROLE_PERMISSIONS = {
  receptionist: [
    'appointments.view',
    'patients.basic.view',
    'doctor_queue.view',
  ],
  clinic_manager: [
    'appointments.view',
    'patients.basic.view',
    'billing.view',
    'staff.manage',
    'audit_logs.view',
  ],
  clinic_assistant: [
    'appointments.view',
    'patients.basic.view',
    'doctor_queue.view',
  ],
  nurse: ['appointments.view', 'patients.basic.view', 'vitals.create'],
  billing: ['billing.view', 'payments.status.view', 'receipts.view'],
  patient_coordinator: ['appointments.view', 'patients.basic.view'],
} as const;

/** Hard clinical & privilege boundaries staff can NEVER be granted. */
const DISALLOWED_STAFF_PERMISSIONS: Partial<Record<RbacModule, RbacAction[]>> =
  {
    prescriptions: ['create', 'edit', 'delete', 'approve', 'manage'],
    consultations: ['delete', 'approve', 'manage'],
    clinical_records: ['create', 'edit', 'delete', 'approve', 'manage'],
    refunds: ['approve', 'delete', 'manage'],
    audit_logs: ['create', 'edit', 'delete', 'approve', 'manage'],
    settings: ['create', 'edit', 'delete', 'approve', 'manage'],
    staff_management: ['create', 'delete', 'approve', 'manage'],
  };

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

export function normalizeStaffRoleKey(
  roleKey?: string | null,
  roleName?: string | null,
): StaffRoleKey {
  const rawKey = String(roleKey || '')
    .trim()
    .toLowerCase();
  if (
    rawKey === 'receptionist' ||
    rawKey === 'clinic_manager' ||
    rawKey === 'clinic_assistant' ||
    rawKey === 'nurse' ||
    rawKey === 'billing' ||
    rawKey === 'patient_coordinator' ||
    rawKey === 'custom'
  ) {
    return rawKey;
  }
  const title = `${rawKey} ${String(roleName || '').toLowerCase()}`;
  if (title.includes('recept') || title.includes('front')) {
    return 'receptionist';
  }
  if (title.includes('manager')) return 'clinic_manager';
  if (title.includes('nurse')) return 'nurse';
  if (title.includes('bill') || title.includes('account')) return 'billing';
  if (title.includes('coord')) return 'patient_coordinator';
  if (title.includes('custom')) return 'custom';
  return 'clinic_assistant';
}

export function defaultPermissionsForRole(
  roleKey: string | null | undefined,
): PermissionsMap {
  const normalized = normalizeStaffRoleKey(roleKey);
  if (normalized === 'custom') return {};
  return { ...(SYSTEM_ROLE_TEMPLATES[normalized]?.permissionsMap || {}) };
}

const HOSPITAL_EXPANSION_MODULES: readonly RbacModule[] = [
  'doctor_queue',
  'patient_registration',
  'payments',
  'refunds',
  'receipts',
  'vitals',
  'clinical_records',
  'audit_logs',
];

/**
 * Resolves the effective runtime permissions map for a staff membership:
 * 1) Empty/legacy `{}` maps inherit the system role template defaults.
 * 2) Pre-expansion 14-module system-role maps (no hospital modules & no custom roleId)
 *    are upgraded cleanly with the system role's hospital modules (`doctor_queue`,
 *    `payments`, `patient_registration`, `receipts`, `refunds`).
 * 3) Explicit custom roles (`roleKey === 'custom'` or custom `roleId`) are preserved as saved.
 */
export function resolveEffectivePermissionsMap(
  roleKey?: string | null,
  storedMap?: PermissionsMap | Record<string, unknown> | null,
  roleId?: string | null,
  roleName?: string | null,
): PermissionsMap {
  const normalized = normalizeStaffRoleKey(roleKey, roleName);
  const rawObj =
    storedMap && typeof storedMap === 'object' && !Array.isArray(storedMap)
      ? (storedMap as PermissionsMap)
      : {};
  const hasStoredEntries = Object.keys(rawObj).length > 0;
  const baseMap =
    normalized === 'custom' ? {} : defaultPermissionsForRole(normalized);

  if (!hasStoredEntries) {
    return normalized === 'custom' ? {} : sanitizePermissionsMap(baseMap);
  }

  const sanitizedStored = sanitizePermissionsMap(rawObj);
  if (normalized === 'custom' || roleId) {
    return sanitizedStored;
  }

  const hasExpandedModules = HOSPITAL_EXPANSION_MODULES.some((mod) => {
    const acts = sanitizedStored[mod];
    return Array.isArray(acts) && acts.length > 0;
  });
  if (hasExpandedModules) {
    return sanitizedStored;
  }

  const merged: PermissionsMap = { ...baseMap };
  for (const mod of RBAC_MODULES) {
    const baseActions = baseMap[mod] || [];
    const savedActions = sanitizedStored[mod] || [];
    const combined = Array.from(new Set([...baseActions, ...savedActions]));
    if (combined.length > 0) {
      merged[mod] = combined;
    }
  }
  return sanitizePermissionsMap(merged);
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
