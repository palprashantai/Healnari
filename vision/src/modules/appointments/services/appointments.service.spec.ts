import {
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';
import { AppointmentsService } from '@/modules/appointments/services/appointments.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { createSupabaseMock } from '@/test-utils/supabase-mock';
import type { AuthUser } from '@/core/decorators/current-user.decorator';

/**
 * AUDIT_REPORT.md OPS-1 — this is the "two patients book the same slot"
 * guarantee. The real guarantee is a Postgres unique index
 * (appointments_no_double_booking, migration 0020) that only a genuine
 * concurrent-write test against a live database can prove — no amount of
 * mocking two requests against the same in-memory object reproduces an
 * actual database race, so faking that here would be a test that always
 * passes regardless of whether the real constraint is even applied (see
 * DB-4 — it currently isn't, live). What IS meaningfully unit-testable
 * without a real database is the one thing the application layer is
 * actually responsible for: translating Postgres' 23505 conflict error
 * into a clean 409 instead of a raw DB error reaching the client.
 *
 * A true concurrency test lives in appointments.concurrency.e2e-spec.ts,
 * gated behind TEST_DATABASE_URL so it only runs where a real database is
 * available (CI/staging), never as part of the default `npm test`.
 */
describe('AppointmentsService.create — double-booking conflict handling', () => {
  const patient: AuthUser = {
    id: 'patient-1',
    email: 'p@x.com',
    profile: { role: ProfileRole.PATIENT } as any,
  };
  const doctorProfile = {
    id: 'doctor-1',
    role: ProfileRole.DOCTOR,
    kyc_verified: true,
    status: 'Active',
    specialty: 'Gynecology',
  };
  const notifications = { create: jest.fn().mockResolvedValue(null) };
  const ai = {};

  const body = {
    doctorId: 'doctor-1',
    type: 'video',
    scheduledDate: '2099-01-01',
    scheduledTime: '10:00 AM',
  } as any;

  const email = {
    sendTemplatedMail: jest.fn().mockResolvedValue({ success: true }),
  };

  const fxRateService = {
    getExchangeRate: jest.fn().mockReturnValue({
      rate: 1.0,
      source: 'healnari_treasury_matrix_v1',
      timestamp: new Date().toISOString(),
    }),
    roundAmount: jest.fn((amount: number) => amount),
  };

  it('translates a 23505 unique-violation into a ConflictException, not a raw DB error', async () => {
    const { supabase } = createSupabaseMock({
      profiles: [{ data: doctorProfile }],
      appointments: [
        { data: null, error: null }, // patientConflict query check
        {
          data: null,
          error: {
            code: '23505',
            message: 'duplicate key value violates unique constraint',
          },
        },
      ],
    });
    const service = new AppointmentsService(
      supabase as any,
      notifications as any,
      ai as any,
      email as any,
      fxRateService as any,
    );

    await expect(service.create(patient, body)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('rethrows a non-conflict DB error as-is rather than swallowing it', async () => {
    const dbError = { code: '42501', message: 'permission denied' };
    const { supabase } = createSupabaseMock({
      profiles: [{ data: doctorProfile }],
      appointments: [
        { data: null, error: null }, // patientConflict query check
        { data: null, error: dbError },
      ],
    });
    const service = new AppointmentsService(
      supabase as any,
      notifications as any,
      ai as any,
      email as any,
      fxRateService as any,
    );

    await expect(service.create(patient, body)).rejects.toBe(dbError);
  });

  it('does not allow booking with a suspended doctor', async () => {
    const { supabase } = createSupabaseMock({
      profiles: [{ data: { ...doctorProfile, status: 'Suspended' } }],
    });
    const service = new AppointmentsService(
      supabase as any,
      notifications as any,
      ai as any,
      email as any,
      fxRateService as any,
    );

    await expect(service.create(patient, body)).rejects.toThrow(
      'Doctor not found or not verified.',
    );
  });

  it('succeeds and notifies the doctor when no conflict occurs', async () => {
    const savedAppointment = {
      id: 'apt-1',
      patient_id: 'patient-1',
      doctor_id: 'doctor-1',
      type: 'video',
      scheduled_date: '2099-01-01',
      scheduled_time: '10:00 AM',
      status: 'Requested',
    };
    const { supabase } = createSupabaseMock({
      profiles: [
        { data: doctorProfile },
        {
          data: [
            { id: 'patient-1', full_name: 'Priya' },
            { id: 'doctor-1', full_name: 'Dr. Rao' },
          ],
        },
      ],
      appointments: [
        { data: null, error: null }, // patientConflict query check
        { data: savedAppointment, error: null },
      ],
    });
    const service = new AppointmentsService(
      supabase as any,
      notifications as any,
      ai as any,
      email as any,
      fxRateService as any,
    );

    const result = await service.create(patient, body);
    expect(result.id).toBe('apt-1');
    expect(notifications.create).toHaveBeenCalledWith(
      'doctor-1',
      expect.objectContaining({ type: 'appointment_requested' }),
    );
  });

  it('appends women-health pre-visit intake to appointment reason and merges allergies into patient_records', async () => {
    const savedAppointment = {
      id: 'apt-intake-1',
      patient_id: 'patient-1',
      doctor_id: 'doctor-1',
      type: 'video',
      scheduled_date: '2099-01-02',
      scheduled_time: '11:00 AM',
      status: 'Requested',
    };
    const { supabase, calls } = createSupabaseMock({
      profiles: [
        { data: doctorProfile },
        {
          data: [
            { id: 'patient-1', full_name: 'Priya' },
            { id: 'doctor-1', full_name: 'Dr. Rao' },
          ],
        },
      ],
      appointments: [
        { data: null, error: null },
        { data: savedAppointment, error: null },
      ],
      patient_records: [
        { data: { id: 'rec-1', allergies: ['Penicillin'] }, error: null },
        { data: null, error: null },
      ],
    });
    const service = new AppointmentsService(
      supabase as any,
      notifications as any,
      ai as any,
      email as any,
      fxRateService as any,
    );

    await service.create(patient, {
      ...body,
      scheduledDate: '2099-01-02',
      scheduledTime: '11:00 AM',
      reason: 'Irregular periods',
      lastPeriodDate: '2026-12-01',
      pregnancyStatus: 'Not Pregnant',
      knownAllergies: 'Sulfa, Penicillin',
    });

    const aptInsert = calls.find(
      (c) => c.table === 'appointments' && c.method === 'insert',
    );
    expect(aptInsert?.args[0].reason).toContain('[Pre-Visit Intake]');
    expect(aptInsert?.args[0].reason).toContain('LMP: 2026-12-01');
    expect(aptInsert?.args[0].reason).toContain(
      'Pregnancy/Lactation: Not Pregnant',
    );

    const allergyUpdate = calls.find(
      (c) => c.table === 'patient_records' && c.method === 'update',
    );
    expect(allergyUpdate?.args[0]).toEqual({
      allergies: ['Penicillin', 'Sulfa'],
    });
  });

  it('rejects patient reschedule when less than 8 hours before scheduled appointment', async () => {
    const tomorrow = new Date();
    tomorrow.setHours(tomorrow.getHours() + 2); // only 2 hours from now
    const appointmentDate = tomorrow.toISOString().slice(0, 10);
    const appointmentTime = tomorrow.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });

    const activeAppointment = {
      id: 'apt-resched-1',
      patient_id: 'patient-1',
      doctor_id: 'doctor-1',
      type: 'video',
      scheduled_date: appointmentDate,
      scheduled_time: appointmentTime,
      status: 'Upcoming',
    };

    const { supabase } = createSupabaseMock({
      appointments: [{ data: activeAppointment }],
      profiles: [{ data: doctorProfile }],
    });
    const service = new AppointmentsService(
      supabase as any,
      notifications as any,
      ai as any,
      email as any,
      fxRateService as any,
    );

    await expect(
      service.reschedule(patient, 'apt-resched-1', {
        newDate: '2099-02-01',
        newTime: '11:00 AM',
      }),
    ).rejects.toThrow(
      'Appointments must be rescheduled at least 8 hours in advance.',
    );
  });

  it('translates reschedule slot collision (23505) to ConflictException', async () => {
    const activeAppointment = {
      id: 'apt-resched-2',
      patient_id: 'patient-1',
      doctor_id: 'doctor-1',
      type: 'video',
      scheduled_date: '2099-01-01',
      scheduled_time: '10:00 AM',
      status: 'Upcoming',
    };

    const { supabase } = createSupabaseMock({
      appointments: [
        { data: activeAppointment },
        {
          data: null,
          error: {
            code: '23505',
            message: 'duplicate key value violates unique constraint',
          },
        },
      ],
      profiles: [{ data: doctorProfile }],
      leave_requests: [{ data: [] }],
    });
    const service = new AppointmentsService(
      supabase as any,
      notifications as any,
      ai as any,
      email as any,
      fxRateService as any,
    );

    await expect(
      service.reschedule(patient, 'apt-resched-2', {
        newDate: '2099-02-01',
        newTime: '11:00 AM',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  describe('updateStatus — role-based state machine enforcement', () => {
    it('blocks patient from self-approving a requested appointment', async () => {
      const apt = {
        id: 'apt-sm-1',
        patient_id: 'patient-1',
        doctor_id: 'doctor-1',
        status: 'Requested',
      };
      const { supabase } = createSupabaseMock({
        appointments: [{ data: apt }],
      });
      const service = new AppointmentsService(
        supabase as any,
        notifications as any,
        ai as any,
        email as any,
        fxRateService as any,
      );

      await expect(
        service.updateStatus(patient, 'apt-sm-1', 'Approved' as any),
      ).rejects.toThrow('Patients cannot approve appointment requests.');
    });

    it('blocks patient from marking an appointment as Done', async () => {
      const apt = {
        id: 'apt-sm-2',
        patient_id: 'patient-1',
        doctor_id: 'doctor-1',
        status: 'In Progress',
      };
      const { supabase } = createSupabaseMock({
        appointments: [{ data: apt }],
      });
      const service = new AppointmentsService(
        supabase as any,
        notifications as any,
        ai as any,
        email as any,
        fxRateService as any,
      );

      await expect(
        service.updateStatus(patient, 'apt-sm-2', 'Done' as any),
      ).rejects.toThrow(
        'Only doctors can complete or mark appointments as no-show.',
      );
    });

    it('blocks doctor from approving an appointment that is not Requested or HOLD', async () => {
      const doctorUser: AuthUser = {
        id: 'doctor-1',
        email: 'd@x.com',
        profile: { role: ProfileRole.DOCTOR } as any,
      };
      const apt = {
        id: 'apt-sm-3',
        patient_id: 'patient-1',
        doctor_id: 'doctor-1',
        status: 'Upcoming',
      };
      const { supabase } = createSupabaseMock({
        appointments: [{ data: apt }],
      });
      const service = new AppointmentsService(
        supabase as any,
        notifications as any,
        ai as any,
        email as any,
        fxRateService as any,
      );

      await expect(
        service.updateStatus(doctorUser, 'apt-sm-3', 'Approved' as any),
      ).rejects.toThrow(
        'Cannot approve an appointment that is already upcoming.',
      );
    });
  });
});

describe('AppointmentsService.list', () => {
  it('surfaces database failures instead of returning an empty appointment list', async () => {
    const user: AuthUser = {
      id: 'patient-1',
      email: 'p@x.com',
      profile: { role: ProfileRole.PATIENT } as any,
    };
    const { supabase } = createSupabaseMock({
      appointments: [
        { data: null, error: { message: 'database unavailable' } },
      ],
    });
    const service = new AppointmentsService(
      supabase as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    await expect(service.list(user)).rejects.toBeInstanceOf(
      InternalServerErrorException,
    );
  });
});

describe('AppointmentsService doctor offline & walk-in operations', () => {
  it('blocks unverified doctors and creates a Waiting walk-in token with Cash settlement', async () => {
    const unverifiedDoctor: AuthUser = {
      id: 'doc-unverified',
      email: 'u@x.com',
      profile: {
        id: 'doc-unverified',
        role: ProfileRole.DOCTOR,
        kyc_verified: false,
      } as any,
    };

    const unverifiedSvc = new AppointmentsService(
      { admin: { from: jest.fn() } } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    await expect(
      unverifiedSvc.doctorCreateOfflineOrWalkIn(unverifiedDoctor, {
        patientId: 'pat-1',
      }),
    ).rejects.toThrow();

    const verifiedDoctor: AuthUser = {
      id: 'doc-1',
      email: 'doc@x.com',
      profile: {
        id: 'doc-1',
        role: ProfileRole.DOCTOR,
        kyc_verified: true,
        timezone: 'Asia/Kolkata',
      } as any,
    };

    const from = jest.fn((table: string) => {
      if (table === 'profiles') {
        const node: any = {
          select: jest.fn((cols: string) => ({
            eq: jest.fn(() => ({
              eq: jest.fn(() => ({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: {
                    id: 'pat-1',
                    full_name: 'Meera Nair',
                    phone: '9876543210',
                    email: null,
                    role: ProfileRole.PATIENT,
                  },
                  error: null,
                }),
              })),
              maybeSingle: jest.fn().mockResolvedValue({
                data: cols.includes('consultation_fee')
                  ? { consultation_fee: 700, specialty: 'Gynecology' }
                  : null,
                error: null,
              }),
            })),
          })),
        };
        return node;
      }
      if (table === 'appointments') {
        const chain: any = {
          select: jest.fn(() => chain),
          eq: jest.fn(() => chain),
          is: jest.fn(() => chain),
          update: jest.fn(() => chain),
          then: (resolve: any) =>
            Promise.resolve({ data: [], error: null }).then(resolve),
          insert: jest.fn((payload: any) => ({
            select: jest.fn(() => ({
              single: jest.fn().mockResolvedValue({
                data: {
                  id: 'apt-doc-walk',
                  ...payload,
                  patient: { full_name: 'Meera Nair', avatar_url: null },
                  doctor: { full_name: 'Dr. Sarah', avatar_url: null },
                },
                error: null,
              }),
            })),
          })),
        };
        return chain;
      }
      if (table === 'payments') {
        return {
          insert: jest.fn((payload: any) => ({
            select: jest.fn(() => ({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: 'pay-doc-walk', ...payload },
                error: null,
              }),
            })),
          })),
        };
      }
      return { select: jest.fn() };
    });

    const svc = new AppointmentsService(
      { admin: { from } } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const res = await svc.doctorCreateOfflineOrWalkIn(verifiedDoctor, {
      patientId: 'pat-1',
      isWalkIn: true,
      paymentMethod: 'Cash',
      reason: 'Walk-in PCOS follow-up',
    });

    expect(res.token).toBe('T-01');
    expect(res.appointment.status).toBe('Waiting');
    expect(res.payment?.status).toBe('Paid');
    expect(res.payment?.method).toBe('Cash');
  });
});
