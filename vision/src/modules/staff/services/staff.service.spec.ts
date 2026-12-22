import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { StaffService, STAFF_ROLE_PERMISSIONS } from './staff.service';
import type { AuthUser } from '@/core/decorators/current-user.decorator';

describe('StaffService access boundaries & HRMS guards', () => {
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

  it('restricts HRMS attendance, payroll, and credential emails to doctors', async () => {
    await expect(
      service.listAttendance(user('staff'), { date: '2026-12-22' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.generatePayroll(user('patient'), '2026-12'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.sendLoginCredentials(
        user('staff'),
        '11111111-1111-4111-8111-111111111111',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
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
});
