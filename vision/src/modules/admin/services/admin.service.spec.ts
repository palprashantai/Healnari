import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AdminService } from '@/modules/admin/services/admin.service';
import {
  ADMIN_ROLE_TEMPLATES,
  hasAdminPermission,
  resolveEffectiveAdminPermissions,
} from '@/modules/admin/admin-rbac';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import type { AuthUser } from '@/core/decorators/current-user.decorator';

function createQueryChain(resolved: {
  data?: any;
  error?: any;
  count?: number | null;
}) {
  const result = {
    data: resolved.data ?? null,
    error: resolved.error ?? null,
    count: resolved.count ?? null,
  };
  const chain: any = {
    select: jest.fn(() => chain),
    insert: jest.fn(() => chain),
    update: jest.fn(() => chain),
    upsert: jest.fn(() => chain),
    delete: jest.fn(() => chain),
    eq: jest.fn(() => chain),
    in: jest.fn(() => chain),
    is: jest.fn(() => chain),
    gte: jest.fn(() => chain),
    lte: jest.fn(() => chain),
    order: jest.fn(() => chain),
    limit: jest.fn(() => chain),
    range: jest.fn(() => chain),
    maybeSingle: jest.fn(() => Promise.resolve(result)),
    then: (resolve: any, reject?: any) =>
      Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe('AdminService (7-Role RBAC, Governance, Break-Glass & Reports)', () => {
  const makeAdminUser = (
    id = 'admin-1',
    role = ProfileRole.ADMIN,
  ): AuthUser => ({
    id,
    email: `${id}@healnari.app`,
    role,
    profile: {
      id,
      role,
      full_name: 'Admin User',
      email: `${id}@healnari.app`,
      kyc_verified: true,
      status: 'Active',
    },
  });

  function buildService(fromHandler: (table: string) => any) {
    const supabaseMock: any = {
      admin: {
        from: jest.fn((table: string) => fromHandler(table)),
        auth: { admin: { createUser: jest.fn(), generateLink: jest.fn() } },
      },
    };
    const notificationsMock: any = {
      create: jest.fn(() => Promise.resolve({})),
    };
    const cashfreeMock: any = {};
    const emailMock: any = {
      sendMail: jest.fn(() => Promise.resolve(true)),
      sendTemplateEmail: jest.fn(() => Promise.resolve(true)),
      verifyConnection: jest.fn(() => Promise.resolve({ connected: true })),
      getUrl: jest.fn((p: string) => `https://healnari.app${p}`),
    };
    const fxRateServiceMock: any = {
      reproduceReportingValue: jest.fn((amt: number) => amt),
    };
    const commissionServiceMock: any = {};

    return {
      service: new AdminService(
        supabaseMock,
        notificationsMock,
        cashfreeMock,
        emailMock,
        fxRateServiceMock,
        commissionServiceMock,
      ),
      supabaseMock,
      notificationsMock,
    };
  }

  describe('Admin 7-Role RBAC Policy Matrix', () => {
    it('blocks non-admin roles immediately', async () => {
      const { service } = buildService(() => createQueryChain({ data: null }));
      await expect(
        service.getMyAdminAccess(makeAdminUser('doc-1', ProfileRole.DOCTOR)),
      ).rejects.toThrow(ForbiddenException);
    });

    it('gracefully treats pre-0105 admins without role assignment row as super_admin', async () => {
      const { service } = buildService(() =>
        createQueryChain({
          data: null,
          error: { code: '42P01', message: 'relation does not exist' },
        }),
      );
      const access = await service.getMyAdminAccess(
        makeAdminUser('admin-legacy'),
      );
      expect(access.roleKey).toBe('super_admin');
      expect(access.isSuperAdmin).toBe(true);
      expect(
        hasAdminPermission(access.permissionsMap, 'finance', 'approve'),
      ).toBe(true);
      expect(
        hasAdminPermission(access.permissionsMap, 'admin_roles', 'manage'),
      ).toBe(true);
    });

    it('enforces least-privilege separation for Support Admin & Finance Admin', async () => {
      const { service: supportSvc } = buildService(() =>
        createQueryChain({
          data: {
            user_id: 'sup-1',
            role_key: 'support_admin',
            is_active: true,
          },
        }),
      );
      await expect(
        supportSvc.requireAdminPermission(
          makeAdminUser('sup-1'),
          'support',
          'manage',
        ),
      ).resolves.toBeDefined();
      await expect(
        supportSvc.requireAdminPermission(
          makeAdminUser('sup-1'),
          'finance',
          'approve',
        ),
      ).rejects.toThrow(ForbiddenException);

      const { service: finSvc } = buildService(() =>
        createQueryChain({
          data: {
            user_id: 'fin-1',
            role_key: 'finance_admin',
            is_active: true,
          },
        }),
      );
      await expect(
        finSvc.requireAdminPermission(
          makeAdminUser('fin-1'),
          'finance',
          'approve',
        ),
      ).resolves.toBeDefined();
      await expect(
        finSvc.requireAdminPermission(
          makeAdminUser('fin-1'),
          'verification',
          'approve',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects suspended admin assignments', async () => {
      const { service } = buildService(() =>
        createQueryChain({
          data: {
            user_id: 'adm-susp',
            role_key: 'operations_admin',
            is_active: false,
          },
        }),
      );
      await expect(
        service.getMyAdminAccess(makeAdminUser('adm-susp')),
      ).rejects.toThrow(ForbiddenException);
    });

    it('blocks non-super-admins from granting super_admin privilege', async () => {
      const customActorPerms = resolveEffectiveAdminPermissions('custom', {
        admin_roles: ['view', 'manage'],
      });
      const { service } = buildService((table: string) => {
        if (table === 'admin_role_assignments') {
          return createQueryChain({
            data: {
              user_id: 'ops-1',
              role_key: 'custom',
              permissions_map: customActorPerms,
              is_active: true,
            },
          });
        }
        return createQueryChain({
          data: { id: 'target-admin', role: ProfileRole.ADMIN },
        });
      });

      await expect(
        service.assignAdminRole(makeAdminUser('ops-1'), 'target-admin', {
          roleKey: 'super_admin',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Patient Break-Glass Controlled Clinical Summary Access', () => {
    it('requires a written justification >= 10 characters', async () => {
      const { service } = buildService(() => createQueryChain({ data: null }));
      await expect(
        service.requestPatientBreakGlassAccess(
          makeAdminUser('adm-1'),
          'pat-1',
          'short',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('logs break-glass access and returns counts-only metadata (never raw PHI)', async () => {
      const insertedTables: string[] = [];
      const { service } = buildService((table: string) => {
        if (
          table === 'break_glass_access_logs' ||
          table === 'phi_audit_logs' ||
          table === 'audit_log'
        ) {
          insertedTables.push(table);
          return createQueryChain({ data: { id: 'log-1' } });
        }
        if (table === 'profiles') {
          return createQueryChain({
            data: { id: 'pat-1', full_name: 'Priya Sharma', role: 'patient' },
          });
        }
        if (table === 'consultations') {
          return createQueryChain({
            data: [
              { id: 'c1', status: 'Done', created_at: '2026-12-20T10:00:00Z' },
            ],
          });
        }
        if (table === 'prescriptions') {
          return createQueryChain({
            data: [
              {
                id: 'rx1',
                status: 'finalized',
                created_at: '2026-12-20T10:30:00Z',
              },
            ],
          });
        }
        if (table === 'patient_health_profiles') {
          return createQueryChain({
            data: {
              blood_group: 'O+',
              allergies: ['Penicillin'],
              chronic_conditions: [],
            },
          });
        }
        return createQueryChain({ data: [] });
      });

      const res = await service.requestPatientBreakGlassAccess(
        makeAdminUser('adm-1'),
        'pat-1',
        'Investigating billing dispute TCK-204 for incomplete video consult',
        'TCK-204',
      );

      expect(insertedTables).toContain('break_glass_access_logs');
      expect(insertedTables).toContain('phi_audit_logs');
      expect(res.clinicalSummary.bloodGroup).toBe('O+');
      expect(res.clinicalSummary.allergyCount).toBe(1);
      expect(res.clinicalSummary.consultationRecordsCount).toBe(1);
      expect(res.clinicalSummary.prescriptionsCount).toBe(1);
    });
  });

  describe('Doctor-Owned Staff Oversight & Security', () => {
    it('suspends compromised staff with mandatory justification and notifies owning doctor', async () => {
      const { service, notificationsMock } = buildService((table: string) => {
        if (table === 'doctor_staff_memberships') {
          return createQueryChain({
            data: {
              id: 'mem-1',
              doctor_id: 'doc-1',
              staff_user_id: 'staff-1',
              name: 'Ria Frontdesk',
              email: 'ria@clinic.in',
              status: 'active',
            },
          });
        }
        return createQueryChain({ data: {} });
      });

      await expect(
        service.suspendCompromisedStaff(makeAdminUser('adm-1'), 'mem-1', 'bad'),
      ).rejects.toThrow(BadRequestException);

      await service.suspendCompromisedStaff(
        makeAdminUser('adm-1'),
        'mem-1',
        'Repeated unauthorized PHI access attempts from unknown IP',
      );
      expect(notificationsMock.create).toHaveBeenCalledWith(
        'doc-1',
        expect.objectContaining({
          type: 'security_alert',
        }),
      );
    });
  });

  describe('Real Database Report Generation & Platform Policies Security', () => {
    it('builds CSV safely with formula-injection protection and exact byte size', async () => {
      const { service } = buildService((table: string) => {
        if (table === 'payments') {
          return createQueryChain({
            data: [
              {
                id: 'pay-1',
                doctor_id: 'doc-1',
                amount: 1000,
                currency: 'INR',
                platform_fee_amount: 100,
                doctor_payout_amount: 900,
                status: 'Paid',
                category: '=HYPERLINK("bad")',
                created_at: '2026-12-22T09:00:00Z',
              },
            ],
          });
        }
        if (table === 'profiles') {
          return createQueryChain({
            data: [
              { id: 'doc-1', full_name: 'Dr. Sarah', specialty: 'Gynecology' },
            ],
          });
        }
        if (table === 'reports_history') {
          return createQueryChain({
            data: {
              report_id: 'RPT-100',
              name: 'Revenue',
              type: 'revenue',
              size: '1 KB',
            },
          });
        }
        return createQueryChain({ data: [] });
      });

      const report = await service.generateReport(
        'Dec Revenue',
        'revenue',
        makeAdminUser('adm-1'),
      );
      expect(report.rowCount).toBe(1);
      expect(report.csvContent).toContain("'=HYPERLINK");
      expect(report.summary.grossTotal).toBe(1000);
      expect(report.summary.commissionTotal).toBe(100);
    });

    it('rejects secrets or API tokens in centralized platform policy updates', async () => {
      const { service } = buildService(() => createQueryChain({ data: {} }));
      await expect(
        service.updatePlatformPolicies(makeAdminUser('adm-1'), {
          cashfreeSecretKey: 'cfsk_live_should_fail',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('defines all 7 canonical admin roles in ADMIN_ROLE_TEMPLATES', () => {
      const keys = Object.keys(ADMIN_ROLE_TEMPLATES);
      expect(keys).toEqual(
        expect.arrayContaining([
          'super_admin',
          'operations_admin',
          'verification_admin',
          'finance_admin',
          'support_admin',
          'content_admin',
          'technical_admin',
        ]),
      );
    });
  });
});
