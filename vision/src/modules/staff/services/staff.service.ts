import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { EmailService } from '@/core/email/email.service';
import { NotificationsService } from '@/modules/notifications/services/notifications.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { AuthUser } from '@/core/decorators/current-user.decorator';
import { ERROR_MESSAGES } from '@/core/constants/errors.constant';
import {
  CreateStaffDto,
  CreateStaffRoleDto,
  CreateStaffTaskDto,
  GenerateStaffPayrollDto,
  InviteStaffDto,
  MarkAttendanceDto,
  RequestAttendanceCorrectionDto,
  StaffCreateAppointmentDto,
  StaffUpdateAppointmentDto,
  UpdateMembershipDto,
  UpdateStaffDto,
  UpdateStaffPayrollDto,
  UpdateStaffTaskDto,
} from '@/modules/staff/staff.dto';
import {
  defaultPermissionsForRole,
  flattenPermissionsMap,
  hasModulePermission,
  sanitizePermissionsMap,
  STAFF_ROLE_PERMISSIONS,
  SYSTEM_ROLE_TEMPLATES,
  type PermissionsMap,
  type RbacAction,
  type RbacModule,
  type StaffLifecycleStatus,
  type StaffRoleKey,
} from '@/modules/staff/staff-rbac';

export { STAFF_ROLE_PERMISSIONS, type StaffRoleKey };

const STAFF_BASE_FIELDS =
  'id, doctor_id, name, email, role, shift, phone, status, joined_on, created_at, updated_at';

const STAFF_SELECT_FIELDS =
  'id, doctor_id, staff_user_id, employee_code, name, email, role, role_key, department, employment_type, reporting_manager, shift, working_days, work_start_time, work_end_time, break_minutes, weekly_off_day, weekly_hours, annual_leave_quota, phone, status, lifecycle_status, deactivated_at, deactivation_reason, joined_on, notes, created_at, updated_at';

const TERMINATING_LIFECYCLE_STATUSES: StaffLifecycleStatus[] = [
  'Suspended',
  'Resigned',
  'Terminated',
  'Deactivated',
];

function isMissingSchemaError(
  error: { code?: string; message?: string } | null,
) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === '42P01' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

@Injectable()
export class StaffService {
  private readonly logger = new Logger(StaffService.name);
  constructor(
    private readonly supabase: SupabaseService,
    private readonly emails: EmailService,
    private readonly notifications?: NotificationsService,
  ) {}

  private requireDoctor(user: AuthUser) {
    if (user.profile.role !== ProfileRole.DOCTOR) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
  }

  private requireStaff(user: AuthUser) {
    if (user.profile.role !== ProfileRole.STAFF) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
  }

  private requireVerifiedDoctor(user: AuthUser) {
    this.requireDoctor(user);
    if (
      !user.profile.kyc_verified ||
      (user.profile.status && user.profile.status !== 'Active')
    ) {
      throw new ForbiddenException(
        'Only an active, verified doctor can manage staff access.',
      );
    }
  }

  private cleanEmail(email: string) {
    return email.trim().toLowerCase();
  }

  private inferRoleKey(
    roleTitle: string,
    explicit?: StaffRoleKey,
  ): StaffRoleKey {
    if (explicit) return explicit;
    const normalized = (roleTitle || '').toLowerCase();
    if (normalized.includes('manager')) return 'clinic_manager';
    if (normalized.includes('nurse')) return 'nurse';
    if (normalized.includes('bill') || normalized.includes('account'))
      return 'billing';
    if (normalized.includes('coord')) return 'patient_coordinator';
    if (normalized.includes('recept') || normalized.includes('front'))
      return 'receptionist';
    return 'clinic_assistant';
  }

  private async resolvePermissionsForRole(
    doctorId: string,
    roleKey: StaffRoleKey,
    roleId?: string,
    overrideMap?: PermissionsMap,
  ): Promise<{
    permissionsMap: PermissionsMap;
    legacyPermissions: string[];
    roleName: string;
  }> {
    if (overrideMap && Object.keys(overrideMap).length > 0) {
      const cleaned = sanitizePermissionsMap(overrideMap);
      return {
        permissionsMap: cleaned,
        legacyPermissions: flattenPermissionsMap(cleaned),
        roleName:
          roleKey === 'custom'
            ? 'Custom Role'
            : SYSTEM_ROLE_TEMPLATES[roleKey]?.name || roleKey,
      };
    }

    if (roleId) {
      const { data: roleRow } = await this.supabase.admin
        .from('staff_roles')
        .select('name, permissions_map, doctor_id')
        .eq('id', roleId)
        .maybeSingle();
      if (roleRow && (!roleRow.doctor_id || roleRow.doctor_id === doctorId)) {
        const cleaned = sanitizePermissionsMap(roleRow.permissions_map);
        return {
          permissionsMap: cleaned,
          legacyPermissions: flattenPermissionsMap(cleaned),
          roleName: roleRow.name,
        };
      }
    }

    const baseMap = defaultPermissionsForRole(roleKey);
    const cleaned = sanitizePermissionsMap(baseMap);
    return {
      permissionsMap: cleaned,
      legacyPermissions: flattenPermissionsMap(cleaned),
      roleName:
        roleKey === 'custom'
          ? 'Custom Role'
          : SYSTEM_ROLE_TEMPLATES[roleKey]?.name || roleKey,
    };
  }

  private clientBaseUrl() {
    return (
      process.env.CLIENT_URL ||
      process.env.FRONTEND_URL ||
      'http://localhost:3000'
    ).replace(/\/$/, '');
  }

  private invitationLink(token: string) {
    return `${this.clientBaseUrl()}/staff-invitation?token=${encodeURIComponent(token)}`;
  }

  private parseTimeMinutes(hhmm?: string | null): number | null {
    if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  private computeHoursWorked(
    start?: string | null,
    end?: string | null,
    breakMinutes = 0,
    fallback = 0,
  ): number {
    const s = this.parseTimeMinutes(start);
    const e = this.parseTimeMinutes(end);
    if (s === null || e === null || e <= s) return fallback;
    const netMinutes = Math.max(0, e - s - Math.max(0, breakMinutes));
    return Math.round((netMinutes / 60) * 100) / 100;
  }

  private computeWeeklyHours(
    workingDays?: string[],
    start = '09:00',
    end = '17:00',
    breakMinutes = 30,
    explicit?: number,
  ): number {
    if (
      explicit !== undefined &&
      explicit !== null &&
      !Number.isNaN(explicit)
    ) {
      return Math.round(Number(explicit) * 100) / 100;
    }
    const daily = this.computeHoursWorked(start, end, breakMinutes, 7.5);
    const dayCount =
      Array.isArray(workingDays) && workingDays.length > 0
        ? workingDays.length
        : 6;
    return Math.round(daily * dayCount * 100) / 100;
  }

  private inclusiveDays(fromDate: string, toDate: string): number {
    const start = new Date(`${fromDate}T00:00:00Z`).getTime();
    const end = new Date(`${toDate}T00:00:00Z`).getTime();
    return Math.max(1, Math.round((end - start) / 86400000) + 1);
  }

  private escapeHtml(value: string) {
    return value.replace(
      /[&<>"']/g,
      (character) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[character] || character,
    );
  }

  private async notifyUserSafe(
    userId: string | null | undefined,
    type: string,
    title: string,
    message: string,
    path = '/staff-dashboard',
  ) {
    if (!userId || !this.notifications) return;
    try {
      await this.notifications.create(userId, {
        type,
        title,
        message,
        category: 'general',
        sensitivity: 'low',
        data: { path },
      });
    } catch (err: any) {
      this.logger.debug(
        `Notification dispatch skipped for ${userId}: ${err?.message}`,
      );
    }
  }

  private async revokeAuthSessionsIfNoActiveMembership(
    staffUserId: string | null | undefined,
  ) {
    if (!staffUserId) return;
    try {
      const { count } = await this.supabase.admin
        .from('doctor_staff_memberships')
        .select('id', { count: 'exact', head: true })
        .eq('staff_user_id', staffUserId)
        .eq('status', 'active');

      if (!count || count === 0) {
        const authAdmin: any = this.supabase.admin.auth.admin;
        if (typeof authAdmin.signOut === 'function') {
          await authAdmin.signOut(staffUserId, 'global').catch(() => {});
        }
      }
    } catch (err: any) {
      this.logger.warn(
        `Unable to run session revocation check for ${staffUserId}: ${err?.message}`,
      );
    }
  }

  private async writeActivity(
    doctorId: string,
    actorUserId: string,
    action: string,
    values: {
      membershipId?: string;
      invitationId?: string;
      targetType?: string;
      targetId?: string;
      result?: 'success' | 'denied' | 'failed';
      safeDetails?: Record<string, unknown>;
    } = {},
  ) {
    const payload = {
      doctor_id: doctorId,
      actor_user_id: actorUserId,
      membership_id: values.membershipId || null,
      invitation_id: values.invitationId || null,
      action,
      target_type: values.targetType || null,
      target_id: values.targetId || null,
      result: values.result || 'success',
      safe_details: values.safeDetails || {},
    };
    const { error } = await this.supabase.admin
      .from('doctor_staff_activity')
      .insert(payload);

    if (error && isMissingSchemaError(error)) {
      await this.supabase.admin.from('doctor_staff_activity').insert({
        doctor_id: doctorId,
        actor_user_id: actorUserId,
        membership_id: values.membershipId || null,
        invitation_id: values.invitationId || null,
        action,
        safe_details: values.safeDetails || {},
      });
      return;
    }
    if (error) {
      this.logger.error(
        `Unable to record staff activity ${action} for doctor ${doctorId}: ${error.message}`,
      );
    }
  }

  /**
   * Verifies that the caller is an active `staff` user for `doctorId` AND holds
   * the specific `(module, action)` permission inside their membership.
   */
  private async requireStaffPermission(
    user: AuthUser,
    doctorId: string,
    module: RbacModule,
    action: RbacAction,
  ): Promise<any> {
    this.requireStaff(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .select('id, role_key, role_name, permissions, permissions_map, status')
      .eq('doctor_id', doctorId)
      .eq('staff_user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (error && isMissingSchemaError(error)) {
      const legacy = await this.supabase.admin
        .from('doctor_staff_memberships')
        .select('id, role_key, permissions, status')
        .eq('doctor_id', doctorId)
        .eq('staff_user_id', user.id)
        .eq('status', 'active')
        .maybeSingle();
      if (legacy.error) {
        throw new InternalServerErrorException(
          'Unable to verify clinic access. Please retry.',
        );
      }
      if (
        !legacy.data ||
        !hasModulePermission(undefined, legacy.data.permissions, module, action)
      ) {
        await this.writeActivity(
          doctorId,
          user.id,
          'unauthorized_access_attempt',
          {
            targetType: module,
            result: 'denied',
            safeDetails: { module, action },
          },
        );
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
      }
      return legacy.data;
    }

    if (error) {
      throw new InternalServerErrorException(
        'Unable to verify clinic access. Please retry.',
      );
    }

    if (
      !data ||
      !hasModulePermission(
        data.permissions_map as PermissionsMap,
        data.permissions,
        module,
        action,
      )
    ) {
      await this.writeActivity(
        doctorId,
        user.id,
        'unauthorized_access_attempt',
        {
          membershipId: data?.id,
          targetType: module,
          result: 'denied',
          safeDetails: { module, action },
        },
      );
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    return data;
  }

  // ── Roles & 14x8 RBAC Matrix ────────────────────────────────

  async listRoles(user: AuthUser) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('staff_roles')
      .select('*')
      .or(`doctor_id.is.null,doctor_id.eq.${user.id}`)
      .order('is_system', { ascending: false })
      .order('name', { ascending: true });

    if (error && isMissingSchemaError(error)) {
      return Object.values(SYSTEM_ROLE_TEMPLATES).map((tpl) => ({
        id: tpl.slug,
        slug: tpl.slug,
        name: tpl.name,
        description: tpl.description,
        is_system: true,
        permissions_map: tpl.permissionsMap,
        data_scope: tpl.dataScope,
        restrictions: tpl.restrictions,
      }));
    }
    if (error) {
      throw new InternalServerErrorException('Unable to load staff roles.');
    }
    return data || [];
  }

  async createCustomRole(user: AuthUser, body: CreateStaffRoleDto) {
    this.requireVerifiedDoctor(user);
    const slug = body.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48);
    if (!slug) {
      throw new BadRequestException('Provide a valid role name.');
    }
    const cleanedMap = sanitizePermissionsMap(body.permissionsMap);

    const { data, error } = await this.supabase.admin
      .from('staff_roles')
      .insert({
        doctor_id: user.id,
        slug,
        name: body.name.trim(),
        description: body.description?.trim() || '',
        is_system: false,
        permissions_map: cleanedMap,
        data_scope: 'custom_doctor_defined',
        restrictions: body.restrictions || [
          'Explicit least-privilege custom role scoped to this clinic',
        ],
      })
      .select('*')
      .single();

    if (error?.code === '23505') {
      throw new ConflictException(
        'A custom role with that name already exists.',
      );
    }
    if (error || !data) {
      throw new InternalServerErrorException('Unable to create custom role.');
    }
    await this.writeActivity(user.id, user.id, 'custom_role_created', {
      targetType: 'staff_role',
      targetId: data.id,
      safeDetails: { name: data.name },
    });
    return data;
  }

  async updateCustomRole(
    user: AuthUser,
    id: string,
    body: Partial<CreateStaffRoleDto>,
  ) {
    this.requireVerifiedDoctor(user);
    const { data: existing } = await this.supabase.admin
      .from('staff_roles')
      .select('*')
      .eq('id', id)
      .eq('doctor_id', user.id)
      .eq('is_system', false)
      .maybeSingle();
    if (!existing) throw new NotFoundException('Custom role not found.');

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.name !== undefined) patch.name = body.name.trim();
    if (body.description !== undefined)
      patch.description = body.description.trim();
    if (body.permissionsMap !== undefined) {
      patch.permissions_map = sanitizePermissionsMap(body.permissionsMap);
    }
    if (body.restrictions !== undefined) patch.restrictions = body.restrictions;

    const { data, error } = await this.supabase.admin
      .from('staff_roles')
      .update(patch)
      .eq('id', id)
      .eq('doctor_id', user.id)
      .select('*')
      .single();
    if (error || !data) {
      throw new InternalServerErrorException('Unable to update custom role.');
    }

    // Propagate updated custom permissions cleanly to linked memberships
    if (body.permissionsMap !== undefined) {
      const cleaned = sanitizePermissionsMap(body.permissionsMap);
      await this.supabase.admin
        .from('doctor_staff_memberships')
        .update({
          role_name: data.name,
          permissions_map: cleaned,
          permissions: flattenPermissionsMap(cleaned),
          updated_at: new Date().toISOString(),
        })
        .eq('doctor_id', user.id)
        .eq('role_id', id);
    }

    await this.writeActivity(user.id, user.id, 'custom_role_updated', {
      targetType: 'staff_role',
      targetId: id,
      safeDetails: { name: data.name },
    });
    return data;
  }

  async deleteCustomRole(user: AuthUser, id: string) {
    this.requireVerifiedDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('staff_roles')
      .delete()
      .eq('id', id)
      .eq('doctor_id', user.id)
      .eq('is_system', false)
      .select('id')
      .maybeSingle();
    if (error || !data) {
      throw new NotFoundException('Custom role not found or is a system role.');
    }
    return { id, deleted: true };
  }

  // ── Directory & Staff Profile ───────────────────────────────

  async list(user: AuthUser): Promise<any[]> {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('staff_members')
      .select(STAFF_SELECT_FIELDS)
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: true });
    if (error && isMissingSchemaError(error)) {
      const fallback = await this.supabase.admin
        .from('staff_members')
        .select(STAFF_BASE_FIELDS)
        .eq('doctor_id', user.id)
        .order('created_at', { ascending: true });
      if (!fallback.error) return fallback.data || [];
    }
    if (error) {
      this.logger.error(
        `Failed to list staff_members: ${error.code} ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to load staff records. Please retry.',
      );
    }
    return data || [];
  }

  async create(user: AuthUser, body: CreateStaffDto) {
    this.requireDoctor(user);
    if (user.profile.status && user.profile.status !== 'Active') {
      throw new ForbiddenException(
        'Suspended doctor accounts cannot onboard staff.',
      );
    }

    const email = this.cleanEmail(body.email);
    const roleKey = this.inferRoleKey(body.role, body.roleKey);

    const { data: existingProfile, error: profileErr } =
      await this.supabase.admin
        .from('profiles')
        .select('id, role')
        .ilike('email', email)
        .maybeSingle();
    if (profileErr) {
      throw new InternalServerErrorException(
        'Unable to verify email eligibility. Please retry.',
      );
    }
    if (existingProfile && existingProfile.role !== ProfileRole.STAFF) {
      throw new ConflictException(
        'This email already belongs to another HealNari account type. Use a dedicated work email for clinic staff.',
      );
    }

    const { count: existingCount } = await this.supabase.admin
      .from('staff_members')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', user.id);

    const empCode =
      body.employeeCode?.trim() ||
      `HN-${String((existingCount || 0) + 1).padStart(3, '0')}`;
    const workingDays =
      Array.isArray(body.workingDays) && body.workingDays.length > 0
        ? body.workingDays
        : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const workStartTime = body.workStartTime || '09:00';
    const workEndTime = body.workEndTime || '17:00';
    const breakMinutes = Number(body.breakMinutes ?? 30);
    const weeklyHours = this.computeWeeklyHours(
      workingDays,
      workStartTime,
      workEndTime,
      breakMinutes,
      body.weeklyHours,
    );

    const wantsInvite = body.onboardingAction !== 'draft';
    const lifecycleStatus: StaffLifecycleStatus = wantsInvite
      ? 'Invited'
      : 'Draft';

    let { data, error } = await this.supabase.admin
      .from('staff_members')
      .insert({
        doctor_id: user.id,
        staff_user_id: existingProfile?.id || null,
        employee_code: empCode,
        name: body.name.trim(),
        email,
        role: body.role.trim(),
        role_key: roleKey,
        department: body.department?.trim() || 'Clinical Support',
        employment_type: body.employmentType || 'Full-Time',
        reporting_manager:
          body.reportingManager?.trim() || user.profile.full_name || null,
        shift: body.shift.trim(),
        working_days: workingDays,
        work_start_time: workStartTime,
        work_end_time: workEndTime,
        break_minutes: breakMinutes,
        weekly_off_day: body.weeklyOffDay || 'Sun',
        weekly_hours: weeklyHours,
        annual_leave_quota:
          body.annualLeaveQuota !== undefined
            ? Number(body.annualLeaveQuota)
            : 18,
        joined_on: body.joiningDate || undefined,
        phone: body.phone?.trim() || null,
        status: wantsInvite ? 'On Duty' : 'Off Duty',
        lifecycle_status: lifecycleStatus,
        notes: body.notes?.trim() || null,
      })
      .select(STAFF_SELECT_FIELDS)
      .maybeSingle();

    if (error && isMissingSchemaError(error)) {
      const fallbackInsert = await this.supabase.admin
        .from('staff_members')
        .insert({
          doctor_id: user.id,
          name: body.name.trim(),
          email,
          role: body.role.trim(),
          shift: body.shift.trim(),
          phone: body.phone?.trim() || null,
        })
        .select(STAFF_BASE_FIELDS)
        .maybeSingle();
      data = fallbackInsert.data as any;
      error = fallbackInsert.error;
    }

    if (error?.code === '23505') {
      throw new ConflictException(
        'This email is already on your clinic staff list.',
      );
    }
    if (error || !data) {
      this.logger.error(
        `Failed to create staff_members row: ${error?.code} ${error?.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to create staff member. Please retry.',
      );
    }

    let invitation: any = null;
    let invitationWarning: string | null = null;

    if (wantsInvite) {
      if (
        !user.profile.kyc_verified ||
        (user.profile.status && user.profile.status !== 'Active')
      ) {
        invitationWarning =
          'Staff profile saved, but your doctor verification must be active to send login invitations.';
      } else {
        try {
          invitation = await this.createInvitationInternal(user, {
            name: data.name,
            email,
            phone: data.phone || undefined,
            designation: data.role,
            roleKey,
            roleId: body.roleId,
            roleName: body.roleName,
            permissionsMap: body.permissionsMap,
            employmentMeta: {
              department: body.department || 'Clinical Support',
              employmentType: body.employmentType || 'Full-Time',
              employeeCode: empCode,
              reportingManager:
                body.reportingManager || user.profile.full_name || null,
              shift: body.shift,
              workingDays,
              workStartTime,
              workEndTime,
              breakMinutes,
              weeklyOffDay: body.weeklyOffDay || 'Sun',
              annualLeaveQuota: body.annualLeaveQuota ?? 18,
              staffId: data.id,
            },
          });
        } catch (err: any) {
          invitationWarning =
            err?.message ||
            'Staff profile saved, but invitation email could not be sent.';
        }
      }
    }

    await this.writeActivity(user.id, user.id, 'roster_member_added', {
      invitationId: invitation?.id,
      targetType: 'staff_member',
      targetId: data.id,
      safeDetails: {
        role: body.role.trim(),
        roleKey,
        lifecycleStatus,
        invitationSent: Boolean(invitation),
      },
    });

    return {
      ...data,
      invitationSent: Boolean(invitation),
      invitationWarning,
    };
  }

  async sendInvitationForRosterStaff(user: AuthUser, id: string) {
    this.requireVerifiedDoctor(user);
    const staff = await this.ownStaff(user, id);
    if (!staff.email) {
      throw new BadRequestException(
        'Work email is required before sending an invitation.',
      );
    }
    const roleKey = this.inferRoleKey(staff.role, staff.role_key);
    const invitation = await this.createInvitationInternal(user, {
      name: staff.name,
      email: staff.email,
      phone: staff.phone || undefined,
      designation: staff.role,
      roleKey,
      employmentMeta: {
        department: staff.department,
        employmentType: staff.employment_type,
        employeeCode: staff.employee_code,
        reportingManager: staff.reporting_manager,
        shift: staff.shift,
        workingDays: staff.working_days,
        workStartTime: staff.work_start_time,
        workEndTime: staff.work_end_time,
        breakMinutes: staff.break_minutes,
        weeklyOffDay: staff.weekly_off_day,
        annualLeaveQuota: staff.annual_leave_quota,
        staffId: staff.id,
      },
    });

    await this.supabase.admin
      .from('staff_members')
      .update({
        lifecycle_status: 'Invited',
        updated_at: new Date().toISOString(),
      })
      .eq('id', staff.id)
      .eq('doctor_id', user.id);

    return invitation;
  }

  private async ownStaff(user: AuthUser, id: string) {
    const { data: staff, error } = await this.supabase.admin
      .from('staff_members')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Unable to verify staff ownership. Please retry.',
      );
    }
    if (!staff) throw new NotFoundException(ERROR_MESSAGES.STAFF_NOT_FOUND);
    if (staff.doctor_id !== user.id) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
    return staff;
  }

  async update(user: AuthUser, id: string, body: UpdateStaffDto) {
    this.requireDoctor(user);
    const existingStaff = await this.ownStaff(user, id);

    if (
      body.email &&
      existingStaff.email &&
      this.cleanEmail(body.email) !== this.cleanEmail(existingStaff.email)
    ) {
      const { data: linkedMembership } = await this.supabase.admin
        .from('doctor_staff_memberships')
        .select('id')
        .eq('doctor_id', user.id)
        .ilike('staff_email', existingStaff.email)
        .maybeSingle();
      if (linkedMembership) {
        throw new ConflictException(
          'This staff account is linked to its invitation email. Revoke the membership and invite the new email address.',
        );
      }
    }

    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name.trim();
    if (body.email !== undefined) patch.email = this.cleanEmail(body.email);
    if (body.role !== undefined) patch.role = body.role.trim();
    if (body.roleKey !== undefined) patch.role_key = body.roleKey;
    if (body.shift !== undefined) patch.shift = body.shift.trim();
    if (body.phone !== undefined) patch.phone = body.phone.trim() || null;
    if (body.status !== undefined) patch.status = body.status;
    if (body.employeeCode !== undefined)
      patch.employee_code = body.employeeCode.trim() || null;
    if (body.department !== undefined)
      patch.department = body.department.trim();
    if (body.employmentType !== undefined)
      patch.employment_type = body.employmentType;
    if (body.reportingManager !== undefined)
      patch.reporting_manager = body.reportingManager.trim() || null;
    if (body.workingDays !== undefined) patch.working_days = body.workingDays;
    if (body.workStartTime !== undefined)
      patch.work_start_time = body.workStartTime;
    if (body.workEndTime !== undefined) patch.work_end_time = body.workEndTime;
    if (body.breakMinutes !== undefined)
      patch.break_minutes = Number(body.breakMinutes);
    if (body.weeklyOffDay !== undefined)
      patch.weekly_off_day = body.weeklyOffDay;

    if (
      body.weeklyHours !== undefined ||
      body.workingDays !== undefined ||
      body.workStartTime !== undefined ||
      body.workEndTime !== undefined ||
      body.breakMinutes !== undefined
    ) {
      patch.weekly_hours = this.computeWeeklyHours(
        body.workingDays ?? existingStaff.working_days,
        body.workStartTime ?? existingStaff.work_start_time,
        body.workEndTime ?? existingStaff.work_end_time,
        body.breakMinutes ?? existingStaff.break_minutes ?? 30,
        body.weeklyHours,
      );
    }

    if (body.annualLeaveQuota !== undefined)
      patch.annual_leave_quota = Number(body.annualLeaveQuota);
    if (body.joiningDate !== undefined) patch.joined_on = body.joiningDate;
    if (body.notes !== undefined) patch.notes = body.notes.trim() || null;
    if (body.salaryType !== undefined) patch.salary_type = body.salaryType;
    if (body.baseSalary !== undefined)
      patch.base_salary = Number(body.baseSalary);
    if (body.allowances !== undefined)
      patch.allowances = Number(body.allowances);
    if (body.defaultDeductions !== undefined)
      patch.default_deductions = Number(body.defaultDeductions);
    if (body.salaryCurrency !== undefined)
      patch.salary_currency = body.salaryCurrency;
    if (body.payDay !== undefined) patch.pay_day = Number(body.payDay);
    if (body.bankAccountHolder !== undefined)
      patch.bank_account_holder = body.bankAccountHolder.trim() || null;
    if (body.bankName !== undefined)
      patch.bank_name = body.bankName.trim() || null;
    if (body.bankAccountLast4 !== undefined)
      patch.bank_account_last4 = body.bankAccountLast4.trim() || null;
    if (body.bankIfsc !== undefined)
      patch.bank_ifsc = body.bankIfsc.trim().toUpperCase() || null;
    if (body.upiId !== undefined) patch.upi_id = body.upiId.trim() || null;

    if (body.lifecycleStatus !== undefined) {
      patch.lifecycle_status = body.lifecycleStatus;
      if (TERMINATING_LIFECYCLE_STATUSES.includes(body.lifecycleStatus)) {
        patch.status = 'Off Duty';
        patch.deactivated_at = new Date().toISOString();
        patch.deactivation_reason = body.deactivationReason?.trim() || null;
      } else if (body.lifecycleStatus === 'Active') {
        patch.status = 'On Duty';
        patch.deactivated_at = null;
        patch.deactivation_reason = null;
      }
    }

    const { data, error } = await this.supabase.admin
      .from('staff_members')
      .update(patch)
      .eq('id', id)
      .eq('doctor_id', user.id)
      .select('*')
      .maybeSingle();

    if (error?.code === '23505') {
      throw new ConflictException(
        'This email is already on your clinic staff list.',
      );
    }
    if (error || !data) {
      throw new InternalServerErrorException(
        'Unable to update staff member. Please retry.',
      );
    }

    // Sync membership role/permissions/revocation + session sign-out
    const shiftChanged =
      body.shift !== undefined ||
      body.workingDays !== undefined ||
      body.workStartTime !== undefined ||
      body.workEndTime !== undefined;

    if (existingStaff.staff_user_id) {
      const mPatch: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      let syncMembership = false;

      if (body.role !== undefined) {
        mPatch.designation = body.role.trim();
        syncMembership = true;
      }
      if (body.roleKey !== undefined || body.permissionsMap !== undefined) {
        const nextRole = body.roleKey || existingStaff.role_key || 'custom';
        const resolved = await this.resolvePermissionsForRole(
          user.id,
          nextRole,
          body.roleId,
          body.permissionsMap,
        );
        mPatch.role_key = nextRole;
        mPatch.role_id = body.roleId || null;
        mPatch.role_name = body.roleName || resolved.roleName;
        mPatch.permissions_map = resolved.permissionsMap;
        mPatch.permissions = resolved.legacyPermissions;
        syncMembership = true;
      }

      if (body.lifecycleStatus !== undefined) {
        if (TERMINATING_LIFECYCLE_STATUSES.includes(body.lifecycleStatus)) {
          mPatch.status =
            body.lifecycleStatus === 'Suspended' ? 'inactive' : 'revoked';
          mPatch.revoked_at = new Date().toISOString();
          mPatch.revoked_reason =
            body.deactivationReason?.trim() || body.lifecycleStatus;
          syncMembership = true;
        } else if (body.lifecycleStatus === 'Active') {
          mPatch.status = 'active';
          mPatch.revoked_at = null;
          mPatch.revoked_reason = null;
          syncMembership = true;
        }
      } else if (body.status !== undefined) {
        mPatch.status = body.status === 'Off Duty' ? 'inactive' : 'active';
        syncMembership = true;
      }

      if (syncMembership) {
        await this.supabase.admin
          .from('doctor_staff_memberships')
          .update(mPatch)
          .eq('doctor_id', user.id)
          .eq('staff_user_id', existingStaff.staff_user_id);

        if (
          body.lifecycleStatus &&
          TERMINATING_LIFECYCLE_STATUSES.includes(body.lifecycleStatus)
        ) {
          await this.revokeAuthSessionsIfNoActiveMembership(
            existingStaff.staff_user_id,
          );
          await this.notifyUserSafe(
            existingStaff.staff_user_id,
            'staff_access_revoked',
            'Clinic Access Updated',
            `Your clinic access with ${user.profile.full_name || 'your doctor'} was marked ${body.lifecycleStatus}.`,
          );
        } else if (body.lifecycleStatus === 'Active') {
          await this.notifyUserSafe(
            existingStaff.staff_user_id,
            'staff_account_activated',
            'Clinic Access Activated',
            `Your clinic portal access with ${user.profile.full_name || 'your doctor'} is active.`,
          );
        } else if (
          body.roleKey !== undefined ||
          body.permissionsMap !== undefined
        ) {
          await this.notifyUserSafe(
            existingStaff.staff_user_id,
            'staff_role_changed',
            'Clinic Role Updated',
            `Your assigned clinic role with ${user.profile.full_name || 'your doctor'} has been updated.`,
          );
        }
      }

      if (shiftChanged) {
        await this.notifyUserSafe(
          existingStaff.staff_user_id,
          'staff_shift_updated',
          'Shift Schedule Updated',
          `Your working shift for ${user.profile.full_name || 'your clinic'} has been updated to ${data.shift}.`,
          '/staff-dashboard/attendance',
        );
      }
    }

    await this.writeActivity(
      user.id,
      user.id,
      body.lifecycleStatus &&
        TERMINATING_LIFECYCLE_STATUSES.includes(body.lifecycleStatus)
        ? 'staff_lifecycle_deactivated'
        : 'roster_member_updated',
      {
        targetType: 'staff_member',
        targetId: id,
        safeDetails: {
          lifecycleStatus: data.lifecycle_status,
          shiftChanged,
        },
      },
    );
    return data;
  }

  async remove(user: AuthUser, id: string) {
    this.requireDoctor(user);
    const existing = await this.ownStaff(user, id);
    const { data, error } = await this.supabase.admin.rpc(
      'deactivate_doctor_staff_roster_entry',
      { p_doctor_id: user.id, p_roster_staff_id: id, p_actor_user_id: user.id },
    );
    if (error) {
      throw new InternalServerErrorException(
        'Unable to deactivate staff or revoke clinic access. Please retry.',
      );
    }

    await this.supabase.admin
      .from('staff_members')
      .update({
        lifecycle_status: 'Deactivated',
        deactivated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('doctor_id', user.id);

    if (existing.staff_user_id) {
      await this.revokeAuthSessionsIfNoActiveMembership(existing.staff_user_id);
      await this.notifyUserSafe(
        existing.staff_user_id,
        'staff_access_revoked',
        'Clinic Access Revoked',
        `Your access to ${user.profile.full_name || 'clinic'} has been deactivated.`,
      );
      if (existing.email) {
        await this.emails.sendMail({
          to: existing.email,
          subject: `Clinic access update from ${user.profile.full_name || 'HealNari Clinic'}`,
          text: `Your staff access for ${user.profile.full_name || 'this clinic'} has been deactivated.`,
          html: `<p>Your staff portal access for <strong>${this.escapeHtml(user.profile.full_name || 'this clinic')}</strong> has been deactivated.</p>`,
          event: 'doctor_staff_revoked',
          entityType: 'staff_member',
          entityId: id,
        });
      }
    }

    return {
      id,
      status: 'Off Duty',
      lifecycle_status: 'Deactivated',
      revokedMemberships: data || 0,
    };
  }

  // ── Full Staff Profile Detail, Attendance Calendar & Payslips ─

  async detail(user: AuthUser, id: string, month?: string) {
    this.requireDoctor(user);
    const staff = await this.ownStaff(user, id);
    const targetMonth =
      month && /^\d{4}-\d{2}$/.test(month)
        ? month
        : new Date().toISOString().slice(0, 7);
    const [yr, mo] = targetMonth.split('-').map(Number);
    const lastDay = new Date(yr, mo, 0).getDate();
    const fromDate = `${targetMonth}-01`;
    const toDate = `${targetMonth}-${String(lastDay).padStart(2, '0')}`;

    const [
      membershipRes,
      invitesRes,
      attendanceRes,
      leavesRes,
      tasksRes,
      payrollRes,
      activityRes,
    ] = await Promise.all([
      staff.staff_user_id
        ? this.supabase.admin
            .from('doctor_staff_memberships')
            .select(
              'id, staff_user_id, staff_email, designation, role_key, role_id, role_name, permissions, permissions_map, status, joined_on, revoked_at, revoked_reason',
            )
            .eq('doctor_id', user.id)
            .eq('staff_user_id', staff.staff_user_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      staff.email
        ? this.supabase.admin
            .from('doctor_staff_invitations')
            .select(
              'id, email, designation, role_key, role_name, status, expires_at, created_at',
            )
            .eq('doctor_id', user.id)
            .ilike('email', staff.email)
            .order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      this.supabase.admin
        .from('staff_attendance')
        .select('*')
        .eq('doctor_id', user.id)
        .eq('staff_id', id)
        .gte('attendance_date', fromDate)
        .lte('attendance_date', toDate)
        .order('attendance_date', { ascending: true }),
      this.supabase.admin
        .from('leave_requests')
        .select('*')
        .eq('doctor_id', user.id)
        .eq('staff_id', id)
        .order('created_at', { ascending: false }),
      this.supabase.admin
        .from('staff_tasks')
        .select('*')
        .eq('doctor_id', user.id)
        .eq('staff_id', id)
        .order('created_at', { ascending: false }),
      this.supabase.admin
        .from('staff_payroll')
        .select('*')
        .eq('doctor_id', user.id)
        .eq('staff_id', id)
        .order('pay_period', { ascending: false }),
      this.supabase.admin
        .from('doctor_staff_activity')
        .select(
          'id, action, target_type, target_id, result, safe_details, created_at, membership_id',
        )
        .eq('doctor_id', user.id)
        .order('created_at', { ascending: false })
        .limit(60),
    ]);

    const attendance = attendanceRes.data || [];
    const leaves = leavesRes.data || [];
    const payroll =
      payrollRes.error && isMissingSchemaError(payrollRes.error)
        ? []
        : payrollRes.data || [];

    const attendanceSummary = {
      month: targetMonth,
      daysInMonth: lastDay,
      presentDays: attendance.filter((a) => a.status === 'Present').length,
      halfDays: attendance.filter((a) => a.status === 'Half Day').length,
      leaveDays: attendance.filter((a) => a.status === 'On Leave').length,
      absentDays: attendance.filter((a) => a.status === 'Absent').length,
      lateCount: attendance.filter((a) => a.is_late).length,
      earlyCount: attendance.filter((a) => a.is_early_departure).length,
      totalHoursWorked: Number(
        attendance
          .reduce((acc, a) => acc + Number(a.hours_worked || 0), 0)
          .toFixed(2),
      ),
      overtimeHours: Number(
        attendance
          .reduce((acc, a) => acc + Number(a.overtime_hours || 0), 0)
          .toFixed(2),
      ),
    };

    const membershipId = membershipRes.data?.id;
    const activity = (activityRes.data || []).filter(
      (a) =>
        a.target_id === id ||
        (membershipId && a.membership_id === membershipId),
    );

    const approvedLeaveDays = leaves
      .filter((l) => l.status === 'Approved')
      .reduce((acc, l) => acc + Number(l.days_count || 1), 0);

    return {
      staff,
      membership: membershipRes.data || null,
      invitations: invitesRes.data || [],
      attendance,
      attendanceSummary,
      leaves,
      leaveQuota: {
        annual: Number(staff.annual_leave_quota ?? 18),
        used: approvedLeaveDays,
        remaining: Math.max(
          0,
          Number(staff.annual_leave_quota ?? 18) - approvedLeaveDays,
        ),
      },
      tasks:
        tasksRes.error && isMissingSchemaError(tasksRes.error)
          ? []
          : tasksRes.data || [],
      payroll,
      activity,
    };
  }

  async generatePayrollSlip(
    user: AuthUser,
    staffId: string,
    body: GenerateStaffPayrollDto,
  ) {
    this.requireVerifiedDoctor(user);
    const staff = await this.ownStaff(user, staffId);
    const [yr, mo] = body.payPeriod.split('-').map(Number);
    const lastDay = new Date(yr, mo, 0).getDate();
    const fromDate = `${body.payPeriod}-01`;
    const toDate = `${body.payPeriod}-${String(lastDay).padStart(2, '0')}`;

    const { data: attRows } = await this.supabase.admin
      .from('staff_attendance')
      .select('*')
      .eq('doctor_id', user.id)
      .eq('staff_id', staffId)
      .gte('attendance_date', fromDate)
      .lte('attendance_date', toDate);

    const rows = attRows || [];
    const presentDays = rows.filter((r) => r.status === 'Present').length;
    const halfDays = rows.filter((r) => r.status === 'Half Day').length;
    const leaveDays = rows.filter((r) => r.status === 'On Leave').length;
    const absentDays = rows.filter((r) => r.status === 'Absent').length;
    const overtimeHours = Number(
      rows.reduce((s, r) => s + Number(r.overtime_hours || 0), 0).toFixed(2),
    );
    const workingDaysCount = Math.max(
      1,
      Math.round(
        ((Array.isArray(staff.working_days) ? staff.working_days.length : 6) *
          lastDay) /
          7,
      ),
    );

    const baseSalary = Number(staff.base_salary || 0);
    const allowances = Number(staff.allowances || 0);
    const bonus = Number(body.bonus || 0);
    const overtimePay = Number(body.overtimePay || 0);
    const deductions = Number(body.deductions ?? staff.default_deductions ?? 0);
    const perDayRate = baseSalary > 0 ? baseSalary / workingDaysCount : 0;
    const lopDays = absentDays + halfDays * 0.5;
    const lossOfPayDeduction = Number((perDayRate * lopDays).toFixed(2));
    const netSalary = Math.max(
      0,
      Number(
        (
          baseSalary +
          allowances +
          bonus +
          overtimePay -
          deductions -
          lossOfPayDeduction
        ).toFixed(2),
      ),
    );

    const status = body.status || 'Draft';
    const payload = {
      doctor_id: user.id,
      staff_id: staffId,
      pay_period: body.payPeriod,
      salary_currency: staff.salary_currency || 'INR',
      base_salary: baseSalary,
      allowances,
      bonus,
      overtime_pay: overtimePay,
      deductions,
      loss_of_pay_deduction: lossOfPayDeduction,
      net_salary: netSalary,
      working_days_in_month: workingDaysCount,
      present_days: presentDays,
      half_days: halfDays,
      leave_days: leaveDays,
      absent_days: absentDays,
      overtime_hours: overtimeHours,
      status,
      payment_method: body.paymentMethod || null,
      payment_reference: body.paymentReference?.trim() || null,
      paid_at: status === 'Paid' ? new Date().toISOString() : null,
      notes: body.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await this.supabase.admin
      .from('staff_payroll')
      .upsert(payload, { onConflict: 'staff_id,pay_period' })
      .select('*')
      .single();

    if (error) {
      if (isMissingSchemaError(error)) {
        throw new BadRequestException(
          'Payroll table is not available until migration 0101 is applied.',
        );
      }
      throw new InternalServerErrorException('Unable to generate payslip.');
    }

    await this.writeActivity(user.id, user.id, 'payroll_generated', {
      targetType: 'staff_payroll',
      targetId: data.id,
      safeDetails: { staffId, payPeriod: body.payPeriod, status, netSalary },
    });

    await this.notifyUserSafe(
      staff.staff_user_id,
      'staff_payslip_ready',
      `Payslip Generated (${body.payPeriod})`,
      `Your salary slip for ${body.payPeriod} (${data.salary_currency} ${netSalary.toLocaleString()}) has been created (${status}).`,
      '/staff-dashboard',
    );

    return data;
  }

  async updatePayrollSlip(
    user: AuthUser,
    payrollId: string,
    body: UpdateStaffPayrollDto,
  ) {
    this.requireVerifiedDoctor(user);
    const { data: existing, error: fetchErr } = await this.supabase.admin
      .from('staff_payroll')
      .select(
        '*, staff:staff_members!staff_payroll_staff_id_fkey(id, name, email, staff_user_id)',
      )
      .eq('id', payrollId)
      .eq('doctor_id', user.id)
      .maybeSingle();

    if (fetchErr || !existing) {
      throw new NotFoundException('Payslip not found.');
    }

    const bonus = Number(body.bonus ?? existing.bonus ?? 0);
    const overtimePay = Number(body.overtimePay ?? existing.overtime_pay ?? 0);
    const deductions = Number(body.deductions ?? existing.deductions ?? 0);
    const netSalary = Math.max(
      0,
      Number(
        (
          Number(existing.base_salary || 0) +
          Number(existing.allowances || 0) +
          bonus +
          overtimePay -
          deductions -
          Number(existing.loss_of_pay_deduction || 0)
        ).toFixed(2),
      ),
    );

    const nextStatus = body.status || existing.status;
    const patch: Record<string, unknown> = {
      bonus,
      overtime_pay: overtimePay,
      deductions,
      net_salary: netSalary,
      status: nextStatus,
      payment_method: body.paymentMethod ?? existing.payment_method,
      payment_reference:
        body.paymentReference !== undefined
          ? body.paymentReference.trim() || null
          : existing.payment_reference,
      notes:
        body.notes !== undefined ? body.notes.trim() || null : existing.notes,
      updated_at: new Date().toISOString(),
    };
    if (nextStatus === 'Paid' && !existing.paid_at) {
      patch.paid_at = new Date().toISOString();
    }

    const { data: updated, error } = await this.supabase.admin
      .from('staff_payroll')
      .update(patch)
      .eq('id', payrollId)
      .eq('doctor_id', user.id)
      .select('*')
      .single();

    if (error || !updated) {
      throw new InternalServerErrorException('Unable to update payslip.');
    }

    await this.writeActivity(user.id, user.id, 'payroll_updated', {
      targetType: 'staff_payroll',
      targetId: payrollId,
      safeDetails: { payPeriod: existing.pay_period, status: nextStatus },
    });

    if (nextStatus === 'Paid' || nextStatus === 'Processed') {
      await this.notifyUserSafe(
        existing.staff?.staff_user_id,
        'staff_payslip_updated',
        `Payslip ${nextStatus} (${existing.pay_period})`,
        `Your payslip for ${existing.pay_period} is now marked ${nextStatus}.`,
        '/staff-dashboard',
      );
    }

    return updated;
  }

  // ── Attendance, Late/Early Flags & Corrections ────────────────

  async listAttendance(
    user: AuthUser,
    filters: { date?: string; month?: string },
  ) {
    this.requireDoctor(user);
    let query = this.supabase.admin
      .from('staff_attendance')
      .select('*')
      .eq('doctor_id', user.id)
      .order('attendance_date', { ascending: false });

    if (filters.date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(filters.date)) {
        throw new BadRequestException('Invalid attendance date format.');
      }
      query = query.eq('attendance_date', filters.date);
    } else if (filters.month) {
      if (!/^\d{4}-\d{2}$/.test(filters.month)) {
        throw new BadRequestException(
          'Invalid month format (expected YYYY-MM).',
        );
      }
      const [yr, mo] = filters.month.split('-').map(Number);
      const lastDay = new Date(yr, mo, 0).getDate();
      query = query
        .gte('attendance_date', `${filters.month}-01`)
        .lte(
          'attendance_date',
          `${filters.month}-${String(lastDay).padStart(2, '0')}`,
        );
    } else {
      query = query.limit(200);
    }

    const { data, error } = await query;
    if (error && isMissingSchemaError(error)) return [];
    if (error) {
      this.logger.error(
        `Failed to list staff_attendance: ${error.code} ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to load attendance records. Please retry.',
      );
    }
    return data || [];
  }

  async markAttendance(user: AuthUser, body: MarkAttendanceDto) {
    this.requireDoctor(user);
    const staff = await this.ownStaff(user, body.staffId);
    const breakMinutes = Number(staff.break_minutes ?? 30);
    const scheduledStart = staff.work_start_time || '09:00';
    const scheduledEnd = staff.work_end_time || '17:00';

    const checkIn =
      body.checkInTime ??
      (body.status === 'Present' || body.status === 'Half Day'
        ? scheduledStart
        : null);
    const checkOut =
      body.checkOutTime ?? (body.status === 'Present' ? scheduledEnd : null);

    const defaultHours =
      body.status === 'Present'
        ? this.computeHoursWorked(checkIn, checkOut, breakMinutes, 7.5)
        : body.status === 'Half Day'
          ? 4
          : 0;
    const hoursWorked =
      body.hoursWorked !== undefined ? Number(body.hoursWorked) : defaultHours;
    const scheduledDaily = this.computeHoursWorked(
      scheduledStart,
      scheduledEnd,
      breakMinutes,
      7.5,
    );
    const overtimeHours =
      body.overtimeHours !== undefined
        ? Number(body.overtimeHours)
        : Math.max(0, Math.round((hoursWorked - scheduledDaily) * 100) / 100);

    const actualStartMin = this.parseTimeMinutes(checkIn);
    const schedStartMin = this.parseTimeMinutes(scheduledStart);
    const actualEndMin = this.parseTimeMinutes(checkOut);
    const schedEndMin = this.parseTimeMinutes(scheduledEnd);

    const lateMinutes =
      body.status === 'Present' &&
      actualStartMin !== null &&
      schedStartMin !== null &&
      actualStartMin > schedStartMin + 5
        ? actualStartMin - schedStartMin
        : 0;
    const isLate = lateMinutes > 0;
    const isEarlyDeparture =
      body.status === 'Present' &&
      actualEndMin !== null &&
      schedEndMin !== null &&
      actualEndMin < schedEndMin - 5;

    const { data, error } = await this.supabase.admin
      .from('staff_attendance')
      .upsert(
        {
          doctor_id: user.id,
          staff_id: body.staffId,
          attendance_date: body.attendanceDate,
          status: body.status,
          check_in_time: checkIn,
          check_out_time: checkOut,
          hours_worked: hoursWorked,
          overtime_hours: overtimeHours,
          is_late: isLate,
          is_early_departure: isEarlyDeparture,
          late_minutes: lateMinutes,
          marked_by: user.id,
          notes: body.notes?.trim() || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'staff_id,attendance_date' },
      )
      .select('*')
      .single();

    if (error || !data) {
      throw new InternalServerErrorException(
        'Unable to save attendance. Please retry.',
      );
    }
    return data;
  }

  async bulkAttendance(
    user: AuthUser,
    body: { attendanceDate: string; status: string; staffIds?: string[] },
  ) {
    this.requireDoctor(user);
    const roster = await this.list(user);
    const targets = roster.filter((member) => {
      if (body.staffIds?.length) return body.staffIds.includes(member.id);
      return member.status === 'On Duty';
    });
    if (targets.length === 0) return [];

    const results: any[] = [];
    for (const member of targets) {
      const saved = await this.markAttendance(user, {
        staffId: member.id,
        attendanceDate: body.attendanceDate,
        status: body.status,
      });
      results.push(saved);
    }
    await this.writeActivity(user.id, user.id, 'attendance_bulk_marked', {
      safeDetails: {
        date: body.attendanceDate,
        status: body.status,
        count: results.length,
      },
    });
    return results;
  }

  async reviewAttendanceCorrection(
    user: AuthUser,
    attendanceId: string,
    decision: 'Approved' | 'Rejected',
  ) {
    this.requireDoctor(user);
    return this.reviewAttendanceCorrectionForDoctor(
      user.id,
      user.id,
      attendanceId,
      decision,
    );
  }

  private async reviewAttendanceCorrectionForDoctor(
    doctorId: string,
    actorUserId: string,
    attendanceId: string,
    decision: 'Approved' | 'Rejected',
    selfStaffId?: string,
  ) {
    const { data: row, error: fetchErr } = await this.supabase.admin
      .from('staff_attendance')
      .select(
        '*, staff:staff_members!staff_attendance_staff_id_fkey(id, name, staff_user_id, work_start_time, work_end_time, break_minutes)',
      )
      .eq('id', attendanceId)
      .eq('doctor_id', doctorId)
      .maybeSingle();

    if (fetchErr || !row) {
      throw new NotFoundException('Attendance record not found.');
    }
    if (selfStaffId && row.staff_id === selfStaffId) {
      throw new ForbiddenException(
        'You cannot approve or reject your own attendance correction.',
      );
    }

    const patch: Record<string, unknown> = {
      correction_status: decision,
      correction_reviewed_by: actorUserId,
      correction_reviewed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const staffMember = row.staff;
    if (decision === 'Approved') {
      const nextStatus = row.requested_status || row.status;
      const nextIn = row.requested_check_in ?? row.check_in_time;
      const nextOut = row.requested_check_out ?? row.check_out_time;
      patch.status = nextStatus;
      patch.check_in_time = nextIn;
      patch.check_out_time = nextOut;
      patch.hours_worked =
        nextStatus === 'Present'
          ? this.computeHoursWorked(
              nextIn,
              nextOut,
              Number(staffMember?.break_minutes ?? 30),
              7.5,
            )
          : nextStatus === 'Half Day'
            ? 4
            : 0;
    }

    const { data: updated, error } = await this.supabase.admin
      .from('staff_attendance')
      .update(patch)
      .eq('id', attendanceId)
      .eq('doctor_id', doctorId)
      .select('*')
      .single();

    if (error || !updated) {
      throw new InternalServerErrorException(
        'Unable to review attendance correction.',
      );
    }

    await this.writeActivity(
      doctorId,
      actorUserId,
      `attendance_correction_${decision.toLowerCase()}`,
      {
        targetType: 'staff_attendance',
        targetId: attendanceId,
        safeDetails: { date: row.attendance_date, decision },
      },
    );

    await this.notifyUserSafe(
      staffMember?.staff_user_id,
      'staff_attendance_correction_reviewed',
      `Attendance Correction ${decision}`,
      `Your attendance correction request for ${row.attendance_date} was ${decision.toLowerCase()}.`,
      '/staff-dashboard/attendance',
    );

    return updated;
  }

  // ── Staff Tasks ─────────────────────────────────────────────

  async listTasks(user: AuthUser) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('staff_tasks')
      .select(
        '*, staff:staff_members!staff_tasks_staff_id_fkey(id, name, role, employee_code)',
      )
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: false });
    if (error && isMissingSchemaError(error)) return [];
    if (error) {
      throw new InternalServerErrorException('Unable to load staff tasks.');
    }
    return (data || []).map(({ staff, ...row }) => ({
      ...row,
      staffName: staff?.name || 'Staff',
      staffRole: staff?.role || '',
    }));
  }

  async createTask(user: AuthUser, body: CreateStaffTaskDto) {
    this.requireDoctor(user);
    const staff = await this.ownStaff(user, body.staffId);
    const { data, error } = await this.supabase.admin
      .from('staff_tasks')
      .insert({
        doctor_id: user.id,
        staff_id: body.staffId,
        assigned_by: user.id,
        title: body.title.trim(),
        description: body.description?.trim() || null,
        category: body.category || 'Operations',
        priority: body.priority || 'Medium',
        due_date: body.dueDate || null,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new InternalServerErrorException('Unable to assign task.');
    }

    await this.writeActivity(user.id, user.id, 'staff_task_assigned', {
      targetType: 'staff_task',
      targetId: data.id,
      safeDetails: { staffId: body.staffId, priority: data.priority },
    });

    await this.notifyUserSafe(
      staff.staff_user_id,
      'staff_task_assigned',
      'New Operational Task Assigned',
      `${user.profile.full_name || 'Doctor'} assigned task: ${data.title}${data.due_date ? ` (Due ${data.due_date})` : ''}.`,
      '/staff-dashboard/tasks',
    );

    return data;
  }

  async updateTask(user: AuthUser, id: string, body: UpdateStaffTaskDto) {
    this.requireDoctor(user);
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.status !== undefined) {
      patch.status = body.status;
      patch.completed_at =
        body.status === 'Completed' ? new Date().toISOString() : null;
    }
    if (body.priority !== undefined) patch.priority = body.priority;
    if (body.title !== undefined) patch.title = body.title.trim();
    if (body.description !== undefined)
      patch.description = body.description.trim() || null;

    const { data, error } = await this.supabase.admin
      .from('staff_tasks')
      .update(patch)
      .eq('id', id)
      .eq('doctor_id', user.id)
      .select('*')
      .maybeSingle();

    if (error || !data) {
      throw new NotFoundException('Task not found.');
    }
    return data;
  }

  async deleteTask(user: AuthUser, id: string) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('staff_tasks')
      .delete()
      .eq('id', id)
      .eq('doctor_id', user.id)
      .select('id')
      .maybeSingle();
    if (error || !data) throw new NotFoundException('Task not found.');
    return { id, deleted: true };
  }

  // ── Leave Management ──────────────────────────────────────────

  async listLeaves(user: AuthUser) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('leave_requests')
      .select('*')
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: false });
    if (error) {
      throw new InternalServerErrorException(
        'Unable to load leave records. Please retry.',
      );
    }
    return data || [];
  }

  async createLeave(
    user: AuthUser,
    body: {
      staffId: string;
      leaveType: string;
      fromDate: string;
      toDate: string;
      reason?: string;
    },
  ) {
    this.requireDoctor(user);
    if (body.fromDate > body.toDate) {
      throw new BadRequestException(
        'Leave end date must be on or after its start date.',
      );
    }
    await this.ownStaff(user, body.staffId);
    const daysCount = this.inclusiveDays(body.fromDate, body.toDate);
    const { data, error } = await this.supabase.admin
      .from('leave_requests')
      .insert({
        staff_id: body.staffId,
        doctor_id: user.id,
        leave_type: body.leaveType,
        from_date: body.fromDate,
        to_date: body.toDate,
        days_count: daysCount,
        reason: body.reason?.trim() || null,
        applied_by_staff: false,
      })
      .select('*')
      .maybeSingle();
    if (error || !data) {
      throw new InternalServerErrorException(
        'Unable to create leave request. Please retry.',
      );
    }
    return data;
  }

  async updateLeave(
    user: AuthUser,
    id: string,
    status: string,
    reviewerNote?: string,
  ) {
    this.requireDoctor(user);
    return this.updateLeaveForDoctor(
      user.id,
      user.id,
      id,
      status,
      reviewerNote,
    );
  }

  private async updateLeaveForDoctor(
    doctorId: string,
    actorUserId: string,
    id: string,
    status: string,
    reviewerNote?: string,
    selfStaffId?: string,
  ) {
    if (selfStaffId) {
      const { data: existingLeave } = await this.supabase.admin
        .from('leave_requests')
        .select('id, staff_id')
        .eq('id', id)
        .eq('doctor_id', doctorId)
        .maybeSingle();
      if (!existingLeave) {
        throw new NotFoundException(ERROR_MESSAGES.LEAVE_NOT_FOUND);
      }
      if (existingLeave.staff_id === selfStaffId) {
        throw new ForbiddenException(
          'You cannot approve or reject your own leave request.',
        );
      }
    }

    const { data, error } = await this.supabase.admin
      .from('leave_requests')
      .update({
        status,
        reviewed_by: actorUserId,
        reviewed_at: new Date().toISOString(),
        reviewer_note: reviewerNote?.trim() || null,
      })
      .eq('id', id)
      .eq('doctor_id', doctorId)
      .select('*')
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Unable to update leave request. Please retry.',
      );
    }
    if (!data) throw new NotFoundException(ERROR_MESSAGES.LEAVE_NOT_FOUND);

    const { data: staffMember } = await this.supabase.admin
      .from('staff_members')
      .select('id, name, email, staff_user_id')
      .eq('id', data.staff_id)
      .maybeSingle();

    if (status === 'Approved') {
      const start = new Date(`${data.from_date}T00:00:00Z`);
      const end = new Date(`${data.to_date}T00:00:00Z`);
      for (
        let d = new Date(start);
        d <= end;
        d.setUTCDate(d.getUTCDate() + 1)
      ) {
        const dateStr = d.toISOString().slice(0, 10);
        await this.supabase.admin.from('staff_attendance').upsert(
          {
            doctor_id: doctorId,
            staff_id: data.staff_id,
            attendance_date: dateStr,
            status: 'On Leave',
            hours_worked: 0,
            overtime_hours: 0,
            marked_by: actorUserId,
            notes: `${data.leave_type} (Approved)`,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'staff_id,attendance_date' },
        );
      }
    }

    await this.writeActivity(
      doctorId,
      actorUserId,
      `leave_${status.toLowerCase()}`,
      {
        targetType: 'leave_request',
        targetId: id,
        safeDetails: { fromDate: data.from_date, toDate: data.to_date },
      },
    );

    await this.notifyUserSafe(
      staffMember?.staff_user_id,
      `staff_leave_${status.toLowerCase()}`,
      `Leave Request ${status}`,
      `Your ${data.leave_type} (${data.from_date} to ${data.to_date}) has been ${status.toLowerCase()}.`,
      '/staff-dashboard/leaves',
    );

    if (staffMember?.email) {
      await this.emails.sendMail({
        to: staffMember.email,
        subject: `Leave Request ${status} — HealNari Clinic HRMS`,
        text: `Your ${data.leave_type} request (${data.from_date} to ${data.to_date}) was ${status.toLowerCase()}.${reviewerNote ? ` Note: ${reviewerNote}` : ''}`,
        html: `<p>Your <strong>${this.escapeHtml(data.leave_type)}</strong> request (${this.escapeHtml(data.from_date)} to ${this.escapeHtml(data.to_date)}) has been <strong>${this.escapeHtml(status)}</strong>.</p>${reviewerNote ? `<p>Note: ${this.escapeHtml(reviewerNote)}</p>` : ''}`,
        event: `staff_leave_${status.toLowerCase()}`,
        entityType: 'leave_request',
        entityId: id,
      });
    }

    return data;
  }

  // ── Summary & Invitations ───────────────────────────────────────

  async summary(user: AuthUser) {
    this.requireDoctor(user);
    const today = new Date().toISOString().slice(0, 10);
    const [staffResult, inviteResult, attResult] = await Promise.all([
      this.supabase.admin
        .from('staff_members')
        .select('id, status, lifecycle_status')
        .eq('doctor_id', user.id),
      this.supabase.admin
        .from('doctor_staff_invitations')
        .select('id, status, expires_at')
        .eq('doctor_id', user.id),
      this.supabase.admin
        .from('staff_attendance')
        .select('id, status')
        .eq('doctor_id', user.id)
        .eq('attendance_date', today),
    ]);

    let staffRows: any[] = staffResult.data || [];
    if (staffResult.error && isMissingSchemaError(staffResult.error)) {
      const baseStaff = await this.supabase.admin
        .from('staff_members')
        .select('id, status')
        .eq('doctor_id', user.id);
      if (baseStaff.error) {
        throw new InternalServerErrorException(
          'Unable to load staff summary. Please retry.',
        );
      }
      staffRows = baseStaff.data || [];
    } else if (staffResult.error || inviteResult.error) {
      throw new InternalServerErrorException(
        'Unable to load staff summary. Please retry.',
      );
    }

    const invitations = inviteResult.data || [];
    const todayAttendance = attResult.error ? [] : attResult.data || [];

    return {
      total: staffRows.length,
      active: staffRows.filter(
        (item) =>
          item.lifecycle_status === 'Active' ||
          (!item.lifecycle_status && item.status === 'On Duty'),
      ).length,
      inactive: staffRows.filter(
        (item) =>
          (item.lifecycle_status &&
            item.lifecycle_status !== 'Active' &&
            item.lifecycle_status !== 'Invited') ||
          (!item.lifecycle_status && item.status !== 'On Duty'),
      ).length,
      pendingInvitations: invitations.filter(
        (item) =>
          item.status === 'pending' &&
          new Date(item.expires_at).getTime() > Date.now(),
      ).length,
      presentToday: todayAttendance.filter(
        (a) => a.status === 'Present' || a.status === 'Half Day',
      ).length,
      onLeaveToday: todayAttendance.filter((a) => a.status === 'On Leave')
        .length,
      canManageAccess: Boolean(
        user.profile.kyc_verified &&
        (!user.profile.status || user.profile.status === 'Active'),
      ),
    };
  }

  async listInvitations(user: AuthUser) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .select(
        'id, email, full_name, designation, role_key, role_name, status, expires_at, created_at',
      )
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: false });
    if (error && isMissingSchemaError(error)) {
      const legacy = await this.supabase.admin
        .from('doctor_staff_invitations')
        .select(
          'id, email, full_name, designation, role_key, status, expires_at, created_at',
        )
        .eq('doctor_id', user.id)
        .order('created_at', { ascending: false });
      return legacy.data || [];
    }
    if (error) {
      throw new InternalServerErrorException(
        'Unable to load staff invitations. Please retry.',
      );
    }
    return (data || []).map((invite) => ({
      ...invite,
      status:
        invite.status === 'pending' &&
        new Date(invite.expires_at).getTime() <= Date.now()
          ? 'expired'
          : invite.status,
    }));
  }

  async teamMemberships(user: AuthUser) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .select(
        'id, staff_user_id, staff_email, designation, role_key, role_id, role_name, permissions, permissions_map, status, joined_on, revoked_at, revoked_reason, created_at, staff:profiles!doctor_staff_memberships_staff_user_id_fkey(full_name, avatar_url)',
      )
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: true });

    if (error && isMissingSchemaError(error)) {
      const legacy = await this.supabase.admin
        .from('doctor_staff_memberships')
        .select(
          'id, staff_user_id, staff_email, designation, role_key, permissions, status, joined_on, created_at, staff:profiles!doctor_staff_memberships_staff_user_id_fkey(full_name, avatar_url)',
        )
        .eq('doctor_id', user.id)
        .order('created_at', { ascending: true });
      return (legacy.data || []).map(({ staff, ...m }: any) => ({
        ...m,
        fullName: staff?.full_name || m.staff_email,
        avatarUrl: staff?.avatar_url || null,
        canManage: Boolean(
          user.profile.kyc_verified &&
          (!user.profile.status || user.profile.status === 'Active'),
        ),
      }));
    }

    if (error) {
      throw new InternalServerErrorException(
        'Unable to load staff memberships. Please retry.',
      );
    }
    return (data || []).map(({ staff, ...membership }: any) => ({
      ...membership,
      fullName: staff?.full_name || membership.staff_email,
      avatarUrl: staff?.avatar_url || null,
      canManage: Boolean(
        user.profile.kyc_verified &&
        (!user.profile.status || user.profile.status === 'Active'),
      ),
    }));
  }

  async updateMembership(
    user: AuthUser,
    id: string,
    body: UpdateMembershipDto,
  ) {
    this.requireVerifiedDoctor(user);
    if (!body.roleKey && !body.status && !body.permissionsMap && !body.roleId) {
      throw new BadRequestException(
        'Choose a role, permissions update, or membership status to update.',
      );
    }

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (body.roleKey || body.permissionsMap || body.roleId) {
      const nextRole = body.roleKey || 'custom';
      const resolved = await this.resolvePermissionsForRole(
        user.id,
        nextRole,
        body.roleId,
        body.permissionsMap,
      );
      patch.role_key = nextRole;
      patch.role_id = body.roleId || null;
      patch.role_name = body.roleName || resolved.roleName;
      patch.permissions_map = resolved.permissionsMap;
      patch.permissions = resolved.legacyPermissions;
    }

    if (body.status) {
      patch.status = body.status;
      if (body.status === 'revoked' || body.status === 'inactive') {
        patch.revoked_at = new Date().toISOString();
        patch.revoked_reason = body.revokedReason?.trim() || body.status;
      } else {
        patch.revoked_at = null;
        patch.revoked_reason = null;
      }
    }

    const { data, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .update(patch)
      .eq('id', id)
      .eq('doctor_id', user.id)
      .select(
        'id, staff_user_id, staff_email, designation, role_key, role_id, role_name, permissions, permissions_map, status, joined_on',
      )
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(
        'Unable to update staff membership. Please retry.',
      );
    }
    if (!data) throw new NotFoundException('Staff membership not found.');

    if (body.status === 'revoked' || body.status === 'inactive') {
      await this.supabase.admin
        .from('staff_members')
        .update({
          status: 'Off Duty',
          lifecycle_status:
            body.status === 'revoked' ? 'Deactivated' : 'Suspended',
        })
        .eq('doctor_id', user.id)
        .eq('staff_user_id', data.staff_user_id);

      await this.revokeAuthSessionsIfNoActiveMembership(data.staff_user_id);
      await this.notifyUserSafe(
        data.staff_user_id,
        'staff_access_revoked',
        'Clinic Access Updated',
        `Your clinic access with ${user.profile.full_name || 'your clinic'} is now ${body.status}.`,
      );
    } else if (body.roleKey || body.permissionsMap || body.roleId) {
      await this.notifyUserSafe(
        data.staff_user_id,
        'staff_role_changed',
        'Role & Permissions Updated',
        `Your role permissions at ${user.profile.full_name || 'your clinic'} were updated to ${data.role_name || data.role_key}.`,
      );
    }

    await this.writeActivity(
      user.id,
      user.id,
      body.status
        ? 'membership_status_changed'
        : 'membership_permissions_updated',
      {
        membershipId: id,
        targetType: 'staff_membership',
        targetId: id,
        safeDetails: { roleKey: data.role_key, status: data.status },
      },
    );
    return data;
  }

  private async createInvitationInternal(user: AuthUser, body: InviteStaffDto) {
    const email = this.cleanEmail(body.email);
    const { data: existingProfile, error: profileError } =
      await this.supabase.admin
        .from('profiles')
        .select('id, role')
        .ilike('email', email)
        .maybeSingle();
    if (profileError) {
      throw new InternalServerErrorException(
        'Unable to verify staff email. Please retry.',
      );
    }
    if (existingProfile && existingProfile.role === ProfileRole.STAFF) {
      const { data: membership } = await this.supabase.admin
        .from('doctor_staff_memberships')
        .select('id, status')
        .eq('doctor_id', user.id)
        .eq('staff_user_id', existingProfile.id)
        .maybeSingle();
      if (membership?.status === 'active') {
        throw new ConflictException(
          'This person is already an active member of your team.',
        );
      }
    } else if (existingProfile) {
      throw new ConflictException(
        'This email already belongs to another HealNari account type. Use the staff member’s dedicated work email.',
      );
    }

    const resolved = await this.resolvePermissionsForRole(
      user.id,
      body.roleKey,
      body.roleId,
      body.permissionsMap,
    );

    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');

    let { data: invitation, error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .insert({
        doctor_id: user.id,
        email,
        full_name: body.name.trim(),
        phone: body.phone?.trim() || null,
        designation: body.designation.trim(),
        role_key: body.roleKey,
        role_id: body.roleId || null,
        role_name: body.roleName || resolved.roleName,
        permissions: resolved.legacyPermissions,
        permissions_map: resolved.permissionsMap,
        employment_meta: body.employmentMeta || {},
        token_hash: tokenHash,
        expires_at: new Date(
          Date.now() + 7 * 24 * 60 * 60 * 1000,
        ).toISOString(),
        invited_by: user.id,
      })
      .select(
        'id, email, full_name, designation, role_key, role_name, status, expires_at, created_at',
      )
      .single();

    if (error && isMissingSchemaError(error)) {
      const legacyInvite = await this.supabase.admin
        .from('doctor_staff_invitations')
        .insert({
          doctor_id: user.id,
          email,
          full_name: body.name.trim(),
          phone: body.phone?.trim() || null,
          designation: body.designation.trim(),
          role_key: body.roleKey,
          permissions: resolved.legacyPermissions,
          token_hash: tokenHash,
          expires_at: new Date(
            Date.now() + 7 * 24 * 60 * 60 * 1000,
          ).toISOString(),
          invited_by: user.id,
        })
        .select(
          'id, email, full_name, designation, role_key, status, expires_at, created_at',
        )
        .single();
      invitation = legacyInvite.data as any;
      error = legacyInvite.error;
    }

    if (error || !invitation) {
      if (error?.code === '23505') {
        throw new ConflictException(
          'A pending invitation already exists for this email.',
        );
      }
      throw new InternalServerErrorException(
        'Unable to create staff invitation. Please retry.',
      );
    }

    const link = this.invitationLink(token);
    const doctorName = user.profile.full_name || 'Your Clinic Doctor';
    const sent = await this.emails.sendMail({
      to: email,
      subject: `${doctorName} invited you to join HealNari Clinic Portal`,
      text: `Hello ${body.name.trim()}, ${doctorName} has invited you to join their clinic on HealNari as ${body.designation.trim()} (${body.roleName || resolved.roleName}). This secure invitation expires in 7 days. Open this link to set up your own personal password and join: ${link}`,
      html: `<h2 style="margin:0 0 12px 0;color:#244C40;">You're Invited to HealNari Clinic Portal</h2><p style="color:#26352F;"><strong>${this.escapeHtml(doctorName)}</strong> has invited you to join their team as <strong>${this.escapeHtml(body.designation.trim())}</strong> (${this.escapeHtml(body.roleName || resolved.roleName)}).</p><p style="color:#58685F;">For security, you will verify your email and create your own personal login password when accepting. This invitation expires in <strong>7 days</strong>.</p><p style="margin-top:20px;"><a href="${link}" style="display:inline-block;background:#244C40;color:#FFFFFF;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;">Accept Invitation &amp; Create Account</a></p>`,
      event: 'doctor_staff_invitation',
      entityType: 'doctor_staff_invitation',
      entityId: invitation.id,
    });

    if (!sent) {
      await this.supabase.admin
        .from('doctor_staff_invitations')
        .update({ status: 'revoked' })
        .eq('id', invitation.id);
      throw new InternalServerErrorException(
        'Invitation email could not be delivered. Please retry.',
      );
    }

    await this.writeActivity(user.id, user.id, 'invitation_sent', {
      invitationId: invitation.id,
      targetType: 'doctor_staff_invitation',
      targetId: invitation.id,
      safeDetails: { roleKey: body.roleKey },
    });

    return invitation;
  }

  async invite(user: AuthUser, body: InviteStaffDto) {
    this.requireVerifiedDoctor(user);
    return this.createInvitationInternal(user, body);
  }

  async verifyInvitationToken(token: string) {
    if (!token || token.length < 24) {
      throw new BadRequestException('Invitation link is invalid.');
    }
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { data: invite, error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .select(
        'id, email, full_name, designation, role_key, role_name, status, expires_at, doctor:profiles!doctor_staff_invitations_doctor_id_fkey(full_name, specialty)',
      )
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (error || !invite) {
      throw new NotFoundException('Invitation was not found.');
    }
    const expired = new Date(invite.expires_at).getTime() <= Date.now();
    return {
      email: invite.email,
      fullName: invite.full_name,
      designation: invite.designation,
      roleName: invite.role_name || invite.role_key,
      doctorName: (invite.doctor as any)?.full_name || 'HealNari Clinic',
      doctorSpecialty: (invite.doctor as any)?.specialty || '',
      status:
        expired && invite.status === 'pending' ? 'expired' : invite.status,
      expiresAt: invite.expires_at,
    };
  }

  async revokeInvitation(user: AuthUser, id: string) {
    this.requireVerifiedDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .update({ status: 'revoked' })
      .eq('id', id)
      .eq('doctor_id', user.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Unable to revoke invitation. Please retry.',
      );
    }
    if (!data) throw new NotFoundException('Pending invitation not found.');
    await this.writeActivity(user.id, user.id, 'invitation_revoked', {
      invitationId: id,
      targetType: 'doctor_staff_invitation',
      targetId: id,
    });
    return { id, status: 'revoked' };
  }

  async resendInvitation(user: AuthUser, id: string) {
    this.requireVerifiedDoctor(user);
    const { data: invite, error: readError } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .select('id, email, full_name, designation, status')
      .eq('id', id)
      .eq('doctor_id', user.id)
      .maybeSingle();
    if (readError) {
      throw new InternalServerErrorException(
        'Unable to load invitation. Please retry.',
      );
    }
    if (!invite || !['pending', 'expired'].includes(invite.status)) {
      throw new BadRequestException(
        'Only pending or expired invitations can be resent.',
      );
    }
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .update({
        token_hash: tokenHash,
        status: 'pending',
        expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
      })
      .eq('id', id)
      .eq('doctor_id', user.id);
    if (error) {
      throw new InternalServerErrorException(
        'Unable to refresh the invitation. Please retry.',
      );
    }
    const link = this.invitationLink(token);
    const sent = await this.emails.sendMail({
      to: invite.email,
      subject: 'Your HealNari clinic invitation was renewed',
      text: `You have been invited to join ${user.profile.full_name || 'a clinic'} on HealNari as ${invite.designation}. This invitation expires in 7 days. Set up your account here: ${link}`,
      html: `<p>Your invitation to join <strong>${this.escapeHtml(user.profile.full_name || 'a clinic')}</strong> as <strong>${this.escapeHtml(invite.designation)}</strong> has been renewed.</p><p>This secure link expires in 7 days.</p><p><a href="${link}">Accept invitation &amp; set password</a></p>`,
      event: 'doctor_staff_invitation_resent',
      entityType: 'doctor_staff_invitation',
      entityId: invite.id,
    });
    if (!sent) {
      throw new InternalServerErrorException(
        'The invitation was renewed, but email delivery failed. Retry sending the invitation.',
      );
    }
    await this.writeActivity(user.id, user.id, 'invitation_resent', {
      invitationId: invite.id,
      targetType: 'doctor_staff_invitation',
      targetId: invite.id,
    });
    return { id: invite.id, status: 'pending' };
  }

  // ── Staff Self-Service & Team-Scoped Portal Endpoints ───────

  async memberships(user: AuthUser) {
    this.requireStaff(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .select(
        'id, doctor_id, designation, role_key, role_id, role_name, permissions, permissions_map, status, joined_on, doctor:profiles!doctor_staff_memberships_doctor_id_fkey(full_name, specialty)',
      )
      .eq('staff_user_id', user.id)
      .eq('status', 'active')
      .order('created_at', { ascending: true });

    if (error && isMissingSchemaError(error)) {
      const legacy = await this.supabase.admin
        .from('doctor_staff_memberships')
        .select(
          'id, doctor_id, designation, role_key, permissions, status, joined_on, doctor:profiles!doctor_staff_memberships_doctor_id_fkey(full_name, specialty)',
        )
        .eq('staff_user_id', user.id)
        .eq('status', 'active')
        .order('created_at', { ascending: true });
      return (legacy.data || []).map(({ doctor, ...membership }: any) => ({
        ...membership,
        permissions_map: defaultPermissionsForRole(membership.role_key),
        doctorName: doctor?.full_name || 'Clinic',
        doctorSpecialty: doctor?.specialty || null,
      }));
    }

    if (error) {
      throw new InternalServerErrorException(
        'Unable to load your clinic memberships. Please retry.',
      );
    }
    return (data || []).map(({ doctor, ...membership }: any) => {
      const hasMap =
        membership.permissions_map &&
        Object.keys(membership.permissions_map).length > 0;
      return {
        ...membership,
        permissions_map: hasMap
          ? membership.permissions_map
          : defaultPermissionsForRole(membership.role_key),
        doctorName: doctor?.full_name || 'Clinic',
        doctorSpecialty: doctor?.specialty || null,
      };
    });
  }

  private async resolveStaffRosterForDoctor(user: AuthUser, doctorId: string) {
    this.requireStaff(user);
    const { data: membership, error: memErr } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .select(
        'id, doctor_id, staff_email, role_key, permissions, permissions_map',
      )
      .eq('doctor_id', doctorId)
      .eq('staff_user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (memErr) {
      throw new InternalServerErrorException('Unable to verify clinic access.');
    }
    if (!membership) throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    let { data: staffRow } = await this.supabase.admin
      .from('staff_members')
      .select(STAFF_SELECT_FIELDS)
      .eq('doctor_id', doctorId)
      .eq('staff_user_id', user.id)
      .maybeSingle();

    if (!staffRow && membership.staff_email) {
      const { data: byEmail } = await this.supabase.admin
        .from('staff_members')
        .select(STAFF_SELECT_FIELDS)
        .eq('doctor_id', doctorId)
        .ilike('email', membership.staff_email)
        .maybeSingle();
      staffRow = byEmail || null;
    }
    if (!staffRow) {
      throw new NotFoundException(
        'Staff HRMS profile not found for this clinic.',
      );
    }
    return { membership, staffRow };
  }

  async staffSelfHrms(user: AuthUser) {
    const activeMemberships = await this.memberships(user);
    const clinicProfiles: any[] = [];

    for (const mem of activeMemberships) {
      let { data: staffRow } = await this.supabase.admin
        .from('staff_members')
        .select(STAFF_SELECT_FIELDS)
        .eq('doctor_id', mem.doctor_id)
        .eq('staff_user_id', user.id)
        .maybeSingle();

      if (!staffRow && user.email) {
        const { data: byEmail } = await this.supabase.admin
          .from('staff_members')
          .select(STAFF_SELECT_FIELDS)
          .eq('doctor_id', mem.doctor_id)
          .ilike('email', user.email)
          .maybeSingle();
        staffRow = byEmail || null;
      }

      if (!staffRow) continue;

      const [attendanceRes, leaveRes, tasksRes] = await Promise.all([
        this.supabase.admin
          .from('staff_attendance')
          .select('*')
          .eq('staff_id', staffRow.id)
          .order('attendance_date', { ascending: false })
          .limit(31),
        this.supabase.admin
          .from('leave_requests')
          .select('*')
          .eq('staff_id', staffRow.id)
          .order('created_at', { ascending: false })
          .limit(30),
        this.supabase.admin
          .from('staff_tasks')
          .select('*')
          .eq('staff_id', staffRow.id)
          .order('due_date', { ascending: true }),
      ]);

      const leaves = leaveRes.data || [];
      const approvedLeaveDays = leaves
        .filter((l) => l.status === 'Approved')
        .reduce((acc, l) => acc + Number(l.days_count || 1), 0);

      clinicProfiles.push({
        doctorId: mem.doctor_id,
        doctorName: mem.doctorName,
        doctorSpecialty: mem.doctorSpecialty,
        membershipId: mem.id,
        staff: staffRow,
        attendance: attendanceRes.error ? [] : attendanceRes.data || [],
        leaves,
        approvedLeaveDays,
        remainingLeaveDays: Math.max(
          0,
          Number(staffRow.annual_leave_quota || 18) - approvedLeaveDays,
        ),
        tasks: tasksRes.error ? [] : tasksRes.data || [],
      });
    }

    return clinicProfiles;
  }

  async staffSelfClock(
    user: AuthUser,
    doctorId: string,
    action: 'clock_in' | 'clock_out',
  ) {
    const { staffRow } = await this.resolveStaffRosterForDoctor(user, doctorId);
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const hhmm = now.toTimeString().slice(0, 5);
    const breakMinutes = Number(staffRow.break_minutes ?? 30);

    const { data: existing } = await this.supabase.admin
      .from('staff_attendance')
      .select('*')
      .eq('staff_id', staffRow.id)
      .eq('attendance_date', today)
      .maybeSingle();

    const checkInTime =
      action === 'clock_in'
        ? existing?.check_in_time || hhmm
        : existing?.check_in_time || staffRow.work_start_time || hhmm;
    const checkOutTime =
      action === 'clock_out' ? hhmm : existing?.check_out_time || null;
    const hoursWorked =
      checkInTime && checkOutTime
        ? this.computeHoursWorked(checkInTime, checkOutTime, breakMinutes, 0)
        : existing?.hours_worked || 0;
    const scheduledDaily = this.computeHoursWorked(
      staffRow.work_start_time || '09:00',
      staffRow.work_end_time || '17:00',
      breakMinutes,
      7.5,
    );
    const overtimeHours =
      hoursWorked > 0
        ? Math.max(0, Math.round((hoursWorked - scheduledDaily) * 100) / 100)
        : 0;

    const actualStartMin = this.parseTimeMinutes(checkInTime);
    const schedStartMin = this.parseTimeMinutes(
      staffRow.work_start_time || '09:00',
    );
    const actualEndMin = this.parseTimeMinutes(checkOutTime);
    const schedEndMin = this.parseTimeMinutes(
      staffRow.work_end_time || '17:00',
    );

    const lateMinutes =
      actualStartMin !== null &&
      schedStartMin !== null &&
      actualStartMin > schedStartMin + 5
        ? actualStartMin - schedStartMin
        : 0;
    const isEarlyDeparture =
      actualEndMin !== null &&
      schedEndMin !== null &&
      actualEndMin < schedEndMin - 5;

    const { data, error } = await this.supabase.admin
      .from('staff_attendance')
      .upsert(
        {
          doctor_id: doctorId,
          staff_id: staffRow.id,
          attendance_date: today,
          status: 'Present',
          check_in_time: checkInTime,
          check_out_time: checkOutTime,
          hours_worked: hoursWorked,
          overtime_hours: overtimeHours,
          is_late: lateMinutes > 0,
          is_early_departure: isEarlyDeparture,
          late_minutes: lateMinutes,
          marked_by: user.id,
          updated_at: now.toISOString(),
        },
        { onConflict: 'staff_id,attendance_date' },
      )
      .select('*')
      .single();

    if (error || !data) {
      throw new InternalServerErrorException('Unable to update clock status.');
    }
    return data;
  }

  async requestAttendanceCorrection(
    user: AuthUser,
    body: RequestAttendanceCorrectionDto,
  ) {
    const { staffRow } = await this.resolveStaffRosterForDoctor(
      user,
      body.doctorId,
    );

    const { data: existing } = await this.supabase.admin
      .from('staff_attendance')
      .select('id, status')
      .eq('staff_id', staffRow.id)
      .eq('attendance_date', body.attendanceDate)
      .maybeSingle();

    const { data, error } = await this.supabase.admin
      .from('staff_attendance')
      .upsert(
        {
          doctor_id: body.doctorId,
          staff_id: staffRow.id,
          attendance_date: body.attendanceDate,
          status: existing?.status || body.requestedStatus,
          correction_status: 'Pending',
          requested_status: body.requestedStatus,
          requested_check_in: body.requestedCheckIn || null,
          requested_check_out: body.requestedCheckOut || null,
          correction_reason: body.reason.trim(),
          marked_by: user.id,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'staff_id,attendance_date' },
      )
      .select('*')
      .single();

    if (error || !data) {
      throw new InternalServerErrorException(
        'Unable to submit attendance correction request.',
      );
    }

    await this.notifyUserSafe(
      body.doctorId,
      'staff_attendance_correction_requested',
      'Attendance Correction Requested',
      `${staffRow.name} requested an attendance correction for ${body.attendanceDate}.`,
      '/doctor-dashboard/staff',
    );

    return data;
  }

  async staffApplyLeave(
    user: AuthUser,
    body: {
      doctorId: string;
      leaveType: string;
      fromDate: string;
      toDate: string;
      reason?: string;
    },
  ) {
    if (body.fromDate > body.toDate) {
      throw new BadRequestException(
        'Leave end date must be on or after its start date.',
      );
    }
    const { staffRow } = await this.resolveStaffRosterForDoctor(
      user,
      body.doctorId,
    );
    const daysCount = this.inclusiveDays(body.fromDate, body.toDate);
    const { data, error } = await this.supabase.admin
      .from('leave_requests')
      .insert({
        staff_id: staffRow.id,
        doctor_id: body.doctorId,
        leave_type: body.leaveType,
        from_date: body.fromDate,
        to_date: body.toDate,
        days_count: daysCount,
        reason: body.reason?.trim() || null,
        applied_by_staff: true,
      })
      .select('*')
      .single();
    if (error || !data) {
      throw new InternalServerErrorException(
        'Unable to submit leave application.',
      );
    }

    await this.notifyUserSafe(
      body.doctorId,
      'staff_leave_submitted',
      'New Staff Leave Request',
      `${staffRow.name} requested ${body.leaveType} (${body.fromDate} to ${body.toDate}).`,
      '/doctor-dashboard/staff',
    );

    return data;
  }

  async staffUpdateOwnTask(
    user: AuthUser,
    taskId: string,
    body: UpdateStaffTaskDto,
  ) {
    this.requireStaff(user);
    const { data: task } = await this.supabase.admin
      .from('staff_tasks')
      .select(
        'id, doctor_id, staff_id, staff:staff_members!staff_tasks_staff_id_fkey(staff_user_id)',
      )
      .eq('id', taskId)
      .maybeSingle();

    if (!task || (task.staff as any)?.staff_user_id !== user.id) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.status) {
      patch.status = body.status;
      patch.completed_at =
        body.status === 'Completed' ? new Date().toISOString() : null;
    }

    const { data, error } = await this.supabase.admin
      .from('staff_tasks')
      .update(patch)
      .eq('id', taskId)
      .select('*')
      .single();

    if (error || !data) {
      throw new InternalServerErrorException('Unable to update task.');
    }
    return data;
  }

  async staffTeamOverview(user: AuthUser, doctorId: string) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'dashboard',
      'view',
    );
    const today = new Date().toISOString().slice(0, 10);
    const [apptsRes, billingRes, tasksRes] = await Promise.all([
      hasModulePermission(
        membership.permissions_map,
        membership.permissions,
        'appointments',
        'view',
      )
        ? this.supabase.admin
            .from('appointments')
            .select('id, status, scheduled_date, scheduled_time, type')
            .eq('doctor_id', doctorId)
            .is('deleted_at', null)
            .gte('scheduled_date', today)
            .limit(50)
        : Promise.resolve({ data: [] }),
      hasModulePermission(
        membership.permissions_map,
        membership.permissions,
        'billing',
        'view',
      )
        ? this.supabase.admin
            .from('payments')
            .select('id, amount, status, created_at')
            .eq('doctor_id', doctorId)
            .order('created_at', { ascending: false })
            .limit(50)
        : Promise.resolve({ data: [] }),
      this.supabase.admin
        .from('staff_tasks')
        .select(
          'id, status, priority, due_date, staff:staff_members!staff_tasks_staff_id_fkey(staff_user_id)',
        )
        .eq('doctor_id', doctorId)
        .limit(100),
    ]);

    const appts = apptsRes.data || [];
    const billing = billingRes.data || [];
    const myTasks = ((tasksRes as any).data || []).filter(
      (t: any) => t.staff?.staff_user_id === user.id,
    );

    return {
      todayAppointments: appts.filter((a: any) => a.scheduled_date === today)
        .length,
      upcomingAppointments: appts.length,
      waitingQueue: appts.filter((a: any) => a.status === 'Waiting').length,
      pendingApprovals: appts.filter((a: any) => a.status === 'Requested')
        .length,
      billingRecordsCount: billing.length,
      pendingTasks: myTasks.filter(
        (t: any) => t.status !== 'Completed' && t.status !== 'Cancelled',
      ).length,
    };
  }

  async staffAppointments(user: AuthUser, doctorId: string) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'appointments',
      'view',
    );
    const { data, error } = await this.supabase.admin
      .from('appointments')
      .select(
        'id, patient_id, doctor_id, type, status, scheduled_date, scheduled_time, created_at, patient:profiles!appointments_patient_id_fkey(full_name, phone)',
      )
      .eq('doctor_id', doctorId)
      .is('deleted_at', null)
      .order('scheduled_date', { ascending: true })
      .order('scheduled_time', { ascending: true })
      .limit(200);
    if (error) {
      throw new InternalServerErrorException(
        'Unable to load authorized clinic appointments. Please retry.',
      );
    }
    const canSeeContact = hasModulePermission(
      membership.permissions_map,
      membership.permissions,
      'patients',
      'view',
    );
    const result = (data || []).map(({ patient, ...appointment }: any) => ({
      ...appointment,
      patientName: patient?.full_name || 'Patient',
      patientPhone: canSeeContact ? patient?.phone || null : null,
    }));
    await this.writeActivity(doctorId, user.id, 'appointments_viewed', {
      membershipId: membership.id,
      targetType: 'appointments',
      safeDetails: { recordCount: result.length },
    });
    return result;
  }

  async staffCreateAppointment(
    user: AuthUser,
    doctorId: string,
    body: StaffCreateAppointmentDto,
  ) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'appointments',
      'create',
    );
    const { data: patient } = await this.supabase.admin
      .from('profiles')
      .select('id, role')
      .eq('id', body.patientId)
      .eq('role', ProfileRole.PATIENT)
      .maybeSingle();
    if (!patient) throw new NotFoundException('Patient not found.');

    const { data, error } = await this.supabase.admin
      .from('appointments')
      .insert({
        doctor_id: doctorId,
        patient_id: body.patientId,
        scheduled_date: body.scheduledDate,
        scheduled_time: body.scheduledTime,
        type: body.type?.trim() || 'In-Clinic Consultation',
        status: 'Upcoming',
        notes: body.notes?.trim() || null,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw new InternalServerErrorException('Unable to create appointment.');
    }

    await this.writeActivity(doctorId, user.id, 'staff_appointment_created', {
      membershipId: membership.id,
      targetType: 'appointment',
      targetId: data.id,
      safeDetails: { scheduledDate: body.scheduledDate },
    });

    return data;
  }

  async staffUpdateAppointment(
    user: AuthUser,
    doctorId: string,
    appointmentId: string,
    body: StaffUpdateAppointmentDto,
  ) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'appointments',
      'edit',
    );
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.status) patch.status = body.status;
    if (body.scheduledDate) patch.scheduled_date = body.scheduledDate;
    if (body.scheduledTime) patch.scheduled_time = body.scheduledTime;
    if (body.notes !== undefined) patch.notes = body.notes.trim() || null;

    const { data, error } = await this.supabase.admin
      .from('appointments')
      .update(patch)
      .eq('id', appointmentId)
      .eq('doctor_id', doctorId)
      .is('deleted_at', null)
      .select('*')
      .maybeSingle();

    if (error || !data) {
      throw new NotFoundException('Appointment not found in this clinic.');
    }

    await this.writeActivity(doctorId, user.id, 'staff_appointment_updated', {
      membershipId: membership.id,
      targetType: 'appointment',
      targetId: appointmentId,
      safeDetails: { status: data.status },
    });

    return data;
  }

  async staffPatientsList(user: AuthUser, doctorId: string) {
    await this.requireStaffPermission(user, doctorId, 'patients', 'view');
    const { data, error } = await this.supabase.admin
      .from('appointments')
      .select(
        'patient_id, patient:profiles!appointments_patient_id_fkey(id, full_name, phone)',
      )
      .eq('doctor_id', doctorId)
      .is('deleted_at', null)
      .limit(200);
    if (error) {
      throw new InternalServerErrorException('Unable to load clinic patients.');
    }
    const seen = new Map<string, any>();
    for (const row of data || []) {
      const p: any = (row as any).patient;
      if (p?.id && !seen.has(p.id)) {
        seen.set(p.id, { id: p.id, full_name: p.full_name, phone: p.phone });
      }
    }
    return Array.from(seen.values());
  }

  async staffPatientBasic(user: AuthUser, doctorId: string, patientId: string) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'patients',
      'view',
    );
    const { data: careLink, error: linkError } = await this.supabase.admin
      .from('appointments')
      .select('id')
      .eq('doctor_id', doctorId)
      .eq('patient_id', patientId)
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();
    if (linkError) {
      throw new InternalServerErrorException(
        'Unable to verify the clinic patient relationship. Please retry.',
      );
    }
    if (!careLink) {
      throw new NotFoundException('Patient not found in this clinic.');
    }
    const { data: patient, error } = await this.supabase.admin
      .from('profiles')
      .select('id, full_name, phone, avatar_url')
      .eq('id', patientId)
      .eq('role', ProfileRole.PATIENT)
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Unable to load basic patient details. Please retry.',
      );
    }
    if (!patient) {
      throw new NotFoundException('Patient not found in this clinic.');
    }
    await this.writeActivity(
      doctorId,
      user.id,
      'patient_basic_details_viewed',
      {
        membershipId: membership.id,
        targetType: 'patient',
        targetId: patientId,
      },
    );
    return patient;
  }

  async staffBilling(user: AuthUser, doctorId: string) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'billing',
      'view',
    );
    const { data, error } = await this.supabase.admin
      .from('payments')
      .select(
        'id, appointment_id, amount, status, method, service, category, created_at',
      )
      .eq('doctor_id', doctorId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) {
      throw new InternalServerErrorException(
        'Unable to load clinic billing records. Please retry.',
      );
    }
    const result = data || [];
    await this.writeActivity(doctorId, user.id, 'billing_records_viewed', {
      membershipId: membership.id,
      targetType: 'billing',
      safeDetails: { recordCount: result.length },
    });
    return result;
  }

  async staffManagerOperations(user: AuthUser, doctorId: string) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'staff_management',
      'view',
    );
    const today = new Date().toISOString().slice(0, 10);
    const [rosterRes, attRes, leavesRes, correctionsRes] = await Promise.all([
      this.supabase.admin
        .from('staff_members')
        .select('id, name, role, department, shift, status, lifecycle_status')
        .eq('doctor_id', doctorId),
      this.supabase.admin
        .from('staff_attendance')
        .select('*')
        .eq('doctor_id', doctorId)
        .eq('attendance_date', today),
      this.supabase.admin
        .from('leave_requests')
        .select(
          '*, staff:staff_members!leave_requests_staff_id_fkey(id, name, role, department)',
        )
        .eq('doctor_id', doctorId)
        .eq('status', 'Pending')
        .order('created_at', { ascending: false }),
      this.supabase.admin
        .from('staff_attendance')
        .select(
          '*, staff:staff_members!staff_attendance_staff_id_fkey(id, name, role, department)',
        )
        .eq('doctor_id', doctorId)
        .eq('correction_status', 'Pending')
        .order('attendance_date', { ascending: false }),
    ]);

    await this.writeActivity(doctorId, user.id, 'manager_operations_viewed', {
      membershipId: membership.id,
      targetType: 'staff_management',
    });

    return {
      roster: rosterRes.data || [],
      todayAttendance: attRes.data || [],
      pendingLeaves: leavesRes.data || [],
      pendingCorrections: correctionsRes.data || [],
    };
  }

  async staffReviewLeave(
    user: AuthUser,
    doctorId: string,
    leaveId: string,
    status: string,
    reviewerNote?: string,
  ) {
    await this.requireStaffPermission(
      user,
      doctorId,
      'leave_management',
      'approve',
    );
    const selfRoster = await this.resolveStaffRosterForDoctor(user, doctorId);
    return this.updateLeaveForDoctor(
      doctorId,
      user.id,
      leaveId,
      status,
      reviewerNote,
      selfRoster.staffRow.id,
    );
  }

  async staffReviewCorrection(
    user: AuthUser,
    doctorId: string,
    attendanceId: string,
    decision: 'Approved' | 'Rejected',
  ) {
    await this.requireStaffPermission(user, doctorId, 'attendance', 'approve');
    const selfRoster = await this.resolveStaffRosterForDoctor(user, doctorId);
    return this.reviewAttendanceCorrectionForDoctor(
      doctorId,
      user.id,
      attendanceId,
      decision,
      selfRoster.staffRow.id,
    );
  }

  async acceptInvitation(token: string, password: string) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { data: invitation, error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .select(
        'id, doctor_id, email, full_name, designation, status, expires_at',
      )
      .eq('token_hash', tokenHash)
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Unable to verify invitation. Please retry.',
      );
    }
    if (!invitation || invitation.status !== 'pending') {
      throw new BadRequestException(
        'This invitation is invalid or has already been used.',
      );
    }
    if (new Date(invitation.expires_at).getTime() <= Date.now()) {
      await this.supabase.admin
        .from('doctor_staff_invitations')
        .update({ status: 'expired' })
        .eq('id', invitation.id);
      throw new BadRequestException(
        'This invitation has expired. Ask the doctor to send a new one.',
      );
    }

    const { data: authResult, error: authError } =
      await this.supabase.admin.auth.admin.createUser({
        email: invitation.email,
        password,
        email_confirm: true,
        user_metadata: { role: 'staff', full_name: invitation.full_name },
      });
    if (authError || !authResult.user) {
      if (authError?.message.toLowerCase().includes('already')) {
        throw new ConflictException(
          'An account already exists for this email. Sign in to HealNari and accept from your account.',
        );
      }
      throw new BadRequestException(
        'Unable to set up this staff account. Check the password and try again.',
      );
    }

    const { data: acceptedId, error: acceptError } =
      await this.supabase.admin.rpc('accept_doctor_staff_invitation', {
        p_token_hash: tokenHash,
        p_staff_user_id: authResult.user.id,
      });
    if (acceptError || !acceptedId) {
      await this.supabase.admin.auth.admin.deleteUser(authResult.user.id);
      throw new InternalServerErrorException(
        'Unable to activate the staff membership. Please contact the doctor and retry.',
      );
    }

    await this.notifyUserSafe(
      invitation.doctor_id,
      'staff_invitation_accepted',
      'Staff Invitation Accepted',
      `${invitation.full_name} accepted your invitation as ${invitation.designation}.`,
      '/doctor-dashboard/staff',
    );

    return { accepted: true, email: invitation.email };
  }

  async acceptInvitationForExistingStaff(user: AuthUser, token: string) {
    this.requireStaff(user);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { data: inviteMeta } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .select('doctor_id, full_name, designation')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    const { data, error } = await this.supabase.admin.rpc(
      'accept_doctor_staff_invitation',
      { p_token_hash: tokenHash, p_staff_user_id: user.id },
    );
    if (error || !data) {
      throw new BadRequestException(
        'This invitation is invalid, expired, or does not match your signed-in email.',
      );
    }

    if (inviteMeta?.doctor_id) {
      await this.notifyUserSafe(
        inviteMeta.doctor_id,
        'staff_invitation_accepted',
        'Staff Invitation Accepted',
        `${inviteMeta.full_name || user.profile.full_name} accepted your invitation as ${inviteMeta.designation || 'clinic staff'}.`,
        '/doctor-dashboard/staff',
      );
    }

    return { accepted: true };
  }

  async activity(user: AuthUser, limit = 50) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_activity')
      .select(
        'id, action, target_type, target_id, result, safe_details, created_at, actor:profiles!doctor_staff_activity_actor_user_id_fkey(full_name), membership:doctor_staff_memberships!doctor_staff_activity_membership_id_fkey(staff_email, designation)',
      )
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: false })
      .limit(Math.min(Math.max(limit, 1), 100));

    if (error && isMissingSchemaError(error)) {
      const legacy = await this.supabase.admin
        .from('doctor_staff_activity')
        .select(
          'id, action, safe_details, created_at, actor:profiles!doctor_staff_activity_actor_user_id_fkey(full_name), membership:doctor_staff_memberships!doctor_staff_activity_membership_id_fkey(staff_email, designation)',
        )
        .eq('doctor_id', user.id)
        .order('created_at', { ascending: false })
        .limit(Math.min(Math.max(limit, 1), 100));
      return legacy.data || [];
    }
    if (error) {
      throw new InternalServerErrorException(
        'Unable to load staff activity. Please retry.',
      );
    }
    return data || [];
  }
}
