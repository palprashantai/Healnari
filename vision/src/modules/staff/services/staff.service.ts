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
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { AuthUser } from '@/core/decorators/current-user.decorator';
import { ERROR_MESSAGES } from '@/core/constants/errors.constant';

export const STAFF_ROLE_PERMISSIONS = {
  receptionist: ['appointments.view', 'patients.basic.view'],
  clinic_assistant: ['appointments.view', 'patients.basic.view'],
  nurse: ['appointments.view', 'patients.basic.view'],
  billing: ['billing.view', 'payments.status.view'],
} as const;

export type StaffRoleKey = keyof typeof STAFF_ROLE_PERMISSIONS;

const STAFF_BASE_FIELDS =
  'id, doctor_id, name, email, role, shift, phone, status, joined_on, created_at, updated_at';

const STAFF_SELECT_FIELDS =
  'id, doctor_id, staff_user_id, employee_code, name, email, role, role_key, department, employment_type, shift, working_days, work_start_time, work_end_time, weekly_hours, salary_type, base_salary, allowances, default_deductions, salary_currency, pay_day, bank_account_holder, bank_name, bank_account_last4, bank_ifsc, upi_id, annual_leave_quota, phone, status, joined_on, notes, created_at, updated_at';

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

export interface CreateStaffInput {
  name: string;
  email: string;
  role: string;
  roleKey?: StaffRoleKey;
  shift: string;
  phone?: string;
  employeeCode?: string;
  department?: string;
  employmentType?: string;
  workingDays?: string[];
  workStartTime?: string;
  workEndTime?: string;
  weeklyHours?: number;
  salaryType?: string;
  baseSalary?: number;
  allowances?: number;
  defaultDeductions?: number;
  salaryCurrency?: string;
  payDay?: number;
  bankAccountHolder?: string;
  bankName?: string;
  bankAccountLast4?: string;
  bankIfsc?: string;
  upiId?: string;
  annualLeaveQuota?: number;
  joiningDate?: string;
  notes?: string;
  sendLoginEmail?: boolean;
}

export interface UpdateStaffInput {
  name?: string;
  email?: string;
  role?: string;
  roleKey?: StaffRoleKey;
  shift?: string;
  phone?: string;
  status?: string;
  employeeCode?: string;
  department?: string;
  employmentType?: string;
  workingDays?: string[];
  workStartTime?: string;
  workEndTime?: string;
  weeklyHours?: number;
  salaryType?: string;
  baseSalary?: number;
  allowances?: number;
  defaultDeductions?: number;
  salaryCurrency?: string;
  payDay?: number;
  bankAccountHolder?: string;
  bankName?: string;
  bankAccountLast4?: string;
  bankIfsc?: string;
  upiId?: string;
  annualLeaveQuota?: number;
  joiningDate?: string;
  notes?: string;
}

export interface InviteStaffInput {
  name: string;
  email: string;
  phone?: string;
  designation: string;
  roleKey: StaffRoleKey;
}

export interface MarkAttendanceInput {
  staffId: string;
  attendanceDate: string;
  status: string;
  checkInTime?: string;
  checkOutTime?: string;
  hoursWorked?: number;
  overtimeHours?: number;
  notes?: string;
}

export interface UpdatePayrollInput {
  bonus?: number;
  overtimePay?: number;
  deductions?: number;
  lossOfPayDeduction?: number;
  status?: 'Draft' | 'Processed' | 'Paid';
  paymentMethod?: 'Bank Transfer' | 'UPI' | 'Cash' | 'Cheque';
  paymentReference?: string;
  notes?: string;
}

@Injectable()
export class StaffService {
  private readonly logger = new Logger(StaffService.name);
  constructor(
    private readonly supabase: SupabaseService,
    private readonly emails: EmailService,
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

  private async requireStaffPermission(
    user: AuthUser,
    doctorId: string,
    permission: string,
  ) {
    this.requireStaff(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .select('id, permissions')
      .eq('doctor_id', doctorId)
      .eq('staff_user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Unable to verify clinic access. Please retry.',
      );
    }
    if (
      !data ||
      !Array.isArray(data.permissions) ||
      !data.permissions.includes(permission)
    ) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
    return data;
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
    if (normalized.includes('nurse')) return 'nurse';
    if (normalized.includes('bill') || normalized.includes('account'))
      return 'billing';
    if (normalized.includes('recept') || normalized.includes('front'))
      return 'receptionist';
    return 'clinic_assistant';
  }

  private rolePermissions(roleKey: StaffRoleKey) {
    return [...STAFF_ROLE_PERMISSIONS[roleKey]];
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

  private generateTemporaryPassword(): string {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const symbols = '@#$%';
    const pick = (pool: string) => pool[randomBytes(1)[0] % pool.length];
    const chars = [
      'H',
      'n',
      pick(symbols),
      pick(digits),
      ...Array.from({ length: 8 }, () => pick(letters + digits)),
    ];
    return chars.join('');
  }

  private parseTimeMinutes(hhmm?: string | null): number | null {
    if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  private computeHoursWorked(
    start?: string | null,
    end?: string | null,
    fallback = 0,
  ): number {
    const s = this.parseTimeMinutes(start);
    const e = this.parseTimeMinutes(end);
    if (s === null || e === null || e <= s) return fallback;
    return Math.round(((e - s) / 60) * 100) / 100;
  }

  private computeWeeklyHours(
    workingDays?: string[],
    start = '09:00',
    end = '17:00',
    explicit?: number,
  ): number {
    if (
      explicit !== undefined &&
      explicit !== null &&
      !Number.isNaN(explicit)
    ) {
      return Math.round(Number(explicit) * 100) / 100;
    }
    const daily = this.computeHoursWorked(start, end, 8);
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

  private formatMoney(amount: number, currency = 'INR'): string {
    try {
      return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency,
        maximumFractionDigits: 2,
      }).format(amount);
    } catch {
      return `${currency} ${amount.toFixed(2)}`;
    }
  }

  private async writeActivity(
    doctorId: string,
    actorUserId: string,
    action: string,
    values: {
      membershipId?: string;
      invitationId?: string;
      safeDetails?: Record<string, unknown>;
    } = {},
  ) {
    const { error } = await this.supabase.admin
      .from('doctor_staff_activity')
      .insert({
        doctor_id: doctorId,
        actor_user_id: actorUserId,
        membership_id: values.membershipId || null,
        invitation_id: values.invitationId || null,
        action,
        safe_details: values.safeDetails || {},
      });
    if (error) {
      this.logger.error(
        `Unable to record staff activity ${action} for doctor ${doctorId}: ${error.message}`,
      );
    }
  }

  private async provisionStaffLogin(
    doctorUser: AuthUser,
    staff: {
      id: string;
      name: string;
      email: string;
      role: string;
      role_key: StaffRoleKey;
      phone?: string | null;
      staff_user_id?: string | null;
    },
    resetPasswordForExisting = false,
  ): Promise<{
    staffUserId: string;
    tempPassword: string | null;
    membershipId: string | null;
  }> {
    const email = this.cleanEmail(staff.email);
    let staffUserId = staff.staff_user_id || null;
    let tempPassword: string | null = null;

    if (!staffUserId) {
      const { data: existingProfile, error: profileError } =
        await this.supabase.admin
          .from('profiles')
          .select('id, role')
          .ilike('email', email)
          .maybeSingle();
      if (profileError) {
        throw new InternalServerErrorException(
          'Unable to verify staff account status. Please retry.',
        );
      }
      if (existingProfile && existingProfile.role !== ProfileRole.STAFF) {
        throw new ConflictException(
          'This email belongs to a non-staff HealNari account (patient/doctor/admin). Use a dedicated work email.',
        );
      }
      if (existingProfile?.id) {
        staffUserId = existingProfile.id;
      }
    }

    if (!staffUserId) {
      tempPassword = this.generateTemporaryPassword();
      const { data: authResult, error: authError } =
        await this.supabase.admin.auth.admin.createUser({
          email,
          password: tempPassword,
          email_confirm: true,
          user_metadata: { role: 'staff', full_name: staff.name },
        });
      if (authError || !authResult.user) {
        throw new BadRequestException(
          authError?.message ||
            'Unable to provision login account for this staff email.',
        );
      }
      staffUserId = authResult.user.id;
      await this.supabase.admin
        .from('profiles')
        .update({
          full_name: staff.name,
          phone: staff.phone || null,
          role: 'staff',
        })
        .eq('id', staffUserId);
    } else if (resetPasswordForExisting) {
      tempPassword = this.generateTemporaryPassword();
      const { error: resetError } =
        await this.supabase.admin.auth.admin.updateUserById(staffUserId, {
          password: tempPassword,
          email_confirm: true,
        });
      if (resetError) {
        throw new InternalServerErrorException(
          'Unable to refresh login password for this staff account.',
        );
      }
    }

    const permissions = this.rolePermissions(staff.role_key);
    const { data: membership, error: membershipError } =
      await this.supabase.admin
        .from('doctor_staff_memberships')
        .upsert(
          {
            doctor_id: doctorUser.id,
            staff_user_id: staffUserId,
            staff_email: email,
            designation: staff.role,
            role_key: staff.role_key,
            permissions,
            status: 'active',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'doctor_id,staff_user_id' },
        )
        .select('id')
        .maybeSingle();

    if (membershipError) {
      this.logger.warn(
        `Could not upsert doctor_staff_memberships for staff ${staff.id}: ${membershipError.message}`,
      );
    }

    await this.supabase.admin
      .from('staff_members')
      .update({
        staff_user_id: staffUserId,
        role_key: staff.role_key,
      })
      .eq('id', staff.id)
      .eq('doctor_id', doctorUser.id);

    return {
      staffUserId,
      tempPassword,
      membershipId: membership?.id || null,
    };
  }

  private async sendStaffCredentialsEmail(params: {
    doctorName: string;
    staff: {
      id: string;
      name: string;
      email: string;
      role: string;
      department?: string;
      shift: string;
      working_days?: string[];
      work_start_time?: string;
      work_end_time?: string;
      salary_type?: string;
      base_salary?: number;
      allowances?: number;
      salary_currency?: string;
      joined_on?: string;
      employee_code?: string;
    };
    tempPassword: string | null;
    isReset?: boolean;
  }): Promise<boolean> {
    const { doctorName, staff, tempPassword, isReset = false } = params;
    const loginUrl = `${this.clientBaseUrl()}/login`;
    const grossSalary =
      Number(staff.base_salary || 0) + Number(staff.allowances || 0);
    const currency = staff.salary_currency || 'INR';
    const workingDaysStr =
      Array.isArray(staff.working_days) && staff.working_days.length
        ? staff.working_days.join(', ')
        : 'Mon–Sat';
    const timingStr =
      staff.work_start_time && staff.work_end_time
        ? `${staff.work_start_time} – ${staff.work_end_time}`
        : staff.shift;

    const subject = isReset
      ? `Updated HealNari Staff Login Details — ${doctorName}`
      : `Welcome to ${doctorName} on HealNari — Your Staff Login Details`;

    const passwordHtml = tempPassword
      ? `<p style="margin:6px 0;"><strong>Temporary Password:</strong> <code style="background:#FFFFFF;border:1px solid #C8D9CE;padding:3px 8px;border-radius:6px;font-size:14px;color:#244C40;">${this.escapeHtml(tempPassword)}</code></p>
         <p style="margin:6px 0 0 0;font-size:12px;color:#58685F;">For security, please change your password after signing in.</p>`
      : `<p style="margin:6px 0 0 0;font-size:13px;color:#26352F;">Sign in using your existing HealNari password (or select <em>Forgot Password</em> on the login screen if needed).</p>`;

    const compensationRow =
      grossSalary > 0
        ? `<tr><td style="padding:6px 0;color:#58685F;">Compensation (${this.escapeHtml(staff.salary_type || 'Monthly')})</td><td style="padding:6px 0;font-weight:700;text-align:right;color:#26352F;">${this.escapeHtml(this.formatMoney(grossSalary, currency))}</td></tr>`
        : '';

    const html = `
      <h2 style="margin:0 0 12px 0;color:#244C40;font-size:20px;">Welcome to the Clinic Team, ${this.escapeHtml(staff.name)}!</h2>
      <p style="margin:0 0 16px 0;color:#26352F;font-size:14px;line-height:1.6;">
        <strong>${this.escapeHtml(doctorName)}</strong> has added you to their clinic HRMS &amp; portal as <strong>${this.escapeHtml(staff.role)}</strong>${staff.department ? ` (${this.escapeHtml(staff.department)})` : ''}.
      </p>
      <div style="background:#F6F4EC;border:1px solid #E5E9E3;border-radius:12px;padding:16px 18px;margin-bottom:18px;">
        <p style="margin:0 0 8px 0;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#244C40;">Your Portal Login Details</p>
        <p style="margin:6px 0;font-size:14px;color:#26352F;"><strong>Login URL:</strong> <a href="${loginUrl}" style="color:#244C40;font-weight:600;">${loginUrl}</a></p>
        <p style="margin:6px 0;font-size:14px;color:#26352F;"><strong>Work Email:</strong> ${this.escapeHtml(staff.email)}</p>
        ${passwordHtml}
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;border-top:1px solid #E5E9E3;border-bottom:1px solid #E5E9E3;margin-bottom:18px;">
        ${staff.employee_code ? `<tr><td style="padding:6px 0;color:#58685F;">Employee Code</td><td style="padding:6px 0;font-weight:700;text-align:right;color:#26352F;">${this.escapeHtml(staff.employee_code)}</td></tr>` : ''}
        <tr><td style="padding:6px 0;color:#58685F;">Shift &amp; Timings</td><td style="padding:6px 0;font-weight:700;text-align:right;color:#26352F;">${this.escapeHtml(staff.shift)} (${this.escapeHtml(timingStr)})</td></tr>
        <tr><td style="padding:6px 0;color:#58685F;">Working Days</td><td style="padding:6px 0;font-weight:700;text-align:right;color:#26352F;">${this.escapeHtml(workingDaysStr)}</td></tr>
        ${compensationRow}
      </table>
      <p style="margin:0;">
        <a href="${loginUrl}" style="display:inline-block;background:#244C40;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">Sign in to HealNari Staff Portal</a>
      </p>
    `;

    const text = [
      `Hello ${staff.name},`,
      `${doctorName} added you to HealNari Clinic HRMS as ${staff.role}.`,
      `Login URL: ${loginUrl}`,
      `Email: ${staff.email}`,
      tempPassword
        ? `Temporary Password: ${tempPassword} (please change it after logging in)`
        : `Sign in using your existing HealNari password.`,
      `Working Days: ${workingDaysStr} (${timingStr})`,
      grossSalary > 0
        ? `Compensation (${staff.salary_type || 'Monthly'}): ${this.formatMoney(grossSalary, currency)}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    return this.emails.sendMail({
      to: staff.email,
      subject,
      text,
      html,
      event: isReset
        ? 'doctor_staff_credentials_reset'
        : 'doctor_staff_welcome',
      entityType: 'staff_member',
      entityId: staff.id,
    });
  }

  async list(user: AuthUser): Promise<any[]> {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('staff_members')
      .select(STAFF_SELECT_FIELDS)
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: true });
    if (error && isMissingSchemaError(error)) {
      this.logger.warn(
        `HRMS columns missing on staff_members (${error.message}); falling back to base roster fields until 0101_doctor_clinic_hrms.sql is applied.`,
      );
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

  async create(user: AuthUser, body: CreateStaffInput) {
    this.requireDoctor(user);
    if (user.profile.status && user.profile.status !== 'Active') {
      throw new ForbiddenException(
        'Suspended doctor accounts cannot onboard staff.',
      );
    }

    const email = this.cleanEmail(body.email);
    const roleKey = this.inferRoleKey(body.role, body.roleKey);

    // Pre-check that email does not belong to a non-staff role before inserting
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
    const weeklyHours = this.computeWeeklyHours(
      workingDays,
      workStartTime,
      workEndTime,
      body.weeklyHours,
    );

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
        shift: body.shift.trim(),
        working_days: workingDays,
        work_start_time: workStartTime,
        work_end_time: workEndTime,
        weekly_hours: weeklyHours,
        salary_type: body.salaryType || 'Monthly',
        base_salary: Number(body.baseSalary || 0),
        allowances: Number(body.allowances || 0),
        default_deductions: Number(body.defaultDeductions || 0),
        salary_currency: (body.salaryCurrency || 'INR').toUpperCase(),
        pay_day: Number(body.payDay || 1),
        bank_account_holder: body.bankAccountHolder?.trim() || null,
        bank_name: body.bankName?.trim() || null,
        bank_account_last4: body.bankAccountLast4?.trim() || null,
        bank_ifsc: body.bankIfsc?.trim().toUpperCase() || null,
        upi_id: body.upiId?.trim() || null,
        annual_leave_quota:
          body.annualLeaveQuota !== undefined
            ? Number(body.annualLeaveQuota)
            : 18,
        joined_on: body.joiningDate || undefined,
        phone: body.phone?.trim() || null,
        notes: body.notes?.trim() || null,
      })
      .select(STAFF_SELECT_FIELDS)
      .maybeSingle();

    let hrmsSchemaMissing = false;
    if (error && isMissingSchemaError(error)) {
      this.logger.warn(
        `HRMS migration 0101_doctor_clinic_hrms.sql not yet applied (${error.code}: ${error.message}); inserting base staff row so login provisioning still succeeds.`,
      );
      hrmsSchemaMissing = true;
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

    let emailSent = false;
    let accountProvisioned = false;
    let loginWarning: string | null = hrmsSchemaMissing
      ? 'Staff added & login processed. Run migration 0101_doctor_clinic_hrms.sql in Supabase to persist salary, working days, attendance, and payroll.'
      : null;
    let membershipId: string | null = null;

    if (body.sendLoginEmail !== false) {
      try {
        const provisioned = await this.provisionStaffLogin(
          user,
          {
            id: data.id,
            name: data.name,
            email: data.email,
            role: data.role,
            role_key: roleKey,
            phone: data.phone,
            staff_user_id: data.staff_user_id,
          },
          false,
        );
        data.staff_user_id = provisioned.staffUserId;
        membershipId = provisioned.membershipId;
        accountProvisioned = true;

        emailSent = await this.sendStaffCredentialsEmail({
          doctorName: user.profile.full_name || 'Your Clinic Doctor',
          staff: data,
          tempPassword: provisioned.tempPassword,
          isReset: false,
        });
        if (!emailSent) {
          loginWarning =
            'Staff record & login were created, but the email could not be delivered. Use Resend Login Details to try again.';
        }
      } catch (err: any) {
        this.logger.warn(
          `Staff ${data.id} created on roster, but login provisioning failed: ${err?.message}`,
        );
        loginWarning =
          err?.message ||
          'Staff added to HRMS, but login account provisioning failed.';
      }
    }

    await this.writeActivity(user.id, user.id, 'roster_member_added', {
      membershipId: membershipId || undefined,
      safeDetails: {
        role: body.role.trim(),
        roleKey,
        accountProvisioned,
        emailSent,
      },
    });

    return {
      ...data,
      emailSent,
      accountProvisioned,
      loginWarning,
    };
  }

  async sendLoginCredentials(user: AuthUser, id: string) {
    this.requireDoctor(user);
    const staff = await this.ownStaff(user, id);
    if (!staff.email) {
      throw new BadRequestException(
        'Add a work email address to this staff profile before sending login details.',
      );
    }

    const roleKey = this.inferRoleKey(staff.role, staff.role_key);
    const provisioned = await this.provisionStaffLogin(
      user,
      {
        id: staff.id,
        name: staff.name,
        email: staff.email,
        role: staff.role,
        role_key: roleKey,
        phone: staff.phone,
        staff_user_id: staff.staff_user_id,
      },
      true,
    );

    const sent = await this.sendStaffCredentialsEmail({
      doctorName: user.profile.full_name || 'Your Clinic Doctor',
      staff,
      tempPassword: provisioned.tempPassword,
      isReset: true,
    });
    if (!sent) {
      throw new InternalServerErrorException(
        'Credentials were refreshed, but email delivery failed. Check SMTP settings and retry.',
      );
    }

    await this.writeActivity(user.id, user.id, 'login_credentials_emailed', {
      membershipId: provisioned.membershipId || undefined,
      safeDetails: { staffId: staff.id },
    });

    return {
      id: staff.id,
      email: staff.email,
      staffUserId: provisioned.staffUserId,
      emailSent: true,
    };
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

  async update(user: AuthUser, id: string, body: UpdateStaffInput) {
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
          'This staff account is linked to its login email. Revoke the membership and invite the new email address.',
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
    if (body.workingDays !== undefined) patch.working_days = body.workingDays;
    if (body.workStartTime !== undefined)
      patch.work_start_time = body.workStartTime;
    if (body.workEndTime !== undefined) patch.work_end_time = body.workEndTime;
    if (
      body.weeklyHours !== undefined ||
      body.workingDays !== undefined ||
      body.workStartTime !== undefined ||
      body.workEndTime !== undefined
    ) {
      patch.weekly_hours = this.computeWeeklyHours(
        body.workingDays ?? existingStaff.working_days,
        body.workStartTime ?? existingStaff.work_start_time,
        body.workEndTime ?? existingStaff.work_end_time,
        body.weeklyHours,
      );
    }
    if (body.salaryType !== undefined) patch.salary_type = body.salaryType;
    if (body.baseSalary !== undefined)
      patch.base_salary = Number(body.baseSalary);
    if (body.allowances !== undefined)
      patch.allowances = Number(body.allowances);
    if (body.defaultDeductions !== undefined)
      patch.default_deductions = Number(body.defaultDeductions);
    if (body.salaryCurrency !== undefined)
      patch.salary_currency = body.salaryCurrency.toUpperCase();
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
    if (body.annualLeaveQuota !== undefined)
      patch.annual_leave_quota = Number(body.annualLeaveQuota);
    if (body.joiningDate !== undefined) patch.joined_on = body.joiningDate;
    if (body.notes !== undefined) patch.notes = body.notes.trim() || null;

    const { data, error } = await this.supabase.admin
      .from('staff_members')
      .update(patch)
      .eq('id', id)
      .eq('doctor_id', user.id)
      .select(STAFF_SELECT_FIELDS)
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

    // Sync membership designation / role permissions / status if linked
    if (
      existingStaff.staff_user_id &&
      (body.roleKey !== undefined ||
        body.role !== undefined ||
        body.status !== undefined)
    ) {
      const mPatch: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (body.role !== undefined) mPatch.designation = body.role.trim();
      if (body.roleKey !== undefined) {
        mPatch.role_key = body.roleKey;
        mPatch.permissions = this.rolePermissions(body.roleKey);
      }
      if (body.status !== undefined) {
        mPatch.status = body.status === 'Off Duty' ? 'inactive' : 'active';
      }
      await this.supabase.admin
        .from('doctor_staff_memberships')
        .update(mPatch)
        .eq('doctor_id', user.id)
        .eq('staff_user_id', existingStaff.staff_user_id);
    }

    await this.writeActivity(user.id, user.id, 'roster_member_updated', {
      safeDetails: { staffId: id },
    });
    return data;
  }

  async remove(user: AuthUser, id: string) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin.rpc(
      'deactivate_doctor_staff_roster_entry',
      { p_doctor_id: user.id, p_roster_staff_id: id, p_actor_user_id: user.id },
    );
    if (error) {
      throw new InternalServerErrorException(
        'Unable to deactivate staff or revoke clinic access. Please retry.',
      );
    }
    return { id, status: 'Off Duty', revokedMemberships: data || 0 };
  }

  // ── Attendance & Working Hours ──────────────────────────────────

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
    if (error && isMissingSchemaError(error)) {
      this.logger.warn(
        `staff_attendance table not available yet (${error.message}); run 0101_doctor_clinic_hrms.sql.`,
      );
      return [];
    }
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

  async markAttendance(user: AuthUser, body: MarkAttendanceInput) {
    this.requireDoctor(user);
    const staff = await this.ownStaff(user, body.staffId);
    const checkIn =
      body.checkInTime ??
      (body.status === 'Present' || body.status === 'Half Day'
        ? staff.work_start_time || '09:00'
        : null);
    const checkOut =
      body.checkOutTime ??
      (body.status === 'Present' ? staff.work_end_time || '17:00' : null);
    const defaultHours =
      body.status === 'Present'
        ? this.computeHoursWorked(checkIn, checkOut, 8)
        : body.status === 'Half Day'
          ? 4
          : 0;
    const hoursWorked =
      body.hoursWorked !== undefined ? Number(body.hoursWorked) : defaultHours;
    const scheduledDaily = this.computeHoursWorked(
      staff.work_start_time || '09:00',
      staff.work_end_time || '17:00',
      8,
    );
    const overtimeHours =
      body.overtimeHours !== undefined
        ? Number(body.overtimeHours)
        : Math.max(0, Math.round((hoursWorked - scheduledDaily) * 100) / 100);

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

  // ── Payroll & Salary Slips ──────────────────────────────────────

  async listPayroll(user: AuthUser, month?: string) {
    this.requireDoctor(user);
    let query = this.supabase.admin
      .from('staff_payroll')
      .select(
        '*, staff:staff_members!staff_payroll_staff_id_fkey(id, name, email, role, department, employee_code, shift, salary_type, bank_name, bank_account_last4, upi_id)',
      )
      .eq('doctor_id', user.id)
      .order('pay_period', { ascending: false })
      .order('created_at', { ascending: true });

    if (month) {
      if (!/^\d{4}-\d{2}$/.test(month)) {
        throw new BadRequestException(
          'Invalid month format (expected YYYY-MM).',
        );
      }
      query = query.eq('pay_period', month);
    }

    const { data, error } = await query;
    if (error && isMissingSchemaError(error)) {
      this.logger.warn(
        `staff_payroll table not available yet (${error.message}); run 0101_doctor_clinic_hrms.sql.`,
      );
      return [];
    }
    if (error) {
      this.logger.error(
        `Failed to list staff_payroll: ${error.code} ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to load payroll records. Please retry.',
      );
    }
    return (data || []).map(({ staff, ...row }) => ({
      ...row,
      staffName: staff?.name || 'Staff',
      staffEmail: staff?.email || null,
      staffRole: staff?.role || '',
      staffDepartment: staff?.department || '',
      employeeCode: staff?.employee_code || '',
      staffProfile: staff || null,
    }));
  }

  async generatePayroll(user: AuthUser, month: string, staffId?: string) {
    this.requireDoctor(user);
    if (!/^\d{4}-\d{2}$/.test(month)) {
      throw new BadRequestException('Invalid month format (expected YYYY-MM).');
    }

    const [yr, mo] = month.split('-').map(Number);
    const daysInMonth = new Date(yr, mo, 0).getDate();
    const monthStart = `${month}-01`;
    const monthEnd = `${month}-${String(daysInMonth).padStart(2, '0')}`;

    const roster = await this.list(user);
    const targets = staffId
      ? roster.filter((s) => s.id === staffId)
      : roster.filter(
          (s) => s.status === 'On Duty' || Number(s.base_salary || 0) > 0,
        );
    if (targets.length === 0) {
      throw new BadRequestException(
        'No eligible staff members found for payroll.',
      );
    }

    const [attendanceRows, existingPayroll] = await Promise.all([
      this.listAttendance(user, { month }),
      this.listPayroll(user, month),
    ]);

    const existingMap = new Map(existingPayroll.map((p) => [p.staff_id, p]));
    const attendanceByStaff = new Map<string, any[]>();
    for (const row of attendanceRows) {
      const list = attendanceByStaff.get(row.staff_id) || [];
      list.push(row);
      attendanceByStaff.set(row.staff_id, list);
    }

    const generated: any[] = [];
    for (const member of targets) {
      const existing = existingMap.get(member.id);
      if (existing?.status === 'Paid') {
        generated.push(existing);
        continue;
      }

      const logs = attendanceByStaff.get(member.id) || [];
      const presentCount = logs.filter((l) => l.status === 'Present').length;
      const halfCount = logs.filter((l) => l.status === 'Half Day').length;
      const leaveCount = logs.filter((l) => l.status === 'On Leave').length;
      const absentCount = logs.filter((l) => l.status === 'Absent').length;
      const overtimeHrs = logs.reduce(
        (acc, l) => acc + Number(l.overtime_hours || 0),
        0,
      );

      const scheduledDaysPerWeek =
        Array.isArray(member.working_days) && member.working_days.length > 0
          ? member.working_days.length
          : 6;
      const workingDaysInMonth = Math.max(
        1,
        Math.round((daysInMonth / 7) * scheduledDaysPerWeek),
      );

      const baseSalary = Number(member.base_salary || 0);
      const allowances = Number(member.allowances || 0);
      const deductions = existing
        ? Number(existing.deductions || 0)
        : Number(member.default_deductions || 0);
      const bonus = existing ? Number(existing.bonus || 0) : 0;
      const overtimePay = existing ? Number(existing.overtime_pay || 0) : 0;

      const lopDeduction =
        member.salary_type === 'Monthly' && baseSalary > 0 && absentCount > 0
          ? Math.round((baseSalary / workingDaysInMonth) * absentCount * 100) /
            100
          : 0;

      const netSalary = Math.max(
        0,
        Math.round(
          (baseSalary +
            allowances +
            bonus +
            overtimePay -
            deductions -
            lopDeduction) *
            100,
        ) / 100,
      );

      const { data: saved, error } = await this.supabase.admin
        .from('staff_payroll')
        .upsert(
          {
            doctor_id: user.id,
            staff_id: member.id,
            pay_period: month,
            salary_currency: member.salary_currency || 'INR',
            base_salary: baseSalary,
            allowances,
            bonus,
            overtime_pay: overtimePay,
            deductions,
            loss_of_pay_deduction: lopDeduction,
            net_salary: netSalary,
            working_days_in_month: workingDaysInMonth,
            present_days: presentCount + halfCount * 0.5,
            half_days: halfCount,
            leave_days: leaveCount,
            absent_days: absentCount,
            overtime_hours: Math.round(overtimeHrs * 100) / 100,
            status: existing?.status || 'Draft',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'staff_id,pay_period' },
        )
        .select('*')
        .single();

      if (error || !saved) {
        throw new InternalServerErrorException(
          `Unable to generate payroll for ${member.name}: ${error?.message || ''}`,
        );
      }
      generated.push(saved);
    }

    await this.writeActivity(user.id, user.id, 'payroll_generated', {
      safeDetails: {
        month,
        count: generated.length,
        periodRange: `${monthStart}..${monthEnd}`,
      },
    });

    return this.listPayroll(user, month);
  }

  async updatePayroll(user: AuthUser, id: string, body: UpdatePayrollInput) {
    this.requireDoctor(user);
    const { data: existing, error: findErr } = await this.supabase.admin
      .from('staff_payroll')
      .select(
        '*, staff:staff_members!staff_payroll_staff_id_fkey(id, name, email, role)',
      )
      .eq('id', id)
      .eq('doctor_id', user.id)
      .maybeSingle();
    if (findErr) {
      throw new InternalServerErrorException('Unable to load payroll record.');
    }
    if (!existing) throw new NotFoundException('Payroll record not found.');

    const bonus =
      body.bonus !== undefined
        ? Number(body.bonus)
        : Number(existing.bonus || 0);
    const overtimePay =
      body.overtimePay !== undefined
        ? Number(body.overtimePay)
        : Number(existing.overtime_pay || 0);
    const deductions =
      body.deductions !== undefined
        ? Number(body.deductions)
        : Number(existing.deductions || 0);
    const lop =
      body.lossOfPayDeduction !== undefined
        ? Number(body.lossOfPayDeduction)
        : Number(existing.loss_of_pay_deduction || 0);

    const netSalary = Math.max(
      0,
      Math.round(
        (Number(existing.base_salary || 0) +
          Number(existing.allowances || 0) +
          bonus +
          overtimePay -
          deductions -
          lop) *
          100,
      ) / 100,
    );

    const patch: Record<string, unknown> = {
      bonus,
      overtime_pay: overtimePay,
      deductions,
      loss_of_pay_deduction: lop,
      net_salary: netSalary,
      updated_at: new Date().toISOString(),
    };
    if (body.status) patch.status = body.status;
    if (body.paymentMethod) patch.payment_method = body.paymentMethod;
    if (body.paymentReference !== undefined)
      patch.payment_reference = body.paymentReference.trim() || null;
    if (body.notes !== undefined) patch.notes = body.notes.trim() || null;
    if (body.status === 'Paid' && !existing.paid_at) {
      patch.paid_at = new Date().toISOString();
    }

    const { data: updated, error } = await this.supabase.admin
      .from('staff_payroll')
      .update(patch)
      .eq('id', id)
      .eq('doctor_id', user.id)
      .select('*')
      .single();

    if (error || !updated) {
      throw new InternalServerErrorException(
        'Unable to update payroll record.',
      );
    }

    const staffInfo = existing.staff;
    if (
      body.status === 'Paid' &&
      existing.status !== 'Paid' &&
      staffInfo?.email
    ) {
      const formattedNet = this.formatMoney(
        netSalary,
        updated.salary_currency || 'INR',
      );
      await this.emails.sendMail({
        to: staffInfo.email,
        subject: `Salary Paid for ${updated.pay_period} — HealNari Clinic HRMS`,
        text: `Hello ${staffInfo.name}, your salary of ${formattedNet} for ${updated.pay_period} has been marked Paid (${updated.payment_method || 'Bank Transfer'}). Sign in to HealNari Staff Portal to view your payslip.`,
        html: `<p>Hello <strong>${this.escapeHtml(staffInfo.name)}</strong>,</p><p>Your salary for <strong>${this.escapeHtml(updated.pay_period)}</strong> has been marked as <strong>Paid</strong>.</p><p><strong>Net Amount:</strong> ${this.escapeHtml(formattedNet)}<br/><strong>Payment Method:</strong> ${this.escapeHtml(updated.payment_method || 'Bank Transfer')}${updated.payment_reference ? `<br/><strong>Reference:</strong> ${this.escapeHtml(updated.payment_reference)}` : ''}</p><p><a href="${this.clientBaseUrl()}/staff-dashboard">View your payslip in HealNari</a></p>`,
        event: 'staff_salary_paid',
        entityType: 'staff_payroll',
        entityId: updated.id,
      });
    }

    await this.writeActivity(user.id, user.id, 'payroll_updated', {
      safeDetails: {
        payrollId: updated.id,
        payPeriod: updated.pay_period,
        status: updated.status,
      },
    });

    return updated;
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
    const { data, error } = await this.supabase.admin
      .from('leave_requests')
      .update({
        status,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
        reviewer_note: reviewerNote?.trim() || null,
      })
      .eq('id', id)
      .eq('doctor_id', user.id)
      .select('*')
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Unable to update leave request. Please retry.',
      );
    }
    if (!data) throw new NotFoundException(ERROR_MESSAGES.LEAVE_NOT_FOUND);

    // Sync approved leave days into daily attendance cleanly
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
            doctor_id: user.id,
            staff_id: data.staff_id,
            attendance_date: dateStr,
            status: 'On Leave',
            hours_worked: 0,
            overtime_hours: 0,
            marked_by: user.id,
            notes: `${data.leave_type} (Approved)`,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'staff_id,attendance_date' },
        );
      }
    }

    return data;
  }

  // ── Summary & Invitations ───────────────────────────────────────

  async summary(user: AuthUser) {
    this.requireDoctor(user);
    const currentMonth = new Date().toISOString().slice(0, 7);
    const [staffResult, inviteResult, payrollResult] = await Promise.all([
      this.supabase.admin
        .from('staff_members')
        .select('id, status, base_salary, allowances, salary_currency')
        .eq('doctor_id', user.id),
      this.supabase.admin
        .from('doctor_staff_invitations')
        .select('id, status, expires_at')
        .eq('doctor_id', user.id),
      this.supabase.admin
        .from('staff_payroll')
        .select('id, status, net_salary')
        .eq('doctor_id', user.id)
        .eq('pay_period', currentMonth),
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
    const staff = staffRows;
    const invitations = inviteResult.data || [];
    const payrollRows = payrollResult.error ? [] : payrollResult.data || [];
    const monthlyBudget = staff
      .filter((s) => s.status === 'On Duty')
      .reduce(
        (sum, s) =>
          sum + Number(s.base_salary || 0) + Number(s.allowances || 0),
        0,
      );

    return {
      total: staff.length,
      active: staff.filter((item) => item.status === 'On Duty').length,
      inactive: staff.filter((item) => item.status !== 'On Duty').length,
      pendingInvitations: invitations.filter(
        (item) =>
          item.status === 'pending' &&
          new Date(item.expires_at).getTime() > Date.now(),
      ).length,
      monthlyPayrollBudget: Math.round(monthlyBudget * 100) / 100,
      paidThisMonth: payrollRows
        .filter((p) => p.status === 'Paid')
        .reduce((sum, p) => sum + Number(p.net_salary || 0), 0),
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
        'id, email, full_name, designation, role_key, status, expires_at, created_at',
      )
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: false });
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
        'id, staff_user_id, staff_email, designation, role_key, permissions, status, joined_on, created_at, staff:profiles!doctor_staff_memberships_staff_user_id_fkey(full_name, avatar_url)',
      )
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: true });
    if (error) {
      throw new InternalServerErrorException(
        'Unable to load staff memberships. Please retry.',
      );
    }
    return (data || []).map(({ staff, ...membership }) => ({
      ...membership,
      fullName: (staff as any)?.full_name || membership.staff_email,
      avatarUrl: (staff as any)?.avatar_url || null,
      canManage: Boolean(
        user.profile.kyc_verified &&
        (!user.profile.status || user.profile.status === 'Active'),
      ),
    }));
  }

  async updateMembership(
    user: AuthUser,
    id: string,
    body: {
      roleKey?: StaffRoleKey;
      status?: 'active' | 'inactive' | 'revoked';
    },
  ) {
    this.requireVerifiedDoctor(user);
    if (!body.roleKey && !body.status) {
      throw new BadRequestException(
        'Choose a role or membership status to update.',
      );
    }
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.roleKey) {
      patch.role_key = body.roleKey;
      patch.permissions = this.rolePermissions(body.roleKey);
    }
    if (body.status) patch.status = body.status;
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .update(patch)
      .eq('id', id)
      .eq('doctor_id', user.id)
      .select(
        'id, staff_user_id, staff_email, designation, role_key, permissions, status, joined_on',
      )
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Unable to update staff membership. Please retry.',
      );
    }
    if (!data) throw new NotFoundException('Staff membership not found.');
    await this.writeActivity(
      user.id,
      user.id,
      body.roleKey ? 'membership_role_changed' : 'membership_status_changed',
      {
        membershipId: id,
        safeDetails: { roleKey: data.role_key, status: data.status },
      },
    );
    return data;
  }

  async invite(user: AuthUser, body: InviteStaffInput) {
    this.requireVerifiedDoctor(user);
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

    const { data: rosterMatch } = await this.supabase.admin
      .from('staff_members')
      .select('id')
      .eq('doctor_id', user.id)
      .ilike('email', email)
      .maybeSingle();
    if (rosterMatch && !existingProfile) {
      throw new ConflictException(
        'This email is already on your clinic roster.',
      );
    }

    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { data: invitation, error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .insert({
        doctor_id: user.id,
        email,
        full_name: body.name.trim(),
        phone: body.phone?.trim() || null,
        designation: body.designation.trim(),
        role_key: body.roleKey,
        permissions: this.rolePermissions(body.roleKey),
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
    const sent = await this.emails.sendMail({
      to: email,
      subject: `${user.profile.full_name || 'Your clinic'} invited you to HealNari`,
      text: `You have been invited to join ${user.profile.full_name || 'a clinic'} on HealNari as ${body.designation}. This invitation expires in 7 days. Open this secure link to set up your account: ${link}`,
      html: `<p>${this.escapeHtml(user.profile.full_name || 'A clinic')} invited you to join HealNari as <strong>${this.escapeHtml(body.designation)}</strong>.</p><p>This secure invitation expires in 7 days.</p><p><a href="${link}">Accept invitation and set up your account</a></p>`,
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
      safeDetails: { roleKey: body.roleKey },
    });
    return invitation;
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
      subject: `Your HealNari clinic invitation was renewed`,
      text: `You have been invited to join ${user.profile.full_name || 'a clinic'} on HealNari as ${invite.designation}. This invitation expires in 7 days. Set up your account here: ${link}`,
      html: `<p>Your invitation to join ${this.escapeHtml(user.profile.full_name || 'a clinic')} as <strong>${this.escapeHtml(invite.designation)}</strong> has been renewed.</p><p>This secure link expires in 7 days.</p><p><a href="${link}">Accept invitation</a></p>`,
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
    });
    return { id: invite.id, status: 'pending' };
  }

  // ── Staff Portal & Self-Service HRMS ─────────────────────────────

  async memberships(user: AuthUser) {
    this.requireStaff(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .select(
        'id, doctor_id, designation, role_key, permissions, status, joined_on, doctor:profiles!doctor_staff_memberships_doctor_id_fkey(full_name, specialty)',
      )
      .eq('staff_user_id', user.id)
      .eq('status', 'active')
      .order('created_at', { ascending: true });
    if (error) {
      throw new InternalServerErrorException(
        'Unable to load your clinic memberships. Please retry.',
      );
    }
    return (data || []).map(({ doctor, ...membership }) => ({
      ...membership,
      doctorName: (doctor as any)?.full_name || 'Clinic',
      doctorSpecialty: (doctor as any)?.specialty || null,
    }));
  }

  private async resolveStaffRosterForDoctor(user: AuthUser, doctorId: string) {
    this.requireStaff(user);
    const { data: membership, error: memErr } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .select('id, doctor_id, staff_email')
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

      const [attendanceRes, leaveRes, payrollRes] = await Promise.all([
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
          .from('staff_payroll')
          .select('*')
          .eq('staff_id', staffRow.id)
          .in('status', ['Processed', 'Paid'])
          .order('pay_period', { ascending: false })
          .limit(12),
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
        attendance: attendanceRes.data || [],
        leaves,
        approvedLeaveDays,
        remainingLeaveDays: Math.max(
          0,
          Number(staffRow.annual_leave_quota || 18) - approvedLeaveDays,
        ),
        payslips: payrollRes.data || [],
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
        ? this.computeHoursWorked(checkInTime, checkOutTime, 0)
        : existing?.hours_worked || 0;
    const scheduledDaily = this.computeHoursWorked(
      staffRow.work_start_time || '09:00',
      staffRow.work_end_time || '17:00',
      8,
    );
    const overtimeHours =
      hoursWorked > 0
        ? Math.max(0, Math.round((hoursWorked - scheduledDaily) * 100) / 100)
        : 0;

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
    return data;
  }

  async staffAppointments(user: AuthUser, doctorId: string) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'appointments.view',
    );
    await this.requireStaffPermission(user, doctorId, 'patients.basic.view');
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
    const result = (data || []).map(({ patient, ...appointment }) => ({
      ...appointment,
      patientName: (patient as any)?.full_name || 'Patient',
      patientPhone: (patient as any)?.phone || null,
    }));
    await this.writeActivity(user.id, user.id, 'appointments_viewed', {
      membershipId: membership.id,
      safeDetails: { recordCount: result.length },
    });
    return result;
  }

  async staffPatientBasic(user: AuthUser, doctorId: string, patientId: string) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'patients.basic.view',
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
    if (!careLink)
      throw new NotFoundException('Patient not found in this clinic.');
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
    if (!patient)
      throw new NotFoundException('Patient not found in this clinic.');
    await this.writeActivity(user.id, user.id, 'patient_basic_details_viewed', {
      membershipId: membership.id,
      safeDetails: { patientId },
    });
    return patient;
  }

  async staffBilling(user: AuthUser, doctorId: string) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'billing.view',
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
    await this.writeActivity(user.id, user.id, 'billing_records_viewed', {
      membershipId: membership.id,
      safeDetails: { recordCount: result.length },
    });
    return result;
  }

  async acceptInvitation(token: string, password: string) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { data: invitation, error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .select('id, email, full_name, status, expires_at')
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
          'An account already exists for this email. Sign in to HealNari and ask the doctor to link your account.',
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
    return { accepted: true, email: invitation.email };
  }

  async acceptInvitationForExistingStaff(user: AuthUser, token: string) {
    this.requireStaff(user);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { data, error } = await this.supabase.admin.rpc(
      'accept_doctor_staff_invitation',
      { p_token_hash: tokenHash, p_staff_user_id: user.id },
    );
    if (error || !data) {
      throw new BadRequestException(
        'This invitation is invalid, expired, or does not match your signed-in email.',
      );
    }
    return { accepted: true };
  }

  async activity(user: AuthUser, limit = 50) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_activity')
      .select(
        'id, action, safe_details, created_at, actor:profiles!doctor_staff_activity_actor_user_id_fkey(full_name), membership:doctor_staff_memberships!doctor_staff_activity_membership_id_fkey(staff_email, designation)',
      )
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: false })
      .limit(Math.min(Math.max(limit, 1), 100));
    if (error) {
      throw new InternalServerErrorException(
        'Unable to load staff activity. Please retry.',
      );
    }
    return data || [];
  }
}
