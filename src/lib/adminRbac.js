export const ADMIN_ROLE_TEMPLATES = {
  super_admin: {
    key: 'super_admin',
    name: 'Super Admin',
    description: 'Full platform control across clinical operations, finance, security, RBAC, and settings.',
    permissionsMap: {
      dashboard: ['view', 'manage'],
      analytics: ['view', 'export'],
      doctors: ['view', 'create', 'edit', 'delete', 'approve', 'export', 'manage'],
      verification: ['view', 'approve', 'edit', 'manage'],
      patients: ['view', 'edit', 'manage'],
      appointments: ['view', 'edit', 'manage'],
      finance: ['view', 'create', 'edit', 'approve', 'export', 'manage'],
      reports: ['view', 'create', 'export'],
      specialties: ['view', 'create', 'edit', 'delete', 'manage'],
      staff_oversight: ['view', 'edit', 'manage'],
      support: ['view', 'create', 'edit', 'approve', 'manage'],
      cms: ['view', 'create', 'edit', 'delete', 'approve', 'manage'],
      notifications: ['view', 'create', 'edit', 'manage'],
      settings: ['view', 'edit', 'manage'],
      admin_roles: ['view', 'create', 'edit', 'delete', 'manage'],
      audit_logs: ['view', 'export'],
      crons: ['view', 'edit', 'manage'],
    },
  },
  operations_admin: {
    key: 'operations_admin',
    name: 'Operations Admin',
    description: 'Doctor & patient account operations, appointment monitoring, specialties, and clinic staff oversight.',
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
    description: 'Credential review, verification decisions, and compliance history.',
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
    description: 'Transactions, 10% commission policies, refunds, doctor payouts, and financial exports.',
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
    description: 'Support tickets, dispute resolution, and user account communication.',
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
    description: 'CMS articles, clinical guides, FAQs, landing content, and specialty metadata.',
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
    description: 'System health, automations, email delivery logs, settings flags, and security audits.',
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

export function hasAdminPermission(adminAccess, moduleKey, actionKey = 'view') {
  if (!adminAccess) return false;
  const map = adminAccess.permissionsMap || {};
  const list = map?.[moduleKey];
  if (!Array.isArray(list)) return false;
  if (list.includes(actionKey)) return true;
  if (list.includes('manage') && actionKey !== 'delete') return true;
  return false;
}
