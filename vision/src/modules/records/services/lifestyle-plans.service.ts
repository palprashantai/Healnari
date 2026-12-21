import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { NotificationsService } from '@/modules/notifications/services/notifications.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { AuthUser } from '@/core/decorators/current-user.decorator';
import { ERROR_MESSAGES } from '@/core/constants/errors.constant';

export interface WellnessGoalInput {
  title: string;
  description?: string;
  category?:
    | 'nutrition'
    | 'activity'
    | 'sleep'
    | 'stress'
    | 'investigation'
    | 'cycle'
    | 'habit';
  frequency?: 'daily' | 'weekly' | 'once';
  targetValue?: string;
  startDate?: string;
  endDate?: string;
}

export interface CreateLifestylePlanInput {
  patientId: string;
  appointmentId?: string;
  prescriptionGroupId?: string;
  title: string;
  conditionTemplate?: string;
  dietType?: string;
  nutritionPlan?: Record<string, any>;
  activityPlan?: Record<string, any>;
  sleepPlan?: Record<string, any>;
  stressPlan?: Record<string, any>;
  monitoringRequirements?: string;
  followUpDate?: string;
  followUpNotes?: string;
  doctorNotes?: string;
  goals?: WellnessGoalInput[];
}

export interface UpdateLifestylePlanInput {
  title?: string;
  conditionTemplate?: string;
  dietType?: string;
  nutritionPlan?: Record<string, any>;
  activityPlan?: Record<string, any>;
  sleepPlan?: Record<string, any>;
  stressPlan?: Record<string, any>;
  monitoringRequirements?: string;
  followUpDate?: string;
  followUpNotes?: string;
  doctorNotes?: string;
  goals?: WellnessGoalInput[];
}

@Injectable()
export class LifestylePlansService {
  private readonly logger = new Logger(LifestylePlansService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly notifications: NotificationsService,
  ) {}

  private requireVerifiedDoctor(user: AuthUser) {
    if (user.profile.role !== ProfileRole.DOCTOR) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
    if (!user.profile.kyc_verified) {
      throw new ForbiddenException(ERROR_MESSAGES.DOCTOR_NOT_VERIFIED);
    }
  }

  private async hasCareRelationship(
    doctorId: string,
    patientId: string,
  ): Promise<boolean> {
    const [{ count: apptCount }, { data: record }] = await Promise.all([
      this.supabase.admin
        .from('appointments')
        .select('id', { count: 'exact', head: true })
        .is('deleted_at', null)
        .eq('doctor_id', doctorId)
        .eq('patient_id', patientId),
      this.supabase.admin
        .from('patient_records')
        .select('created_by_doctor_id')
        .is('deleted_at', null)
        .eq('patient_id', patientId)
        .maybeSingle(),
    ]);
    if ((apptCount || 0) > 0) return true;
    return record?.created_by_doctor_id === doctorId;
  }

  async listPlans(user: AuthUser, patientId?: string) {
    let query = this.supabase.admin
      .from('lifestyle_plans')
      .select('*, doctor:profiles!lifestyle_plans_doctor_id_fkey(full_name, specialty)')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (user.profile.role === ProfileRole.PATIENT) {
      query = query.eq('patient_id', user.id).in('status', ['active', 'completed']);
    } else {
      this.requireVerifiedDoctor(user);
      query = query.eq('doctor_id', user.id);
      if (patientId) {
        if (!(await this.hasCareRelationship(user.id, patientId))) {
          throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
        }
        query = query.eq('patient_id', patientId);
      }
    }

    const { data, error } = await query;
    if (error) {
      this.logger.warn(`Failed to list lifestyle_plans: ${error.message}`);
      return [];
    }

    return (data || []).map((row) => ({
      ...row,
      doctor_name: row.doctor?.full_name || null,
      doctor_specialty: row.doctor?.specialty || null,
      doctor: undefined,
    }));
  }

  async getPlanById(user: AuthUser, id: string) {
    const { data: plan, error } = await this.supabase.admin
      .from('lifestyle_plans')
      .select('*, doctor:profiles!lifestyle_plans_doctor_id_fkey(full_name, specialty)')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (error || !plan) {
      throw new NotFoundException('Lifestyle plan not found');
    }

    if (user.profile.role === ProfileRole.PATIENT) {
      if (
        plan.patient_id !== user.id ||
        !['active', 'completed'].includes(plan.status)
      ) {
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
      }
    } else {
      this.requireVerifiedDoctor(user);
      if (plan.doctor_id !== user.id) {
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
      }
    }

    const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const [{ data: goals }, { data: goalLogs }] = await Promise.all([
      this.supabase.admin
        .from('wellness_goals')
        .select('*')
        .eq('lifestyle_plan_id', id)
        .eq('is_active', true)
        .order('created_at', { ascending: true }),
      this.supabase.admin
        .from('wellness_goal_logs')
        .select('*')
        .eq('patient_id', plan.patient_id)
        .gte('log_date', since),
    ]);

    const goalIdSet = new Set((goals || []).map((g) => g.id));
    return {
      ...plan,
      doctor_name: plan.doctor?.full_name || null,
      doctor_specialty: plan.doctor?.specialty || null,
      doctor: undefined,
      goals: goals || [],
      goalLogs: (goalLogs || []).filter((l) => goalIdSet.has(l.goal_id)),
    };
  }

  async createPlan(user: AuthUser, body: CreateLifestylePlanInput) {
    this.requireVerifiedDoctor(user);
    if (!(await this.hasCareRelationship(user.id, body.patientId))) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    if (body.appointmentId) {
      const { data: appt } = await this.supabase.admin
        .from('appointments')
        .select('id, patient_id, doctor_id')
        .eq('id', body.appointmentId)
        .is('deleted_at', null)
        .maybeSingle();
      if (!appt || appt.patient_id !== body.patientId || appt.doctor_id !== user.id) {
        throw new BadRequestException('Invalid appointmentId for this patient and doctor.');
      }
    }

    const { data: plan, error } = await this.supabase.admin
      .from('lifestyle_plans')
      .insert({
        patient_id: body.patientId,
        doctor_id: user.id,
        appointment_id: body.appointmentId || null,
        prescription_group_id: body.prescriptionGroupId || null,
        title: body.title.trim(),
        condition_template: body.conditionTemplate || null,
        status: 'draft',
        diet_type: body.dietType || null,
        nutrition_plan: body.nutritionPlan || {},
        activity_plan: body.activityPlan || {},
        sleep_plan: body.sleepPlan || {},
        stress_plan: body.stressPlan || {},
        monitoring_requirements: body.monitoringRequirements || null,
        follow_up_date: body.followUpDate || null,
        follow_up_notes: body.followUpNotes || null,
        doctor_notes: body.doctorNotes || null,
      })
      .select()
      .single();

    if (error || !plan) {
      throw new BadRequestException(error?.message || 'Unable to create lifestyle plan');
    }

    const insertedGoals = await this.replaceGoals(plan.id, body.patientId, body.goals);
    return { ...plan, goals: insertedGoals };
  }

  async updatePlan(user: AuthUser, id: string, body: UpdateLifestylePlanInput) {
    this.requireVerifiedDoctor(user);
    const { data: existing } = await this.supabase.admin
      .from('lifestyle_plans')
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!existing) throw new NotFoundException('Lifestyle plan not found');
    if (existing.doctor_id !== user.id) throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    if (existing.status !== 'draft') {
      throw new BadRequestException(
        'Only draft lifestyle plans can be edited in place. Create a new version to update an active plan.',
      );
    }

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (body.title !== undefined) patch.title = body.title.trim();
    if (body.conditionTemplate !== undefined) patch.condition_template = body.conditionTemplate;
    if (body.dietType !== undefined) patch.diet_type = body.dietType;
    if (body.nutritionPlan !== undefined) patch.nutrition_plan = body.nutritionPlan;
    if (body.activityPlan !== undefined) patch.activity_plan = body.activityPlan;
    if (body.sleepPlan !== undefined) patch.sleep_plan = body.sleepPlan;
    if (body.stressPlan !== undefined) patch.stress_plan = body.stressPlan;
    if (body.monitoringRequirements !== undefined) {
      patch.monitoring_requirements = body.monitoringRequirements;
    }
    if (body.followUpDate !== undefined) patch.follow_up_date = body.followUpDate || null;
    if (body.followUpNotes !== undefined) patch.follow_up_notes = body.followUpNotes;
    if (body.doctorNotes !== undefined) patch.doctor_notes = body.doctorNotes;

    const { data: updated, error } = await this.supabase.admin
      .from('lifestyle_plans')
      .update(patch)
      .eq('id', id)
      .select()
      .single();

    if (error || !updated) {
      throw new BadRequestException(error?.message || 'Unable to update lifestyle plan');
    }

    let goals: any[] | undefined = undefined;
    if (body.goals !== undefined) {
      goals = await this.replaceGoals(id, existing.patient_id, body.goals);
    }
    return goals ? { ...updated, goals } : updated;
  }

  async publishPlan(user: AuthUser, id: string) {
    this.requireVerifiedDoctor(user);
    const { data: existing } = await this.supabase.admin
      .from('lifestyle_plans')
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!existing) throw new NotFoundException('Lifestyle plan not found');
    if (existing.doctor_id !== user.id) throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    if (existing.status !== 'draft') {
      throw new BadRequestException(
        existing.status === 'active'
          ? 'Lifestyle plan is already published.'
          : `Cannot publish a lifestyle plan in status "${existing.status}". Create a new draft version instead.`,
      );
    }

    const { data: updated, error } = await this.supabase.admin
      .from('lifestyle_plans')
      .update({
        status: 'active',
        signed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .single();

    if (error || !updated) {
      throw new BadRequestException(error?.message || 'Unable to publish lifestyle plan');
    }

    this.notifications
      .create(existing.patient_id, {
        type: 'lifestyle_plan_published',
        title: 'Personalized Lifestyle Plan Ready',
        message: `${user.profile.full_name || 'Your doctor'} has published your personalized wellness plan "${existing.title}".`,
        idempotencyKey: `lifestyle_plan_pub_${id}`,
        data: { lifestylePlanId: id, path: '/patient-dashboard/lifestyle' },
      })
      .catch((err) =>
        this.logger.warn(`Failed to notify patient of lifestyle plan ${id}: ${err?.message}`),
      );

    return updated;
  }

  async logGoalCompletion(
    user: AuthUser,
    planId: string,
    goalId: string,
    body: { logDate?: string; completed: boolean; note?: string },
  ) {
    if (user.profile.role !== ProfileRole.PATIENT) {
      throw new ForbiddenException('Only the assigned patient can log goal completion.');
    }

    const { data: goal } = await this.supabase.admin
      .from('wellness_goals')
      .select('id, lifestyle_plan_id, patient_id')
      .eq('id', goalId)
      .eq('lifestyle_plan_id', planId)
      .maybeSingle();

    if (!goal) throw new NotFoundException('Wellness goal not found');
    if (goal.patient_id !== user.id) throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const logDate = body.logDate || new Date().toISOString().slice(0, 10);
    const { data, error } = await this.supabase.admin
      .from('wellness_goal_logs')
      .upsert(
        {
          goal_id: goalId,
          patient_id: user.id,
          log_date: logDate,
          completed: Boolean(body.completed),
          note: body.note?.trim() || null,
        },
        { onConflict: 'goal_id,log_date' },
      )
      .select()
      .single();

    if (error || !data) {
      throw new BadRequestException(error?.message || 'Unable to save goal progress');
    }
    return data;
  }

  private async replaceGoals(
    planId: string,
    patientId: string,
    goals?: WellnessGoalInput[],
  ) {
    if (!goals) return [];

    await this.supabase.admin
      .from('wellness_goals')
      .delete()
      .eq('lifestyle_plan_id', planId);

    const valid = goals.filter((g) => (g.title || '').trim().length > 0);
    if (valid.length === 0) return [];

    const rows = valid.map((g) => ({
      lifestyle_plan_id: planId,
      patient_id: patientId,
      title: g.title.trim(),
      description: g.description?.trim() || null,
      category: g.category || 'habit',
      frequency: g.frequency || 'daily',
      target_value: g.targetValue?.trim() || null,
      start_date: g.startDate || new Date().toISOString().slice(0, 10),
      end_date: g.endDate || null,
      is_active: true,
    }));

    const { data, error } = await this.supabase.admin
      .from('wellness_goals')
      .insert(rows)
      .select();

    if (error) {
      this.logger.warn(`Failed to insert wellness goals for plan ${planId}: ${error.message}`);
      return [];
    }
    return data || [];
  }
}
