import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { LifestylePlansService } from '@/modules/records/services/lifestyle-plans.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { createSupabaseMock } from '@/test-utils/supabase-mock';
import type { AuthUser } from '@/core/decorators/current-user.decorator';

describe('LifestylePlansService — RBAC, lifecycle & goal tracking', () => {
  const notifications = { create: jest.fn().mockResolvedValue(undefined) };

  const verifiedDoctor: AuthUser = {
    id: 'doctor-1',
    email: 'dr@healnari.test',
    profile: {
      role: ProfileRole.DOCTOR,
      kyc_verified: true,
      full_name: 'Dr. Kavya Rao',
    } as any,
  };

  const unverifiedDoctor: AuthUser = {
    id: 'doctor-2',
    email: 'unverified@healnari.test',
    profile: { role: ProfileRole.DOCTOR, kyc_verified: false } as any,
  };

  const patient: AuthUser = {
    id: 'patient-1',
    email: 'p@healnari.test',
    profile: { role: ProfileRole.PATIENT, full_name: 'Ananya' } as any,
  };

  const otherPatient: AuthUser = {
    id: 'patient-2',
    email: 'p2@healnari.test',
    profile: { role: ProfileRole.PATIENT, full_name: 'Meera' } as any,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects unverified doctors when creating a lifestyle plan', async () => {
    const { supabase } = createSupabaseMock({});
    const service = new LifestylePlansService(
      supabase as any,
      notifications as any,
    );

    await expect(
      service.createPlan(unverifiedDoctor, {
        patientId: 'patient-1',
        title: 'PCOS Plan',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects a doctor with no care relationship to the patient', async () => {
    const { supabase } = createSupabaseMock({
      appointments: [{ count: 0 }],
      patient_records: [{ data: { created_by_doctor_id: 'other-doc' } }],
    });
    const service = new LifestylePlansService(
      supabase as any,
      notifications as any,
    );

    await expect(
      service.createPlan(verifiedDoctor, {
        patientId: 'patient-1',
        title: 'PCOS Plan',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('prevents editing a published (active) lifestyle plan in place', async () => {
    const { supabase } = createSupabaseMock({
      lifestyle_plans: [
        {
          data: {
            id: 'plan-1',
            doctor_id: 'doctor-1',
            patient_id: 'patient-1',
            status: 'active',
          },
        },
      ],
    });
    const service = new LifestylePlansService(
      supabase as any,
      notifications as any,
    );

    await expect(
      service.updatePlan(verifiedDoctor, 'plan-1', { title: 'Updated' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('publishes a draft plan and sends a patient notification', async () => {
    const { supabase } = createSupabaseMock({
      lifestyle_plans: [
        {
          data: {
            id: 'plan-1',
            doctor_id: 'doctor-1',
            patient_id: 'patient-1',
            title: 'PCOS Reset',
            status: 'draft',
          },
        },
        {
          data: {
            id: 'plan-1',
            doctor_id: 'doctor-1',
            patient_id: 'patient-1',
            title: 'PCOS Reset',
            status: 'active',
          },
        },
      ],
      wellness_goals: [{ count: 1 }],
    });
    const service = new LifestylePlansService(
      supabase as any,
      notifications as any,
    );

    const published = await service.publishPlan(verifiedDoctor, 'plan-1');
    expect(published.status).toBe('active');
    expect(notifications.create).toHaveBeenCalledWith(
      'patient-1',
      expect.objectContaining({
        type: 'lifestyle_plan_published',
        idempotencyKey: 'lifestyle_plan_pub_plan-1',
      }),
    );
  });

  it('blocks a doctor from logging a patient wellness goal completion', async () => {
    const { supabase } = createSupabaseMock({});
    const service = new LifestylePlansService(
      supabase as any,
      notifications as any,
    );

    await expect(
      service.logGoalCompletion(verifiedDoctor, 'plan-1', 'goal-1', {
        completed: true,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks a patient from logging another patient wellness goal', async () => {
    const { supabase } = createSupabaseMock({
      wellness_goals: [
        {
          data: {
            id: 'goal-1',
            lifestyle_plan_id: 'plan-1',
            patient_id: 'patient-1',
          },
        },
      ],
    });
    const service = new LifestylePlansService(
      supabase as any,
      notifications as any,
    );

    await expect(
      service.logGoalCompletion(otherPatient, 'plan-1', 'goal-1', {
        completed: true,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows the assigned patient to log goal completion', async () => {
    const { supabase } = createSupabaseMock({
      wellness_goals: [
        {
          data: {
            id: 'goal-1',
            lifestyle_plan_id: 'plan-1',
            patient_id: 'patient-1',
          },
        },
      ],
      lifestyle_plans: [
        { data: { id: 'plan-1', patient_id: 'patient-1', status: 'active' } },
      ],
      wellness_goal_logs: [
        {
          data: { goal_id: 'goal-1', patient_id: 'patient-1', completed: true },
        },
      ],
    });
    const service = new LifestylePlansService(
      supabase as any,
      notifications as any,
    );

    const result = await service.logGoalCompletion(
      patient,
      'plan-1',
      'goal-1',
      {
        logDate: '2026-12-21',
        completed: true,
      },
    );
    expect(result.completed).toBe(true);
  });

  it('prevents patients from viewing cancelled or superseded lifestyle plans by ID', async () => {
    const { supabase } = createSupabaseMock({
      lifestyle_plans: [
        {
          data: {
            id: 'plan-c',
            doctor_id: 'doctor-1',
            patient_id: 'patient-1',
            status: 'cancelled',
          },
        },
      ],
    });
    const service = new LifestylePlansService(
      supabase as any,
      notifications as any,
    );

    await expect(service.getPlanById(patient, 'plan-c')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('prevents publishing a cancelled or superseded lifestyle plan back to active', async () => {
    const { supabase } = createSupabaseMock({
      lifestyle_plans: [
        {
          data: {
            id: 'plan-s',
            doctor_id: 'doctor-1',
            patient_id: 'patient-1',
            title: 'Old',
            status: 'superseded',
          },
        },
      ],
    });
    const service = new LifestylePlansService(
      supabase as any,
      notifications as any,
    );

    await expect(
      service.publishPlan(verifiedDoctor, 'plan-s'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(notifications.create).not.toHaveBeenCalled();
  });
});
