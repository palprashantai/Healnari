export const ADMIN_RBAC_MODULES = [
  'dashboard',
  'analytics',
  'doctors',
  'verification',
  'patients',
  'appointments',
  'finance',
  'reports',
  'specialties',
  'staff_oversight',
  'support',
  'cms',
  'notifications',
  'settings',
  'admin_roles',
  'audit_logs',
  'crons',
] as const;

export type AdminRbacModule = (typeof ADMIN_RBAC_MODULES)[number];

export const ADMIN_RBAC_ACTIONS = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'export',
  'manage',
] as const;

export type AdminRbacAction = (typeof ADMIN_RBAC_ACTIONS)[number];

export type AdminPermissionsMap = Partial<
  Record<AdminRbacModule, AdminRbacAction[]>
>;

export type AdminRoleKey =
  | 'super_admin'
  | 'operations_admin'
  | 'verification_admin'
  | 'finance_admin'
  | 'support_admin'
  | 'content_admin'
  | 'technical_admin'
  | 'custom';

export interface AdminRoleDefinition {
  key: AdminRoleKey;
  name: string;
  description: string;
  permissionsMap: AdminPermissionsMap;
}

const FULL_MOD_ACTIONS: AdminRbacAction[] = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'export',
  'manage',
];

export const ADMIN_ROLE_TEMPLATES: Record<
  Exclude<AdminRoleKey, 'custom'>,
  AdminRoleDefinition
> = {
  super_admin: {
    key: 'super_admin',
    name: 'Super Admin',
    description:
      'Full platform control across clinical operations, finance policy, security, admin RBAC, and audit logs.',
    permissionsMap: Object.fromEntries(
      ADMIN_RBAC_MODULES.map((m) => [
        m,
        m === 'audit_logs' ? ['view', 'export'] : [...FULL_MOD_ACTIONS],
      ]),
    ),
  },
  operations_admin: {
    key: 'operations_admin',
    name: 'Operations Admin',
    description:
      'Manages doctor/patient account operations, platform appointment monitoring, specialties, and staff incident oversight.',
    permissionsMap: {
      dashboard: ['view'],
      analytics: ['view'],
      doctors: ['view', 'edit', 'manage'],
      verification: ['view'],
      patients: ['view', 'edit'],
      appointments: ['view', 'edit', 'manage'],
      specialties: ['view', 'create', 'edit'],
      staff_oversight: ['view', 'edit'],
      support: ['view', 'edit'],
      notifications: ['view', 'create'],
      audit_logs: ['view'],
    },
  },
  verification_admin: {
    key: 'verification_admin',
    name: 'Doctor Verification Admin',
    description:
      'Reviews clinician credentials, approves or rejects verification applications, and monitors verification history.',
    permissionsMap: {
      dashboard: ['view'],
      doctors: ['view'],
      verification: ['view', 'approve', 'edit', 'manage'],
      audit_logs: ['view'],
    },
  },
  finance_admin: {
    key: 'finance_admin',
    name: 'Finance Admin',
    description:
      'Handles platform revenue analytics, 10% commission policies, refunds, doctor payouts, and financial CSV exports.',
    permissionsMap: {
      dashboard: ['view'],
      analytics: ['view', 'export'],
      doctors: ['view'],
      patients: ['view'],
      appointments: ['view'],
      finance: ['view', 'create', 'edit', 'approve', 'export', 'manage'],
      reports: ['view', 'create', 'export'],
      support: ['view'],
      notifications: ['view'],
      audit_logs: ['view', 'export'],
    },
  },
  support_admin: {
    key: 'support_admin',
    name: 'Support Admin',
    description:
      'Handles patient, doctor, and clinic support tickets, booking disputes, and user account troubleshooting.',
    permissionsMap: {
      dashboard: ['view'],
      doctors: ['view'],
      patients: ['view', 'edit'],
      appointments: ['view'],
      staff_oversight: ['view'],
      support: ['view', 'create', 'edit', 'approve', 'manage'],
      notifications: ['view', 'create'],
      audit_logs: ['view'],
    },
  },
  content_admin: {
    key: 'content_admin',
    name: 'Content Admin',
    description:
      'Manages CMS health articles, clinical guides, FAQs, landing page copy, specialties metadata, and SEO.',
    permissionsMap: {
      dashboard: ['view'],
      analytics: ['view'],
      specialties: ['view', 'create', 'edit'],
      cms: ['view', 'create', 'edit', 'delete', 'approve', 'manage'],
      notifications: ['view', 'create'],
    },
  },
  technical_admin: {
    key: 'technical_admin',
    name: 'Technical Admin',
    description:
      'Monitors system health, scheduled cron automations, email delivery logs, integration diagnostics, and security audit logs.',
    permissionsMap: {
      dashboard: ['view'],
      analytics: ['view'],
      staff_oversight: ['view'],
      notifications: ['view'],
      settings: ['view', 'edit'],
      audit_logs: ['view', 'export'],
      crons: ['view', 'edit', 'manage'],
    },
  },
};

export function sanitizeAdminPermissionsMap(raw: unknown): AdminPermissionsMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const cleaned: AdminPermissionsMap = {};
  for (const mod of ADMIN_RBAC_MODULES) {
    const candidate = (raw as Record<string, unknown>)[mod];
    if (!Array.isArray(candidate)) continue;
    const actions = Array.from(
      new Set(
        candidate.filter((act): act is AdminRbacAction =>
          (ADMIN_RBAC_ACTIONS as readonly string[]).includes(String(act)),
        ),
      ),
    ).filter(
      (act) => !(mod === 'audit_logs' && (act === 'delete' || act === 'edit')),
    );
    if (actions.length > 0) cleaned[mod] = actions;
  }
  return cleaned;
}

export function resolveEffectiveAdminPermissions(
  roleKey?: string | null,
  storedMap?: AdminPermissionsMap | null,
): AdminPermissionsMap {
  const key = String(roleKey || 'super_admin')
    .trim()
    .toLowerCase() as AdminRoleKey;
  if (key === 'custom') {
    return sanitizeAdminPermissionsMap(storedMap);
  }
  const tpl =
    key === 'super_admin' ||
    key === 'operations_admin' ||
    key === 'verification_admin' ||
    key === 'finance_admin' ||
    key === 'support_admin' ||
    key === 'content_admin' ||
    key === 'technical_admin'
      ? ADMIN_ROLE_TEMPLATES[key]
      : null;
  if (!tpl) {
    return ADMIN_ROLE_TEMPLATES.super_admin.permissionsMap;
  }
  if (storedMap && Object.keys(storedMap).length > 0) {
    return sanitizeAdminPermissionsMap(storedMap);
  }
  return tpl.permissionsMap;
}

export function hasAdminPermission(
  permissionsMap: AdminPermissionsMap | null | undefined,
  module: AdminRbacModule,
  action: AdminRbacAction = 'view',
): boolean {
  const list = permissionsMap?.[module];
  if (!Array.isArray(list)) return false;
  if (list.includes(action)) return true;
  if (list.includes('manage') && action !== 'delete') return true;
  return false;
}
