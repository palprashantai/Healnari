import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { StaffService, STAFF_ROLE_PERMISSIONS } from './staff.service';
import {
  defaultPermissionsForRole,
  hasModulePermission,
  sanitizePermissionsMap,
} from '@/modules/staff/staff-rbac';
import type { AuthUser } from '@/core/decorators/current-user.decorator';

describe('StaffService RBAC, HRMS & Isolation Boundaries', () => {
  const service = new StaffService({} as any, {} as any);

  const user = (role: string): AuthUser => ({
    id: 'user-1',
    email: 'staff@example.test',
    profile: {
      id: 'user-1',
      role: role as any,
      full_name: 'Test User',
      phone: null,
      avatar_url: null,
      specialty: null,
      registration_no: null,
      kyc_verified: true,
      kyc_submitted_at: null,
      created_at: new Date(),
      consultation_fee: 0,
      updated_at: new Date(),
      email_notifications: true,
      sms_notifications: false,
    },
  });

  it('does not expose doctor roster APIs to staff users', async () => {
    await expect(service.list(user('staff'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('does not allow patients to access staff memberships', async () => {
    await expect(service.memberships(user('patient'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('allows only active verified doctors to issue invitations', async () => {
    const unverified = user('doctor');
    unverified.profile.kyc_verified = false;
    await expect(
      service.invite(unverified, {
        name: 'Staff Member',
        email: 'staff@example.test',
        designation: 'Receptionist',
        roleKey: 'receptionist',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('keeps clinical prescribing and approval out of predefined staff permissions', () => {
    for (const permissions of Object.values(STAFF_ROLE_PERMISSIONS)) {
      expect(permissions).not.toContain('prescriptions.issue');
      expect(permissions).not.toContain('prescriptions.approve');
    }
    expect(STAFF_ROLE_PERMISSIONS.billing).not.toContain(
      'patients.clinical_records.view',
    );
  });

  it('strips dangerous privilege escalation & prescribing permissions from custom roles', () => {
    const sanitized = sanitizePermissionsMap({
      prescriptions: ['view', 'create', 'approve', 'manage'],
      consultations: ['view', 'create', 'delete', 'approve'],
      settings: ['view', 'edit', 'manage'],
      staff_management: ['view', 'create', 'delete', 'manage'],
      appointments: ['view', 'create', 'edit'],
    });

    expect(sanitized.prescriptions).toEqual(['view']);
    expect(sanitized.consultations).toEqual(['view', 'create']);
    expect(sanitized.settings).toEqual(['view']);
    expect(sanitized.staff_management).toEqual(['view']);
    expect(sanitized.appointments).toEqual(['view', 'create', 'edit']);
  });

  it('enforces role-based module permissions cleanly', () => {
    const receptionist = defaultPermissionsForRole('receptionist');
    const billing = defaultPermissionsForRole('billing');
    const custom = defaultPermissionsForRole('custom');

    expect(
      hasModulePermission(receptionist, [], 'appointments', 'manage'),
    ).toBe(true);
    expect(hasModulePermission(receptionist, [], 'prescriptions', 'view')).toBe(
      false,
    );
    expect(hasModulePermission(billing, [], 'billing', 'download')).toBe(true);
    expect(hasModulePermission(billing, [], 'consultations', 'view')).toBe(
      false,
    );
    expect(Object.keys(custom)).toHaveLength(0);
  });

  it('restricts HRMS attendance, tasks, and custom role endpoints to doctors', async () => {
    await expect(
      service.listAttendance(user('staff'), { date: '2026-12-22' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.createCustomRole(user('staff'), {
        name: 'Rogue Admin',
        permissionsMap: {},
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.listTasks(user('patient'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('restricts staff self-service HRMS endpoints to staff accounts', async () => {
    await expect(service.staffSelfHrms(user('doctor'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      service.staffSelfClock(
        user('patient'),
        '11111111-1111-4111-8111-111111111111',
        'clock_in',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects reversed leave date ranges before touching DB', async () => {
    await expect(
      service.staffApplyLeave(user('staff'), {
        doctorId: '11111111-1111-4111-8111-111111111111',
        leaveType: 'Casual Leave',
        fromDate: '2026-12-28',
        toDate: '2026-12-25',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('prevents one doctor from mutating another doctor staff record (cross-doctor isolation)', async () => {
    const chain: any = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn().mockResolvedValue({
        data: { id: 'staff-1', doctor_id: 'doctor-owner', email: 's@test.com' },
        error: null,
      }),
    };
    const svc = new StaffService(
      { admin: { from: jest.fn(() => chain) } } as any,
      {} as any,
    );
    const otherDoctor = { ...user('doctor'), id: 'doctor-intruder' };

    await expect(
      svc.update(otherDoctor, 'staff-1', { department: 'Admin' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('revokes auth sessions globally when revoking the last active membership', async () => {
    const signOut = jest.fn().mockResolvedValue({ error: null });
    const notificationsCreate = jest.fn().mockResolvedValue({});
    const membershipRow = {
      id: 'mem-1',
      staff_user_id: 'staff-user-1',
      staff_email: 'staff@test.com',
      designation: 'Nurse',
      role_key: 'nurse',
      status: 'revoked',
    };

    const from = jest.fn((table: string) => {
      if (table === 'doctor_staff_memberships') {
        const b: any = {
          update: jest.fn(() => b),
          select: jest.fn((_cols?: string, opts?: any) => {
            if (opts?.head) {
              return {
                eq: jest.fn().mockReturnThis(),
                then: undefined,
                // second eq resolves count
                ...{
                  eq: jest.fn(() => ({
                    eq: jest.fn().mockResolvedValue({ count: 0, error: null }),
                  })),
                },
              };
            }
            return b;
          }),
          eq: jest.fn().mockReturnThis(),
          maybeSingle: jest
            .fn()
            .mockResolvedValue({ data: membershipRow, error: null }),
        };
        return b;
      }
      if (table === 'staff_members') {
        return {
          update: jest.fn(() => ({
            eq: jest.fn(() => ({
              eq: jest.fn().mockResolvedValue({ error: null }),
              ilike: jest.fn().mockResolvedValue({ error: null }),
            })),
          })),
        };
      }
      return {
        insert: jest.fn().mockResolvedValue({ error: null }),
      };
    });

    const svc = new StaffService(
      { admin: { from, auth: { admin: { signOut } } } } as any,
      { sendMail: jest.fn().mockResolvedValue({}) } as any,
      { create: notificationsCreate } as any,
    );

    const doc = { ...user('doctor'), id: 'doctor-1' };
    await svc.updateMembership(doc, 'mem-1', {
      status: 'revoked',
      revokedReason: 'Left clinic',
    });

    expect(signOut).toHaveBeenCalledWith('staff-user-1', 'global');
    expect(notificationsCreate).toHaveBeenCalledWith(
      'staff-user-1',
      expect.objectContaining({ type: 'staff_access_revoked' }),
    );
  });

  it('recomputes worked hours and notifies staff on attendance correction approval', async () => {
    const notificationsCreate = jest.fn().mockResolvedValue({});
    const attRow = {
      id: 'att-1',
      doctor_id: 'doctor-1',
      staff_id: 'staff-1',
      attendance_date: '2026-12-22',
      status: 'Absent',
      requested_status: 'Present',
      requested_check_in: '09:00',
      requested_check_out: '17:30',
      staff: {
        id: 'staff-1',
        name: 'Asha Nurse',
        staff_user_id: 'staff-u1',
        break_minutes: 30,
      },
    };
    const updateSpy = jest.fn();

    const from = jest.fn((table: string) => {
      if (table === 'staff_attendance') {
        return {
          select: jest.fn(() => ({
            eq: jest.fn(() => ({
              eq: jest.fn(() => ({
                maybeSingle: jest
                  .fn()
                  .mockResolvedValue({ data: attRow, error: null }),
              })),
            })),
          })),
          update: jest.fn((patch: any) => {
            updateSpy(patch);
            return {
              eq: jest.fn(() => ({
                eq: jest.fn(() => ({
                  select: jest.fn(() => ({
                    single: jest.fn().mockResolvedValue({
                      data: { ...attRow, ...patch },
                      error: null,
                    }),
                  })),
                })),
              })),
            };
          }),
        };
      }
      return { insert: jest.fn().mockResolvedValue({ error: null }) };
    });

    const svc = new StaffService(
      { admin: { from } } as any,
      {} as any,
      { create: notificationsCreate } as any,
    );

    const doc = { ...user('doctor'), id: 'doctor-1' };
    const updated = await svc.reviewAttendanceCorrection(
      doc,
      'att-1',
      'Approved',
    );

    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        correction_status: 'Approved',
        status: 'Present',
        hours_worked: 8,
      }),
    );
    expect(updated.hours_worked).toBe(8);
    expect(notificationsCreate).toHaveBeenCalledWith(
      'staff-u1',
      expect.objectContaining({ type: 'staff_attendance_correction_reviewed' }),
    );
  });

  it('prevents clinic managers from approving their own leave and blocks unauthorized roles', async () => {
    const managerMembership = {
      id: 'mem-mgr',
      doctor_id: 'doctor-1',
      staff_user_id: 'mgr-user',
      role_key: 'clinic_manager',
      status: 'active',
      permissions_map: defaultPermissionsForRole('clinic_manager'),
      permissions: [],
    };
    const receptionistMembership = {
      ...managerMembership,
      id: 'mem-rec',
      staff_user_id: 'rec-user',
      role_key: 'receptionist',
      permissions_map: defaultPermissionsForRole('receptionist'),
    };

    const makeMockSvc = (membership: any, leaveStaffId: string) => {
      const makeChain = (result: any) => {
        const node: any = {
          select: jest.fn(() => node),
          eq: jest.fn(() => node),
          ilike: jest.fn(() => node),
          maybeSingle: jest.fn().mockResolvedValue(result),
        };
        return node;
      };
      const from = jest.fn((table: string) => {
        if (table === 'doctor_staff_memberships') {
          return makeChain({ data: membership, error: null });
        }
        if (table === 'staff_members') {
          return makeChain({
            data: { id: 'mgr-staff-id', doctor_id: 'doctor-1' },
            error: null,
          });
        }
        if (table === 'leave_requests') {
          return makeChain({
            data: { id: 'leave-1', staff_id: leaveStaffId },
            error: null,
          });
        }
        return { insert: jest.fn().mockResolvedValue({ error: null }) };
      });
      return new StaffService({ admin: { from } } as any, {} as any);
    };

    const recUser = { ...user('staff'), id: 'rec-user' };
    await expect(
      makeMockSvc(receptionistMembership, 'other-staff').staffReviewLeave(
        recUser,
        'doctor-1',
        'leave-1',
        'Approved',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const mgrUser = { ...user('staff'), id: 'mgr-user' };
    await expect(
      makeMockSvc(managerMembership, 'mgr-staff-id').staffReviewLeave(
        mgrUser,
        'doctor-1',
        'leave-1',
        'Approved',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('restricts staff detail and payslip generation endpoints to verified owning doctors', async () => {
    await expect(
      service.detail(user('staff'), '11111111-1111-4111-8111-111111111111'),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const unverifiedDoc = user('doctor');
    unverifiedDoc.profile.kyc_verified = false;
    await expect(
      service.generatePayrollSlip(
        unverifiedDoc,
        '11111111-1111-4111-8111-111111111111',
        { payPeriod: '2026-12' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
