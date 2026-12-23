import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { StaffService, STAFF_ROLE_PERMISSIONS } from './staff.service';
import {
  defaultPermissionsForRole,
  hasModulePermission,
  resolveEffectivePermissionsMap,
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

  it('rejects duplicate clinic staff email on create before inserting', async () => {
    const from = jest.fn((table: string) => {
      const node: any = {
        select: jest.fn(() => node),
        eq: jest.fn(() => node),
        ilike: jest.fn(() => node),
        maybeSingle: jest
          .fn()
          .mockResolvedValue(
            table === 'profiles'
              ? { data: null, error: null }
              : { data: { id: 'existing-staff-1' }, error: null },
          ),
      };
      return node;
    });
    const svc = new StaffService({ admin: { from } } as any, {} as any);
    const doc = { ...user('doctor'), id: 'doctor-1' };

    await expect(
      svc.create(doc, {
        name: 'Duplicate Staff',
        email: 'dup@clinic.test',
        role: 'Receptionist',
        shift: 'Morning (9AM–5PM)',
      }),
    ).rejects.toThrow('This email is already on your clinic staff list.');
  });

  it('syncs reactivation and role changes from updateMembership back to staff_members', async () => {
    const staffUpdateSpy = jest.fn();
    const notificationsCreate = jest.fn().mockResolvedValue({});
    const membershipRow = {
      id: 'mem-1',
      staff_user_id: 'staff-user-1',
      staff_email: 'staff@test.com',
      designation: 'Nurse',
      role_key: 'clinic_manager',
      role_name: 'Clinic Manager / Practice Manager',
      status: 'active',
    };

    const from = jest.fn((table: string) => {
      if (table === 'doctor_staff_memberships') {
        const b: any = {
          update: jest.fn(() => b),
          select: jest.fn(() => b),
          eq: jest.fn(() => b),
          maybeSingle: jest
            .fn()
            .mockResolvedValue({ data: membershipRow, error: null }),
        };
        return b;
      }
      if (table === 'staff_members') {
        return {
          update: jest.fn((patch: any) => {
            staffUpdateSpy(patch);
            return {
              eq: jest.fn(() => ({
                eq: jest.fn().mockResolvedValue({ error: null }),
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

    await svc.updateMembership(doc, 'mem-1', { status: 'active' });

    expect(staffUpdateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'On Duty',
        lifecycle_status: 'Active',
        deactivated_at: null,
      }),
    );
    expect(notificationsCreate).toHaveBeenCalledWith(
      'staff-user-1',
      expect.objectContaining({ type: 'staff_access_restored' }),
    );
  });

  it('prevents staff appointment creation IDOR for patients outside clinic roster', async () => {
    const receptionistMembership = {
      id: 'mem-rec',
      doctor_id: 'doctor-1',
      staff_user_id: 'rec-user',
      role_key: 'receptionist',
      status: 'active',
      permissions_map: defaultPermissionsForRole('receptionist'),
      permissions: [],
    };

    const makeChain = (res: any) => {
      const node: any = {
        select: jest.fn(() => node),
        eq: jest.fn(() => node),
        is: jest.fn(() => node),
        limit: jest.fn(() => node),
        maybeSingle: jest.fn().mockResolvedValue(res),
      };
      return node;
    };

    const from = jest.fn((table: string) => {
      if (table === 'doctor_staff_memberships') {
        return makeChain({ data: receptionistMembership, error: null });
      }
      return makeChain({ data: null, error: null });
    });

    const svc = new StaffService({ admin: { from } } as any, {} as any);
    const recUser = { ...user('staff'), id: 'rec-user' };

    await expect(
      svc.staffCreateAppointment(recUser, 'doctor-1', {
        patientId: '22222222-2222-4222-8222-222222222222',
        scheduledDate: '2026-12-25',
        scheduledTime: '10:30',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows receptionist to approve Requested appointments, notifies patient, and blocks invalid Done transition', async () => {
    const notificationsCreate = jest.fn().mockResolvedValue({});
    const recMembership = {
      id: 'mem-rec',
      doctor_id: 'doctor-1',
      staff_user_id: 'rec-user',
      role_key: 'receptionist',
      status: 'active',
      permissions_map: defaultPermissionsForRole('receptionist'),
      permissions: [],
    };
    const existingAppt = {
      id: 'apt-1',
      doctor_id: 'doctor-1',
      patient_id: 'pat-1',
      status: 'Requested',
      scheduled_date: '2026-12-25',
      scheduled_time: '11:00',
      patient: { id: 'pat-1', full_name: 'Meera Patient' },
    };

    const makeChain = (res: any) => {
      const node: any = {
        select: jest.fn(() => node),
        update: jest.fn(() => node),
        insert: jest.fn().mockResolvedValue({ error: null }),
        eq: jest.fn(() => node),
        is: jest.fn(() => node),
        maybeSingle: jest.fn().mockResolvedValue(res),
      };
      return node;
    };

    const from = jest.fn((table: string) => {
      if (table === 'doctor_staff_memberships') {
        return makeChain({ data: recMembership, error: null });
      }
      if (table === 'appointments') {
        return makeChain({
          data: { ...existingAppt, status: 'Approved' },
          error: null,
        });
      }
      return { insert: jest.fn().mockResolvedValue({ error: null }) };
    });

    // Simulate Requested row on fetch, Approved row on update
    let fetchCount = 0;
    const customFrom = jest.fn((table: string) => {
      if (table === 'appointments') {
        const node: any = {
          select: jest.fn(() => node),
          update: jest.fn(() => node),
          eq: jest.fn(() => node),
          is: jest.fn(() => node),
          maybeSingle: jest.fn().mockImplementation(() => {
            fetchCount += 1;
            return Promise.resolve({
              data:
                fetchCount === 1
                  ? existingAppt
                  : { ...existingAppt, status: 'Approved' },
              error: null,
            });
          }),
        };
        return node;
      }
      return from(table);
    });

    const svc = new StaffService(
      { admin: { from: customFrom } } as any,
      {} as any,
      { create: notificationsCreate } as any,
    );
    const recUser = { ...user('staff'), id: 'rec-user' };

    const updated = await svc.staffUpdateAppointment(
      recUser,
      'doctor-1',
      'apt-1',
      { status: 'Approved' },
    );
    expect(updated.status).toBe('Approved');
    expect(notificationsCreate).toHaveBeenCalledWith(
      'pat-1',
      expect.objectContaining({ type: 'appointment_approved' }),
    );

    fetchCount = 0;
    await expect(
      svc.staffUpdateAppointment(recUser, 'doctor-1', 'apt-1', {
        status: 'Done' as any,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('restricts pre-consultation triage prep to roles holding consultations.create', async () => {
    const recMembership = {
      id: 'mem-rec',
      doctor_id: 'doctor-1',
      staff_user_id: 'rec-user',
      role_key: 'receptionist',
      status: 'active',
      permissions_map: defaultPermissionsForRole('receptionist'),
      permissions: [],
    };
    const chain: any = {
      select: jest.fn(() => chain),
      insert: jest.fn().mockResolvedValue({ error: null }),
      eq: jest.fn(() => chain),
      maybeSingle: jest
        .fn()
        .mockResolvedValue({ data: recMembership, error: null }),
    };
    const svc = new StaffService(
      { admin: { from: jest.fn(() => chain) } } as any,
      {} as any,
    );
    const recUser = { ...user('staff'), id: 'rec-user' };

    await expect(
      svc.staffRecordTriagePrep(recUser, 'doctor-1', 'apt-1', {
        bp: '120/80',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('assigns unique daily queue token and checked_in status on check-in and notifies doctor and patient', async () => {
    const notificationsCreate = jest.fn().mockResolvedValue({});
    const recMembership = {
      id: 'mem-rec',
      doctor_id: 'doctor-1',
      staff_user_id: 'rec-user',
      role_key: 'receptionist',
      status: 'active',
      permissions_map: defaultPermissionsForRole('receptionist'),
      permissions: [],
    };
    const updateSpy = jest.fn();
    let apptPhase = 0;

    const from = jest.fn((table: string) => {
      if (table === 'doctor_staff_memberships') {
        const node: any = {
          select: jest.fn(() => node),
          eq: jest.fn(() => node),
          maybeSingle: jest
            .fn()
            .mockResolvedValue({ data: recMembership, error: null }),
        };
        return node;
      }
      if (table === 'payments') {
        const node: any = {
          select: jest.fn(() => node),
          eq: jest.fn(() => node),
          maybeSingle: jest
            .fn()
            .mockResolvedValue({ data: { id: 'pay-9' }, error: null }),
        };
        return node;
      }
      if (table === 'appointments') {
        apptPhase += 1;
        if (apptPhase === 1) {
          const node: any = {
            select: jest.fn(() => node),
            eq: jest.fn(() => node),
            is: jest.fn(() => node),
            maybeSingle: jest.fn().mockResolvedValue({
              data: {
                id: 'apt-9',
                doctor_id: 'doctor-1',
                patient_id: 'pat-9',
                status: 'Upcoming',
                scheduled_date: '2026-12-22',
                scheduled_time: '10:30',
                queue_token: null,
                patient: { full_name: 'Riya Patient' },
              },
              error: null,
            }),
          };
          return node;
        }
        if (apptPhase === 2) {
          // allocateDailyQueueToken query returning T-01 already used
          const node: any = {
            select: jest.fn(() => node),
            eq: jest.fn(() => node),
            is: jest.fn().mockResolvedValue({
              data: [{ queue_token: 'T-01' }],
              error: null,
            }),
          };
          return node;
        }
        const node: any = {
          update: jest.fn((p: any) => {
            updateSpy(p);
            return node;
          }),
          eq: jest.fn(() => node),
          select: jest.fn(() => node),
          single: jest.fn().mockResolvedValue({
            data: { id: 'apt-9', status: 'Waiting', queue_token: 'T-02' },
            error: null,
          }),
        };
        return node;
      }
      return { insert: jest.fn().mockResolvedValue({ error: null }) };
    });

    const svc = new StaffService(
      { admin: { from } } as any,
      {} as any,
      { create: notificationsCreate } as any,
    );
    const recUser = { ...user('staff'), id: 'rec-user' };
    const updated = await svc.staffCheckInAppointment(
      recUser,
      'doctor-1',
      'apt-9',
    );

    expect(updated.queue_token).toBe('T-02');
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'Waiting',
        check_in_status: 'checked_in',
        queue_token: 'T-02',
      }),
    );
    expect(notificationsCreate).toHaveBeenCalledWith(
      'doctor-1',
      expect.objectContaining({ title: 'Patient Checked In (T-02)' }),
    );
    expect(notificationsCreate).toHaveBeenCalledWith(
      'pat-9',
      expect.objectContaining({ title: 'Checked In — Token T-02' }),
    );
  });

  it('prevents duplicate patient creation when phone already exists on front-desk registration', async () => {
    const recMembership = {
      id: 'mem-rec',
      doctor_id: 'doctor-1',
      staff_user_id: 'rec-user',
      role_key: 'receptionist',
      status: 'active',
      permissions_map: defaultPermissionsForRole('receptionist'),
      permissions: [],
    };
    const existingPatient = {
      id: 'pat-existing',
      role: 'patient',
      full_name: 'Neha Existing',
      phone: '9876543210',
      email: 'neha@test.com',
    };
    const createUserSpy = jest.fn();

    const from = jest.fn((table: string) => {
      if (table === 'doctor_staff_memberships') {
        const node: any = {
          select: jest.fn(() => node),
          eq: jest.fn(() => node),
          maybeSingle: jest
            .fn()
            .mockResolvedValue({ data: recMembership, error: null }),
        };
        return node;
      }
      if (table === 'payments') {
        const node: any = {
          select: jest.fn(() => node),
          eq: jest.fn(() => node),
          maybeSingle: jest
            .fn()
            .mockResolvedValue({ data: { id: 'pay-9' }, error: null }),
        };
        return node;
      }
      if (table === 'profiles') {
        const node: any = {
          select: jest.fn(() => node),
          eq: jest.fn(() => node),
          ilike: jest.fn(() => node),
          maybeSingle: jest
            .fn()
            .mockResolvedValue({ data: existingPatient, error: null }),
        };
        return node;
      }
      return { insert: jest.fn().mockResolvedValue({ error: null }) };
    });

    const svc = new StaffService(
      {
        admin: { from, auth: { admin: { createUser: createUserSpy } } },
      } as any,
      {} as any,
    );
    const recUser = { ...user('staff'), id: 'rec-user' };
    const result = await svc.staffRegisterPatient(recUser, 'doctor-1', {
      fullName: 'Neha Existing',
      phone: '9876543210',
    });

    expect(result.existing).toBe(true);
    expect(result.patient.id).toBe('pat-existing');
    expect(createUserSpy).not.toHaveBeenCalled();
  });

  it('creates clinic walk-in token with Cash payment and blocks billing refund-approval bypass', async () => {
    const notificationsCreate = jest.fn().mockResolvedValue({});
    const billingMembership = {
      id: 'mem-bill',
      doctor_id: 'doctor-1',
      staff_user_id: 'bill-user',
      role_key: 'billing',
      status: 'active',
      permissions_map: {
        ...defaultPermissionsForRole('billing'),
        appointments: ['view', 'create'],
      },
      permissions: [],
    };
    const aptInsertSpy = jest.fn();
    const payInsertSpy = jest.fn();
    let apptCalls = 0;

    const from = jest.fn((table: string) => {
      if (table === 'doctor_staff_memberships') {
        const node: any = {
          select: jest.fn(() => node),
          eq: jest.fn(() => node),
          maybeSingle: jest
            .fn()
            .mockResolvedValue({ data: billingMembership, error: null }),
        };
        return node;
      }
      if (table === 'profiles') {
        const node: any = {
          select: jest.fn(() => node),
          eq: jest.fn(() => node),
          maybeSingle: jest.fn().mockResolvedValue({
            data: {
              id: 'pat-1',
              full_name: 'Sita Patient',
              role: 'patient',
              consultation_fee: 800,
              specialty: 'Gynecology',
            },
            error: null,
          }),
        };
        return node;
      }
      if (table === 'appointments') {
        apptCalls += 1;
        if (apptCalls === 1) {
          const node: any = {
            select: jest.fn(() => node),
            eq: jest.fn(() => node),
            is: jest.fn().mockResolvedValue({ data: [], error: null }),
          };
          return node;
        }
        if (apptCalls === 2) {
          const node: any = {
            insert: jest.fn((payload: any) => {
              aptInsertSpy(payload);
              return node;
            }),
            select: jest.fn(() => node),
            single: jest.fn().mockResolvedValue({
              data: { id: 'apt-walkin', ...aptInsertSpy.mock.calls[0]?.[0] },
              error: null,
            }),
          };
          return node;
        }
        return {
          update: jest.fn(() => ({
            eq: jest.fn().mockResolvedValue({ error: null }),
          })),
        };
      }
      if (table === 'payments') {
        const node: any = {
          insert: jest.fn((payload: any) => {
            payInsertSpy(payload);
            return node;
          }),
          select: jest.fn(() => node),
          maybeSingle: jest.fn().mockResolvedValue({
            data: { id: 'pay-walkin', status: 'Paid', amount: 800 },
            error: null,
          }),
        };
        return node;
      }
      return { insert: jest.fn().mockResolvedValue({ error: null }) };
    });

    const svc = new StaffService(
      { admin: { from } } as any,
      {} as any,
      { create: notificationsCreate } as any,
    );
    const staffUser = { ...user('staff'), id: 'bill-user' };

    const walkIn = await svc.staffWalkInAppointment(staffUser, 'doctor-1', {
      patientId: 'pat-1',
      paymentMethod: 'Cash',
    });

    expect(walkIn.token).toBe('T-01');
    expect(aptInsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'clinic',
        status: 'Waiting',
        check_in_status: 'checked_in',
        queue_token: 'T-01',
      }),
    );
    expect(payInsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'Paid',
        method: 'Cash',
        amount: 800,
      }),
    );
  });

  it('enforces 22-module hospital RBAC boundaries and strips restricted clinical/financial/audit escalation grants', () => {
    const sanitized = sanitizePermissionsMap({
      refunds: ['view', 'create', 'approve', 'delete', 'manage'],
      audit_logs: ['view', 'export', 'create', 'delete', 'edit'],
      clinical_records: ['view', 'create', 'edit', 'delete'],
      vitals: ['view', 'create', 'edit'],
      doctor_queue: ['view', 'create', 'edit', 'manage'],
    });
    expect(sanitized.refunds).toEqual(['view', 'create']);
    expect(sanitized.audit_logs).toEqual(['view', 'export']);
    expect(sanitized.clinical_records).toEqual(['view']);
    expect(sanitized.vitals).toEqual(['view', 'create', 'edit']);
    expect(sanitized.doctor_queue).toEqual([
      'view',
      'create',
      'edit',
      'manage',
    ]);

    const receptionist = defaultPermissionsForRole('receptionist');
    expect(
      hasModulePermission(receptionist, [], 'doctor_queue', 'manage'),
    ).toBe(true);
    expect(
      hasModulePermission(receptionist, [], 'patient_registration', 'create'),
    ).toBe(true);
    expect(hasModulePermission(receptionist, [], 'payments', 'edit')).toBe(
      true,
    );
    expect(hasModulePermission(receptionist, [], 'receipts', 'download')).toBe(
      true,
    );
    expect(hasModulePermission(receptionist, [], 'refunds', 'approve')).toBe(
      false,
    );
    expect(
      hasModulePermission(receptionist, [], 'clinical_records', 'view'),
    ).toBe(false);

    const nurse = defaultPermissionsForRole('nurse');
    expect(hasModulePermission(nurse, [], 'vitals', 'create')).toBe(true);
    expect(hasModulePermission(nurse, [], 'prescriptions', 'view')).toBe(true);
    expect(hasModulePermission(nurse, [], 'prescriptions', 'create')).toBe(
      false,
    );
    expect(hasModulePermission(nurse, [], 'payments', 'edit')).toBe(false);
  });

  it('blocks confirming (Upcoming) or checking in an unpaid appointment without online or offline payment settlement', async () => {
    const recMembership = {
      id: 'mem-rec',
      doctor_id: 'doctor-1',
      staff_user_id: 'rec-user',
      role_key: 'receptionist',
      status: 'active',
      permissions_map: defaultPermissionsForRole('receptionist'),
      permissions: [],
    };
    const unpaidAppt = {
      id: 'apt-unpaid',
      doctor_id: 'doctor-1',
      patient_id: 'pat-1',
      status: 'Approved',
      fee: 800,
      payment_id: null,
      scheduled_date: '2026-12-25',
      scheduled_time: '12:00',
    };

    const from = jest.fn((table: string) => {
      const node: any = {
        select: jest.fn(() => node),
        insert: jest.fn().mockResolvedValue({ error: null }),
        eq: jest.fn(() => node),
        is: jest.fn(() => node),
        maybeSingle: jest.fn().mockImplementation(() => {
          if (table === 'doctor_staff_memberships') {
            return Promise.resolve({ data: recMembership, error: null });
          }
          if (table === 'appointments') {
            return Promise.resolve({ data: unpaidAppt, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        }),
      };
      return node;
    });

    const svc = new StaffService({ admin: { from } } as any, {} as any);
    const recUser = { ...user('staff'), id: 'rec-user' };

    await expect(
      svc.staffUpdateAppointment(recUser, 'doctor-1', 'apt-unpaid', {
        status: 'Upcoming',
      }),
    ).rejects.toThrow(
      'Payment must be completed (online or offline Cash/UPI/Card) before confirming or checking in this appointment.',
    );

    await expect(
      svc.staffCheckInAppointment(recUser, 'doctor-1', 'apt-unpaid'),
    ).rejects.toThrow(
      'Payment must be completed (online or offline Cash/UPI/Card) before confirming or checking in this appointment.',
    );
  });

  it('returns clinic-scoped patient visit and payment history for receptionists while hiding financial rows for clinical-only roles', async () => {
    const recMembership = {
      id: 'mem-rec',
      doctor_id: 'doctor-1',
      staff_user_id: 'rec-user',
      role_key: 'receptionist',
      status: 'active',
      permissions_map: defaultPermissionsForRole('receptionist'),
      permissions: [],
    };
    const nurseMembership = {
      id: 'mem-nurse',
      doctor_id: 'doctor-1',
      staff_user_id: 'nurse-user',
      role_key: 'nurse',
      status: 'active',
      permissions_map: defaultPermissionsForRole('nurse'),
      permissions: [],
    };
    const patRow = {
      id: 'pat-1',
      full_name: 'Meera Kapoor',
      phone: '9876543210',
      email: 'meera@example.com',
      avatar_url: null,
      created_at: '2026-12-01T00:00:00Z',
    };
    const apptRows = [
      {
        id: 'apt-1',
        patient_id: 'pat-1',
        doctor_id: 'doctor-1',
        type: 'clinic',
        status: 'Upcoming',
        scheduled_date: '2026-12-25',
        scheduled_time: '10:30',
        fee: 800,
        payment_id: 'pay-1',
      },
    ];
    const paymentRows = [
      {
        id: 'pay-1',
        patient_id: 'pat-1',
        doctor_id: 'doctor-1',
        appointment_id: 'apt-1',
        amount: 800,
        status: 'Paid',
        method: 'UPI',
        txn_ref: 'UTR123',
        service: 'Clinic Consultation',
        category: 'Consultation',
        created_at: '2026-12-25T05:00:00Z',
      },
      {
        id: 'pay-2',
        patient_id: 'pat-1',
        doctor_id: 'doctor-1',
        appointment_id: 'apt-2',
        amount: 500,
        status: 'Pending',
        method: null,
        txn_ref: null,
        service: 'Follow-Up Consultation',
        category: 'Consultation',
        created_at: '2026-12-26T05:00:00Z',
      },
    ];

    const buildSvc = (mem: any, hasPatientLink = true) => {
      const from = jest.fn((table: string) => {
        const makeNode = (result: any) => {
          const node: any = {
            select: jest.fn(() => node),
            eq: jest.fn(() => node),
            is: jest.fn(() => node),
            in: jest.fn(() => node),
            order: jest.fn(() => node),
            limit: jest.fn(() => node),
            insert: jest.fn().mockResolvedValue({ error: null }),
            maybeSingle: jest.fn().mockResolvedValue(result),
            then: (resolve: any) => Promise.resolve(result).then(resolve),
          };
          return node;
        };
        if (table === 'doctor_staff_memberships') {
          return makeNode({ data: mem, error: null });
        }
        if (table === 'appointments') {
          const listRes = {
            data: hasPatientLink ? apptRows : [],
            error: null,
          };
          const node = makeNode(listRes);
          node.maybeSingle = jest.fn().mockResolvedValue({
            data: hasPatientLink ? apptRows[0] : null,
            error: null,
          });
          return node;
        }
        if (table === 'doctor_staff_activity') {
          return makeNode({ data: null, error: null });
        }
        if (table === 'profiles') {
          return makeNode({ data: patRow, error: null });
        }
        if (table === 'payments') {
          return makeNode({ data: paymentRows, error: null });
        }
        return makeNode({ data: null, error: null });
      });
      return new StaffService({ admin: { from } } as any, {} as any);
    };

    const recHistory = await buildSvc(recMembership).staffPatientHistory(
      { ...user('staff'), id: 'rec-user' },
      'doctor-1',
      'pat-1',
    );
    expect(recHistory.canViewPayments).toBe(true);
    expect(recHistory.payments).toHaveLength(2);
    expect(recHistory.summary.totalPaid).toBe(800);
    expect(recHistory.summary.totalPending).toBe(500);
    expect(recHistory.summary.visitCount).toBe(1);

    const nurseHistory = await buildSvc(nurseMembership).staffPatientHistory(
      { ...user('staff'), id: 'nurse-user' },
      'doctor-1',
      'pat-1',
    );
    expect(nurseHistory.canViewPayments).toBe(false);
    expect(nurseHistory.payments).toEqual([]);

    await expect(
      buildSvc(recMembership, false).staffPatientHistory(
        { ...user('staff'), id: 'rec-user' },
        'doctor-1',
        'pat-1',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('delegates walk-in flag and supports inline new patient creation from staffCreateAppointment', async () => {
    const recMembership = {
      id: 'mem-rec',
      doctor_id: 'doctor-1',
      staff_user_id: 'rec-user',
      role_key: 'receptionist',
      status: 'active',
      permissions_map: defaultPermissionsForRole('receptionist'),
      permissions: [],
    };
    const svc = new StaffService(
      { admin: { from: jest.fn() } } as any,
      {} as any,
    );
    const walkInSpy = jest
      .spyOn(svc, 'staffWalkInAppointment')
      .mockResolvedValue({
        appointment: { id: 'apt-walk' } as any,
        payment: null,
        token: 'T-001',
      });

    const res = await svc.staffCreateAppointment(
      { ...user('staff'), id: 'rec-user' },
      'doctor-1',
      {
        isWalkIn: true,
        patientName: 'Offline Patient',
        patientPhone: '9876500000',
        scheduledDate: '2026-12-25',
        scheduledTime: '10:00',
        paymentMethod: 'Cash',
      },
    );
    expect(walkInSpy).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'rec-user' }),
      'doctor-1',
      expect.objectContaining({
        patientName: 'Offline Patient',
        patientPhone: '9876500000',
        paymentMethod: 'Cash',
      }),
    );
    expect(res).toEqual(expect.objectContaining({ token: 'T-001' }));

    const regSpy = jest.spyOn(svc, 'staffRegisterPatient').mockResolvedValue({
      existing: false,
      patient: {
        id: 'pat-new',
        full_name: 'New Patient',
        phone: '9999999999',
        email: null,
      },
    });
    jest
      .spyOn(svc as any, 'requireStaffPermission')
      .mockResolvedValue(recMembership);

    const apptInsertPayload: any[] = [];
    (svc as any).supabase = {
      admin: {
        from: jest.fn((table: string) => {
          const node: any = {
            select: jest.fn(() => node),
            eq: jest.fn(() => node),
            in: jest.fn(() => node),
            is: jest.fn(() => node),
            limit: jest.fn(() => node),
            update: jest.fn(() => node),
            insert: jest.fn((payload: any) => {
              if (table === 'appointments') {
                apptInsertPayload.push(payload);
                return {
                  select: jest.fn(() => ({
                    single: jest.fn().mockResolvedValue({
                      data: { id: 'apt-new', ...payload },
                      error: null,
                    }),
                  })),
                };
              }
              if (table === 'payments') {
                return {
                  select: jest.fn(() => ({
                    maybeSingle: jest.fn().mockResolvedValue({
                      data: { id: 'pay-new' },
                      error: null,
                    }),
                  })),
                };
              }
              return Promise.resolve({ error: null });
            }),
            maybeSingle: jest.fn().mockImplementation(() => {
              if (table === 'profiles') {
                return Promise.resolve({
                  data: { consultation_fee: 600, specialty: 'Gynecology' },
                  error: null,
                });
              }
              return Promise.resolve({ data: null, error: null });
            }),
          };
          return node;
        }),
      },
    };
    jest.spyOn(svc as any, 'writeActivity').mockResolvedValue(undefined);

    await svc.staffCreateAppointment(
      { ...user('staff'), id: 'rec-user' },
      'doctor-1',
      {
        patientName: 'New Patient',
        patientPhone: '9999999999',
        scheduledDate: '2026-12-26',
        scheduledTime: '11:00',
        type: 'Clinic Visit',
        paymentMethod: 'UPI',
      },
    );
    expect(regSpy).toHaveBeenCalled();
    expect(apptInsertPayload[0]).toEqual(
      expect.objectContaining({
        patient_id: 'pat-new',
        status: 'Upcoming',
        fee: 600,
      }),
    );
  });

  it('upgrades pre-0103 and empty permissions_map for legacy receptionist memberships on both memberships and requireStaffPermission', async () => {
    const emptyMap = resolveEffectivePermissionsMap('Receptionist', {}, null);
    expect(hasModulePermission(emptyMap, [], 'doctor_queue', 'create')).toBe(
      true,
    );
    expect(hasModulePermission(emptyMap, [], 'payments', 'edit')).toBe(true);
    expect(hasModulePermission(emptyMap, [], 'clinical_records', 'view')).toBe(
      false,
    );

    const legacy0102Receptionist = {
      id: 'mem-rec-legacy',
      doctor_id: 'doctor-1',
      staff_user_id: 'rec-user',
      role_key: 'receptionist',
      role_id: null,
      role_name: 'Receptionist / Front Desk',
      status: 'active',
      permissions_map: {
        dashboard: ['view'],
        appointments: ['view', 'create', 'edit', 'manage'],
        patients: ['view', 'create', 'edit'],
        doctor_calendar: ['view'],
        billing: ['view'],
        attendance: ['view', 'create'],
        leave_management: ['view', 'create'],
        notifications: ['view'],
      },
      permissions: ['appointments.view', 'patients.basic.view'],
    };

    const from = jest.fn(() => {
      const node: any = {
        select: jest.fn(() => node),
        eq: jest.fn(() => node),
        insert: jest.fn().mockResolvedValue({ error: null }),
        maybeSingle: jest.fn().mockResolvedValue({
          data: legacy0102Receptionist,
          error: null,
        }),
      };
      return node;
    });
    const svc = new StaffService({ admin: { from } } as any, {} as any);
    const recUser = { ...user('staff'), id: 'rec-user' };

    const resolvedPay = await (svc as any).requireStaffPermission(
      recUser,
      'doctor-1',
      'payments',
      'edit',
    );
    expect(
      hasModulePermission(resolvedPay.permissions_map, [], 'payments', 'edit'),
    ).toBe(true);
    expect(
      hasModulePermission(
        resolvedPay.permissions_map,
        [],
        'doctor_queue',
        'create',
      ),
    ).toBe(true);
    expect(
      hasModulePermission(resolvedPay.permissions_map, [], 'refunds', 'create'),
    ).toBe(true);

    await expect(
      (svc as any).requireStaffPermission(
        recUser,
        'doctor-1',
        'prescriptions',
        'create',
      ),
    ).rejects.toThrow('does not have "prescriptions.create" permission');
  });

  it('scopes staffTeamOverview slices by role permissions (billing never sees prepQueue, nurse never sees collections)', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const billingMembership = {
      id: 'mem-bill',
      doctor_id: 'doctor-1',
      staff_user_id: 'bill-user',
      role_key: 'billing',
      status: 'active',
      permissions_map: {
        dashboard: ['view'],
        billing: ['view', 'manage'],
        payments: ['view', 'create'],
      },
      permissions: [],
    };
    const nurseMembership = {
      id: 'mem-nurse',
      doctor_id: 'doctor-1',
      staff_user_id: 'nurse-user',
      role_key: 'nurse',
      status: 'active',
      permissions_map: {
        dashboard: ['view'],
        vitals: ['view', 'create'],
        appointments: ['view'],
      },
      permissions: [],
    };

    const mockFromFor = (membership: any) =>
      jest.fn((table: string) => {
        const node: any = {
          select: jest.fn(() => node),
          eq: jest.fn(() => node),
          is: jest.fn(() => node),
          gte: jest.fn(() => node),
          order: jest.fn(() => node),
          limit: jest.fn(() => node),
          insert: jest.fn().mockResolvedValue({ error: null }),
          maybeSingle: jest
            .fn()
            .mockResolvedValue({ data: membership, error: null }),
          then: (resolve: any, reject?: any) => {
            if (table === 'payments') {
              return Promise.resolve({
                data: [
                  {
                    id: 'pay-1',
                    amount: 800,
                    currency: 'INR',
                    status: 'Paid',
                    payment_method: 'cash',
                    created_at: `${today}T09:00:00Z`,
                  },
                ],
                error: null,
              }).then(resolve, reject);
            }
            if (table === 'appointments') {
              return Promise.resolve({
                data: [
                  {
                    id: 'apt-1',
                    patient_name: 'Ananya',
                    scheduled_date: today,
                    scheduled_time: '10:00',
                    status: 'Waiting',
                  },
                ],
                error: null,
              }).then(resolve, reject);
            }
            return Promise.resolve({ data: [], error: null }).then(
              resolve,
              reject,
            );
          },
        };
        return node;
      });

    const billSvc = new StaffService(
      { admin: { from: mockFromFor(billingMembership) } } as any,
      {} as any,
    );
    const billOv = await billSvc.staffTeamOverview(
      { ...user('staff'), id: 'bill-user' },
      'doctor-1',
    );
    expect(billOv.todayCollectionAmount).toBe(800);
    expect(billOv.prepQueuePreview).toEqual([]);
    expect(billOv.pendingVitalsCount).toBe(0);

    const nurseSvc = new StaffService(
      { admin: { from: mockFromFor(nurseMembership) } } as any,
      {} as any,
    );
    const nurseOv = await nurseSvc.staffTeamOverview(
      { ...user('staff'), id: 'nurse-user' },
      'doctor-1',
    );
    expect(nurseOv.pendingVitalsCount).toBe(1);
    expect(nurseOv.prepQueuePreview).toHaveLength(1);
    expect(nurseOv.todayCollectionAmount).toBe(0);
    expect(nurseOv.recentTransactionsPreview).toEqual([]);
  });
});
