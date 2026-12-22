import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient.js';
import { hasAdminPermission, ADMIN_ROLE_TEMPLATES } from '../lib/adminRbac.js';

const AdminAccessContext = createContext(null);

export function AdminAccessProvider({ children }) {
  const [access, setAccess] = useState({
    roleKey: 'super_admin',
    roleName: 'Super Admin',
    isSuperAdmin: true,
    permissionsMap: ADMIN_ROLE_TEMPLATES.super_admin.permissionsMap,
  });
  const [loading, setLoading] = useState(true);

  const refreshAccess = useCallback(async () => {
    try {
      const data = await apiFetch('/admin/me/access');
      if (data) setAccess(data);
    } catch {
      // Preserve super_admin defaults only until access responds; endpoints remain backend-guarded
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAccess();
  }, [refreshAccess]);

  const can = useCallback(
    (moduleKey, actionKey = 'view') => hasAdminPermission(access, moduleKey, actionKey),
    [access],
  );

  return (
    <AdminAccessContext.Provider value={{ access, loading, can, refreshAccess }}>
      {children}
    </AdminAccessContext.Provider>
  );
}

export function useAdminAccess() {
  const ctx = useContext(AdminAccessContext);
  if (!ctx) {
    return {
      access: {
        roleKey: 'super_admin',
        roleName: 'Super Admin',
        isSuperAdmin: true,
        permissionsMap: ADMIN_ROLE_TEMPLATES.super_admin.permissionsMap,
      },
      loading: false,
      can: () => true,
      refreshAccess: async () => {},
    };
  }
  return ctx;
}
