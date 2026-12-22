import {
  ForbiddenException,
  InternalServerErrorException,
} from '@nestjs/common';
import { TelemedicineService } from '@/modules/telemedicine/services/telemedicine.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { createSupabaseMock } from '@/test-utils/supabase-mock';
import type { AuthUser } from '@/core/decorators/current-user.decorator';

describe('TelemedicineService clinical draft access', () => {
  it('does not expose doctor drafts to the patient on the appointment', async () => {
    const { supabase } = createSupabaseMock({});
    const service = new TelemedicineService(supabase as any);
    const patient = {
      id: 'patient-1',
      profile: { role: ProfileRole.PATIENT },
    } as AuthUser;

    await expect(
      service.getDraft(patient, 'appointment-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('TelemedicineService queue and history data integrity', () => {
  const doctor = {
    id: 'doctor-1',
    profile: { role: ProfileRole.DOCTOR },
  } as AuthUser;
  const appointment = {
    id: 'appointment-1',
    patient_id: 'patient-1',
    doctor_id: 'doctor-1',
    scheduled_date: '2026-12-22',
    scheduled_time: '10:00 AM',
    status: 'Upcoming',
  };

  it.each(['queue', 'history'] as const)(
    'returns an API error if patient profile lookup fails for %s',
    async (kind) => {
      const { supabase } = createSupabaseMock({
        appointments: [{ data: [appointment], error: null }],
        profiles: [{ data: null, error: { message: 'profile read failed' } }],
        patient_records: [{ data: [], error: null }],
      });
      const service = new TelemedicineService(supabase as any);

      await expect(
        kind === 'queue'
          ? service.getQueue(doctor)
          : service.getHistory(doctor),
      ).rejects.toBeInstanceOf(InternalServerErrorException);
    },
  );

  it.each(['queue', 'history'] as const)(
    'returns an API error if patient record lookup fails for %s',
    async (kind) => {
      const { supabase } = createSupabaseMock({
        appointments: [{ data: [appointment], error: null }],
        profiles: [{ data: [], error: null }],
        patient_records: [
          { data: null, error: { message: 'record read failed' } },
        ],
      });
      const service = new TelemedicineService(supabase as any);

      await expect(
        kind === 'queue'
          ? service.getQueue(doctor)
          : service.getHistory(doctor),
      ).rejects.toBeInstanceOf(InternalServerErrorException);
    },
  );
});
