import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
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

  private failDatabase(operation: string, error?: any): never {
    this.logger.error(
      `${operation}: ${error?.message || 'database operation failed'}`,
    );
    throw new InternalServerErrorException(
      'Unable to complete the lifestyle plan operation. Please retry.',
    );
  }

  private localDate(timezone?: string): string {
    let parts: Intl.DateTimeFormatPart[];
    try {
      parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone || 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(new Date());
    } catch {
      throw new BadRequestException(
        'The profile timezone is invalid. Update it before logging goal progress.',
      );
    }
    const part = (type: string) =>
      parts.find((item) => item.type === type)?.value || '';
    return `${part('year')}-${part('month')}-${part('day')}`;
  }

  private requireVerifiedDoctor(user: AuthUser) {
    if (user.profile.role !== ProfileRole.DOCTOR) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
    if (!user.profile.kyc_verified) {
      throw new ForbiddenException(ERROR_MESSAGES.DOCTOR_NOT_VERIFIED);
    }
    if (user.profile.status && user.profile.status !== 'Active') {
      throw new ForbiddenException('Your doctor account is not active.');
    }
  }

  private async hasCareRelationship(
    doctorId: string,
    patientId: string,
  ): Promise<boolean> {
    const [appointmentResult, recordResult] = await Promise.all([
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
    if (appointmentResult.error || recordResult.error) {
      this.failDatabase(
        'Failed to verify lifestyle plan care relationship',
        appointmentResult.error || recordResult.error,
      );
    }
    const apptCount = appointmentResult.count;
    const record = recordResult.data;
    if ((apptCount || 0) > 0) return true;
    return record?.created_by_doctor_id === doctorId;
  }

  async listPlans(user: AuthUser, patientId?: string) {
    let query = this.supabase.admin
      .from('lifestyle_plans')
      .select(
        '*, doctor:profiles!lifestyle_plans_doctor_id_fkey(full_name, specialty)',
      )
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (user.profile.role === ProfileRole.PATIENT) {
      query = query
        .eq('patient_id', user.id)
        .in('status', ['active', 'completed']);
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
      this.failDatabase('Failed to list lifestyle plans', error);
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
      .select(
        '*, doctor:profiles!lifestyle_plans_doctor_id_fkey(full_name, specialty)',
      )
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (error) this.failDatabase('Failed to load lifestyle plan', error);
    if (!plan) {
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

    const today = this.localDate(user.profile.timezone);
    const since = new Date(`${today}T00:00:00Z`);
    since.setUTCDate(since.getUTCDate() - 14);
    const sinceDate = since.toISOString().slice(0, 10);

    const [goalsResult, logsResult] = await Promise.all([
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
        .gte('log_date', sinceDate),
    ]);
    if (goalsResult.error || logsResult.error) {
      this.failDatabase(
        'Failed to load lifestyle plan goals or progress',
        goalsResult.error || logsResult.error,
      );
    }
    const goals = goalsResult.data;
    const goalLogs = logsResult.data;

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
      const { data: appt, error: appointmentError } = await this.supabase.admin
        .from('appointments')
        .select('id, patient_id, doctor_id')
        .eq('id', body.appointmentId)
        .is('deleted_at', null)
        .maybeSingle();
      if (appointmentError)
        this.failDatabase(
          'Failed to verify lifestyle plan appointment',
          appointmentError,
        );
      if (
        !appt ||
        appt.patient_id !== body.patientId ||
        appt.doctor_id !== user.id
      ) {
        throw new BadRequestException(
          'Invalid appointmentId for this patient and doctor.',
        );
      }
    }
    if (body.prescriptionGroupId) {
      const { data: prescriptions, error: prescriptionError } =
        await this.supabase.admin
          .from('prescriptions')
          .select('id')
          .eq('group_id', body.prescriptionGroupId)
          .eq('patient_id', body.patientId)
          .eq('doctor_id', user.id)
          .eq('status', 'Finalized')
          .is('deleted_at', null);
      if (prescriptionError)
        this.failDatabase(
          'Failed to verify linked prescription',
          prescriptionError,
        );
      if (!prescriptions?.length) {
        throw new BadRequestException(
          'The linked prescription was not issued by this doctor to this patient.',
        );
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

    if (error || !plan)
      this.failDatabase('Failed to create lifestyle plan', error);

    let insertedGoals: any[];
    try {
      insertedGoals = await this.replaceGoals(
        plan.id,
        body.patientId,
        body.goals,
      );
    } catch (error) {
      const { error: cleanupError } = await this.supabase.admin
        .from('lifestyle_plans')
        .delete()
        .eq('id', plan.id)
        .eq('status', 'draft');
      if (cleanupError) {
        this.logger.error(
          `Failed to clean up lifestyle plan ${plan.id} after goal creation failed: ${cleanupError.message}`,
        );
      }
      throw error;
    }
    return { ...plan, goals: insertedGoals };
  }

  async updatePlan(user: AuthUser, id: string, body: UpdateLifestylePlanInput) {
    this.requireVerifiedDoctor(user);
    const { data: existing, error: existingError } = await this.supabase.admin
      .from('lifestyle_plans')
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();
    if (existingError)
      this.failDatabase(
        'Failed to load lifestyle plan for update',
        existingError,
      );

    if (!existing) throw new NotFoundException('Lifestyle plan not found');
    if (existing.doctor_id !== user.id)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    if (existing.status !== 'draft') {
      throw new BadRequestException(
        'Only draft lifestyle plans can be edited in place. Create a new version to update an active plan.',
      );
    }

    const patch: Record<string, any> = { updated_at: new Date().toISOString() };
    if (body.title !== undefined) patch.title = body.title.trim();
    if (body.conditionTemplate !== undefined)
      patch.condition_template = body.conditionTemplate;
    if (body.dietType !== undefined) patch.diet_type = body.dietType;
    if (body.nutritionPlan !== undefined)
      patch.nutrition_plan = body.nutritionPlan;
    if (body.activityPlan !== undefined)
      patch.activity_plan = body.activityPlan;
    if (body.sleepPlan !== undefined) patch.sleep_plan = body.sleepPlan;
    if (body.stressPlan !== undefined) patch.stress_plan = body.stressPlan;
    if (body.monitoringRequirements !== undefined) {
      patch.monitoring_requirements = body.monitoringRequirements;
    }
    if (body.followUpDate !== undefined)
      patch.follow_up_date = body.followUpDate || null;
    if (body.followUpNotes !== undefined)
      patch.follow_up_notes = body.followUpNotes;
    if (body.doctorNotes !== undefined) patch.doctor_notes = body.doctorNotes;

    const { data: updated, error } = await this.supabase.admin
      .from('lifestyle_plans')
      .update(patch)
      .eq('id', id)
      .eq('status', 'draft')
      .select()
      .maybeSingle();

    if (error) this.failDatabase('Failed to update lifestyle plan', error);
    if (!updated) {
      throw new BadRequestException(
        'This lifestyle plan changed and can no longer be edited. Refresh and try again.',
      );
    }

    if (body.goals === undefined) return updated;
    try {
      const goals = await this.replaceGoals(
        id,
        existing.patient_id,
        body.goals,
      );
      return { ...updated, goals };
    } catch (goalError) {
      // Restore the draft fields when goal persistence fails so an unsuccessful
      // update does not leave a partially applied plan edit behind.
      const restore: Record<string, any> = { updated_at: existing.updated_at };
      for (const key of Object.keys(patch)) {
        if (key !== 'updated_at') restore[key] = existing[key];
      }
      const { error: restoreError } = await this.supabase.admin
        .from('lifestyle_plans')
        .update(restore)
        .eq('id', id)
        .eq('status', 'draft')
        .eq('updated_at', updated.updated_at);
      if (restoreError) {
        this.logger.error(
          `Failed to restore lifestyle plan ${id} after goal update failure: ${restoreError.message}`,
        );
      }
      throw goalError;
    }
  }

  async publishPlan(user: AuthUser, id: string) {
    this.requireVerifiedDoctor(user);
    const { data: existing, error: existingError } = await this.supabase.admin
      .from('lifestyle_plans')
      .select('*')
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();
    if (existingError)
      this.failDatabase(
        'Failed to load lifestyle plan for publishing',
        existingError,
      );

    if (!existing) throw new NotFoundException('Lifestyle plan not found');
    if (existing.doctor_id !== user.id)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    if (existing.status !== 'draft') {
      throw new BadRequestException(
        existing.status === 'active'
          ? 'Lifestyle plan is already published.'
          : `Cannot publish a lifestyle plan in status "${existing.status}". Create a new draft version instead.`,
      );
    }
    const hasPlanContent = Boolean(
      existing.title?.trim() &&
      (Object.keys(existing.nutrition_plan || {}).length ||
        Object.keys(existing.activity_plan || {}).length ||
        Object.keys(existing.sleep_plan || {}).length ||
        Object.keys(existing.stress_plan || {}).length ||
        existing.monitoring_requirements ||
        existing.follow_up_date ||
        existing.follow_up_notes),
    );
    const { count: goalCount, error: goalCountError } =
      await this.supabase.admin
        .from('wellness_goals')
        .select('id', { count: 'exact', head: true })
        .eq('lifestyle_plan_id', id)
        .eq('is_active', true);
    if (goalCountError)
      this.failDatabase(
        'Failed to validate lifestyle plan goals before publishing',
        goalCountError,
      );
    if (!hasPlanContent && (goalCount || 0) === 0) {
      throw new BadRequestException(
        'Add a care plan or at least one patient goal before publishing.',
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
      .eq('status', 'draft')
      .select()
      .single();

    if (error) this.failDatabase('Failed to publish lifestyle plan', error);
    if (!updated) {
      throw new BadRequestException(
        'This lifestyle plan changed before it could be published. Refresh and try again.',
      );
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
        this.logger.warn(
          `Failed to notify patient of lifestyle plan ${id}: ${err?.message}`,
        ),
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
      throw new ForbiddenException(
        'Only the assigned patient can log goal completion.',
      );
    }

    const { data: goal, error: goalError } = await this.supabase.admin
      .from('wellness_goals')
      .select('id, lifestyle_plan_id, patient_id, start_date, end_date')
      .eq('id', goalId)
      .eq('lifestyle_plan_id', planId)
      .eq('is_active', true)
      .maybeSingle();
    if (goalError) this.failDatabase('Failed to load wellness goal', goalError);

    if (!goal) throw new NotFoundException('Wellness goal not found');
    if (goal.patient_id !== user.id)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data: plan, error: planError } = await this.supabase.admin
      .from('lifestyle_plans')
      .select('status, patient_id')
      .eq('id', planId)
      .is('deleted_at', null)
      .maybeSingle();
    if (planError)
      this.failDatabase('Failed to verify active lifestyle plan', planError);
    if (!plan || plan.patient_id !== user.id || plan.status !== 'active') {
      throw new BadRequestException(
        'Goal progress can only be logged for an active lifestyle plan.',
      );
    }

    const today = this.localDate(user.profile.timezone);
    const logDate = body.logDate || today;
    const parsedLogDate = /^\d{4}-\d{2}-\d{2}$/.test(logDate)
      ? new Date(`${logDate}T00:00:00Z`)
      : null;
    if (
      !parsedLogDate ||
      parsedLogDate.toISOString().slice(0, 10) !== logDate
    ) {
      throw new BadRequestException(
        'Goal progress date must be a valid date in YYYY-MM-DD format.',
      );
    }
    if (logDate > today) {
      throw new BadRequestException(
        'Goal progress cannot be logged for a future date.',
      );
    }
    if (
      logDate < goal.start_date ||
      (goal.end_date && logDate > goal.end_date)
    ) {
      throw new BadRequestException(
        'Goal progress must be logged within the goal dates.',
      );
    }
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
      throw new BadRequestException(
        error?.message || 'Unable to save goal progress',
      );
    }
    return data;
  }

  private async replaceGoals(
    planId: string,
    patientId: string,
    goals?: WellnessGoalInput[],
  ) {
    if (!goals) return [];
    const valid = goals.filter((g) => (g.title || '').trim().length > 0);
    for (const goal of valid) {
      if (goal.startDate && goal.endDate && goal.endDate < goal.startDate) {
        throw new BadRequestException(
          'A wellness goal end date must be on or after its start date.',
        );
      }
    }
    const { data: oldGoals, error: readError } = await this.supabase.admin
      .from('wellness_goals')
      .select('id')
      .eq('lifestyle_plan_id', planId);
    if (readError)
      this.failDatabase('Failed to load existing wellness goals', readError);
    if (valid.length === 0) {
      if (oldGoals?.length) {
        const { error } = await this.supabase.admin
          .from('wellness_goals')
          .delete()
          .in(
            'id',
            oldGoals.map((goal) => goal.id),
          );
        if (error) this.failDatabase('Failed to remove wellness goals', error);
      }
      return [];
    }

    const rows = valid.map((g) => ({
      lifestyle_plan_id: planId,
      patient_id: patientId,
      title: g.title.trim(),
      description: g.description?.trim() || null,
      category: g.category || 'habit',
      frequency: g.frequency || 'daily',
      target_value: g.targetValue?.trim() || null,
      start_date: g.startDate || this.localDate(),
      end_date: g.endDate || null,
      is_active: true,
    }));

    const { data, error } = await this.supabase.admin
      .from('wellness_goals')
      .insert(rows)
      .select();

    if (error) {
      this.failDatabase(
        `Failed to insert wellness goals for plan ${planId}`,
        error,
      );
    }
    if (!data)
      this.failDatabase(
        `Wellness goals were not returned after insert for plan ${planId}`,
      );

    if (oldGoals?.length) {
      const { error: deleteError } = await this.supabase.admin
        .from('wellness_goals')
        .delete()
        .in(
          'id',
          oldGoals.map((goal) => goal.id),
        );
      if (deleteError) {
        const newIds = data.map((goal) => goal.id);
        const { error: rollbackError } = await this.supabase.admin
          .from('wellness_goals')
          .delete()
          .in('id', newIds);
        if (rollbackError) {
          this.logger.error(
            `Failed to roll back replacement goals for plan ${planId}: ${rollbackError.message}`,
          );
        }
        this.failDatabase(
          `Failed to replace wellness goals for plan ${planId}`,
          deleteError,
        );
      }
    }
    return data;
  }
}
