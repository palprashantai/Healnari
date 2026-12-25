import { randomBytes, randomUUID } from 'crypto';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { AppointmentStatus } from '@/shared/interfaces/appointment.interface';
import { ERROR_MESSAGES, ERROR_CODES } from '@/core/constants/errors.constant';
import { NotificationsService } from '@/modules/notifications/services/notifications.service';
import { CashfreeService } from '@/core/cashfree/cashfree.service';
import { EmailService } from '@/core/email/email.service';
import { FXRateService } from '@/core/fx/fx-rate.service';
import { DecimalMath } from '@/core/utils/decimal.util';
import { CommissionCalculator } from '@/core/utils/commission.util';
import type { AuthUser } from '@/core/decorators/current-user.decorator';

import { CommissionService } from '@/core/commission/commission.service';
import { resolveCountryCurrency } from '@/core/utils/currency-resolver.util';
import {
  OPEN_LEAD_STATUSES,
  convertConsultationRequestRecord,
  detectLeadPriority,
  isLeadMissingSchemaError,
  recordLeadActivity,
} from '@/modules/leads/lead-crm.util';
import {
  ADMIN_ROLE_TEMPLATES,
  AdminPermissionsMap,
  AdminRbacAction,
  AdminRbacModule,
  AdminRoleKey,
  hasAdminPermission,
  resolveEffectiveAdminPermissions,
  sanitizeAdminPermissionsMap,
} from '@/modules/admin/admin-rbac';

const DEFAULT_PLATFORM_POLICIES = {
  supportEmail: 'support@healnari.app',
  supportPhone: '',
  defaultCurrency: 'INR',
  defaultTimezone: 'Asia/Kolkata',
  rescheduleCutoffHours: 8,
  refundWindowHours: 24,
  allowWalkInQueue: true,
  maintenanceMode: false,
  featureFlags: {
    aiHubEnabled: true,
    videoConsultationsEnabled: true,
    staffPortalEnabled: true,
  },
};

function csvEscapeCell(val: unknown): string {
  let raw = '';
  if (
    typeof val === 'string' ||
    typeof val === 'number' ||
    typeof val === 'boolean'
  ) {
    raw = String(val);
  } else if (val !== null && val !== undefined) {
    raw = JSON.stringify(val);
  }
  // Mitigate CSV spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  private readonly statsCache = new Map<
    string,
    { timestamp: number; data: any }
  >();
  private readonly STATS_CACHE_TTL_MS = 30_000; // 30 seconds

  constructor(
    private readonly supabase: SupabaseService,
    private readonly notifications: NotificationsService,
    private readonly cashfree: CashfreeService,
    private readonly email: EmailService,
    private readonly fxRateService: FXRateService,
    private readonly commissionService: CommissionService,
  ) {}

  private static readonly CANONICAL_PLAN_NAMES: Record<string, string> = {
    doctor_plan_1: 'Doctor Starter',
    doctor_plan_2: 'Doctor Pro',
    doctor_plan_3: 'Doctor Premium',
    patient_plan_1: 'Patient Basic',
    patient_plan_2: 'Patient Pro',
    patient_plan_3: 'Patient Premium',
    doctor_free: 'Doctor Starter',
    doctor_pro: 'Doctor Pro',
    patient_free: 'Patient Basic',
    patient_premium: 'Patient Pro',
  };

  public invalidateStatsCache() {
    this.statsCache.clear();
  }

  /** AUDIT_REPORT.md SEC-6 — who did what, when, before → after, for the
   * admin actions that actually move money or change access. Best-effort:
   * never blocks or fails the action it's recording. */
  private writeAudit(
    actor: AuthUser,
    action: string,
    entity: string,
    entityId: string,
    before: unknown,
    after: unknown,
  ) {
    this.supabase.admin
      .from('audit_log')
      .insert({
        actor_id: actor.id,
        actor_name: actor.profile?.full_name || null,
        action,
        entity,
        entity_id: entityId,
        before: before ?? null,
        after: after ?? null,
      })
      .then(({ error }: any) => {
        if (error) console.error('Failed to write audit log:', error.message);
      });
  }

  private isMissingSchemaError(error: any): boolean {
    const code = String(error?.code || '');
    const msg = String(error?.message || '').toLowerCase();
    return (
      code === '42P01' ||
      code === '42703' ||
      code === 'PGRST204' ||
      code === 'PGRST205' ||
      msg.includes('does not exist') ||
      msg.includes('could not find the table') ||
      msg.includes('schema cache')
    );
  }

  public async getMyAdminAccess(user: AuthUser) {
    if (!user?.profile || user.profile.role !== ProfileRole.ADMIN) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
    const { data, error } = await this.supabase.admin
      .from('admin_role_assignments')
      .select('user_id, role_key, role_name, permissions_map, is_active, notes')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error && !this.isMissingSchemaError(error)) {
      this.logger.warn(
        `Failed reading admin_role_assignments: ${error.message}`,
      );
    }

    if (data && data.is_active === false) {
      throw new ForbiddenException(
        'Your administrator access has been suspended. Contact a Super Admin.',
      );
    }

    const roleKey = (data?.role_key as AdminRoleKey) || 'super_admin';
    const permissionsMap = resolveEffectiveAdminPermissions(
      roleKey,
      (data?.permissions_map as AdminPermissionsMap) || null,
    );
    const tpl =
      roleKey === 'custom'
        ? null
        : ADMIN_ROLE_TEMPLATES[roleKey] || ADMIN_ROLE_TEMPLATES.super_admin;

    return {
      userId: user.id,
      roleKey,
      roleName: data?.role_name || tpl?.name || 'Custom Admin',
      description: tpl?.description || 'Custom RBAC permissions',
      isSuperAdmin: roleKey === 'super_admin',
      permissionsMap,
    };
  }

  public async requireAdminPermission(
    user: AuthUser,
    module: AdminRbacModule,
    action: AdminRbacAction = 'view',
  ) {
    const access = await this.getMyAdminAccess(user);
    if (!hasAdminPermission(access.permissionsMap, module, action)) {
      throw new ForbiddenException(
        `Missing required administrator permission: ${module}:${action}`,
      );
    }
    return access;
  }

  async listAdminUsers() {
    const [{ data: admins, error }, { data: assignments, error: aErr }] =
      await Promise.all([
        this.supabase.admin
          .from('profiles')
          .select('id, full_name, email, phone, status, created_at')
          .eq('role', ProfileRole.ADMIN)
          .order('created_at', { ascending: true }),
        this.supabase.admin.from('admin_role_assignments').select('*'),
      ]);

    if (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
    if (aErr && !this.isMissingSchemaError(aErr)) {
      this.logger.warn(
        `Could not list admin_role_assignments: ${aErr.message}`,
      );
    }

    const assignMap = new Map(
      (assignments || []).map((a: any) => [a.user_id, a]),
    );

    return {
      roleTemplates: ADMIN_ROLE_TEMPLATES,
      admins: (admins || []).map((p: any) => {
        const assigned: any = assignMap.get(p.id);
        const roleKey = (assigned?.role_key as AdminRoleKey) || 'super_admin';
        const tpl =
          roleKey === 'custom'
            ? null
            : ADMIN_ROLE_TEMPLATES[roleKey] || ADMIN_ROLE_TEMPLATES.super_admin;
        return {
          id: p.id,
          fullName: p.full_name || 'Administrator',
          email: p.email,
          phone: p.phone,
          accountStatus: p.status || 'Active',
          createdAt: p.created_at,
          roleKey,
          roleName: assigned?.role_name || tpl?.name || 'Custom Admin',
          isActive: assigned ? assigned.is_active !== false : true,
          notes: assigned?.notes || '',
          permissionsMap: resolveEffectiveAdminPermissions(
            roleKey,
            assigned?.permissions_map || null,
          ),
        };
      }),
    };
  }

  async assignAdminRole(
    actor: AuthUser,
    targetUserId: string,
    body: {
      roleKey: AdminRoleKey;
      roleName?: string;
      permissionsMap?: AdminPermissionsMap;
      isActive?: boolean;
      notes?: string;
    },
  ) {
    const actorAccess = await this.requireAdminPermission(
      actor,
      'admin_roles',
      'manage',
    );
    const desiredKey = body.roleKey || 'support_admin';

    if (desiredKey === 'super_admin' && !actorAccess.isSuperAdmin) {
      throw new ForbiddenException(
        'Only a Super Admin can grant or elevate a Super Admin role.',
      );
    }

    if (actor.id === targetUserId && body.isActive === false) {
      throw new BadRequestException(
        'You cannot deactivate your own administrator role.',
      );
    }

    const { data: targetProfile } = await this.supabase.admin
      .from('profiles')
      .select('id, role, full_name, email')
      .eq('id', targetUserId)
      .maybeSingle();

    if (!targetProfile || targetProfile.role !== ProfileRole.ADMIN) {
      throw new NotFoundException('Target administrator profile not found.');
    }

    const { data: prior } = await this.supabase.admin
      .from('admin_role_assignments')
      .select('*')
      .eq('user_id', targetUserId)
      .maybeSingle();

    if (prior?.role_key === 'super_admin' && !actorAccess.isSuperAdmin) {
      throw new ForbiddenException(
        'Only a Super Admin can modify an existing Super Admin account.',
      );
    }

    const tpl =
      desiredKey === 'custom'
        ? ADMIN_ROLE_TEMPLATES.support_admin
        : ADMIN_ROLE_TEMPLATES[desiredKey] ||
          ADMIN_ROLE_TEMPLATES.support_admin;
    const sanitizedMap =
      desiredKey === 'custom'
        ? sanitizeAdminPermissionsMap(body.permissionsMap)
        : body.permissionsMap
          ? sanitizeAdminPermissionsMap(body.permissionsMap)
          : tpl.permissionsMap;

    const payload = {
      user_id: targetUserId,
      role_key: desiredKey,
      role_name:
        body.roleName?.trim() ||
        (desiredKey === 'custom' ? 'Custom Admin' : tpl.name),
      permissions_map: sanitizedMap,
      is_active: body.isActive !== undefined ? Boolean(body.isActive) : true,
      assigned_by: actor.id,
      notes: body.notes || null,
    };

    const { data: saved, error } = await this.supabase.admin
      .from('admin_role_assignments')
      .upsert(payload)
      .select()
      .maybeSingle();

    if (error) {
      if (this.isMissingSchemaError(error)) {
        throw new BadRequestException(
          'Admin RBAC schema (migration 0105) must be applied before modifying sub-admin roles.',
        );
      }
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }

    this.writeAudit(
      actor,
      'admin.role.assign',
      'admin_role_assignments',
      targetUserId,
      prior || null,
      saved,
    );

    return saved;
  }

  private parseDashboardDateRange(
    range?: string,
    customFrom?: string,
    customTo?: string,
  ): { start: Date | null; end: Date | null; label: string } {
    const clean = (range || '').toLowerCase().trim();
    if (!clean && !customFrom && !customTo) {
      return { start: null, end: null, label: 'All Time' };
    }
    const now = new Date();
    if (customFrom && customTo) {
      const start = new Date(customFrom);
      const end = new Date(customTo);
      if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
        end.setHours(23, 59, 59, 999);
        return { start, end, label: `${customFrom} to ${customTo}` };
      }
    }
    if (clean === 'all') return { start: null, end: null, label: 'All Time' };
    if (clean === 'today') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      return { start, end: now, label: 'Today' };
    }
    if (clean === 'yesterday') {
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
      return { start, end, label: 'Yesterday' };
    }
    const daysMap: Record<string, { days: number; label: string }> = {
      '7d': { days: 7, label: 'Last 7 Days' },
      '30d': { days: 30, label: 'Last 30 Days' },
      '90d': { days: 90, label: 'Last 90 Days' },
      '1y': { days: 365, label: 'This Year' },
    };
    const preset = daysMap[clean];
    if (preset) {
      const start = new Date(now.getTime() - preset.days * 24 * 60 * 60 * 1000);
      return { start, end: now, label: preset.label };
    }
    return { start: null, end: null, label: 'All Time' };
  }

  // ─── Dashboard ───────────────────────────────────────────────────
  async getDashboardStats(
    reportingCurrency = 'INR',
    range?: string,
    customFrom?: string,
    customTo?: string,
  ) {
    try {
      const repCurr = (reportingCurrency || 'INR').toUpperCase();
      const windowFilter = this.parseDashboardDateRange(
        range,
        customFrom,
        customTo,
      );
      const cacheKey = `${repCurr}|${range || 'all'}|${customFrom || ''}|${customTo || ''}`;
      const cached = this.statsCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < this.STATS_CACHE_TTL_MS) {
        return cached.data;
      }

      const todayStr = new Date().toISOString().split('T')[0];
      const windowStartIso = windowFilter.start?.toISOString();
      const windowEndIso = windowFilter.end?.toISOString();

      const applyWindow = <T>(query: T, col = 'created_at'): T => {
        let q: any = query;
        if (windowStartIso) q = q.gte(col, windowStartIso);
        if (windowEndIso) q = q.lte(col, windowEndIso);
        return q;
      };

      const [
        { count: totalUsers },
        { count: totalDoctors },
        { count: verifiedDoctors },
        { count: totalPatients },
        { count: totalAppointments },
        { count: todayAppointments },
        { count: completedAppointments },
        { count: cancelledAppointments },
        { count: noShowAppointments },
        { count: pendingVerifications },
        { count: openTickets },
        { count: pendingRefunds },
        { data: paidPayments },
        { data: failedPayments },
        { data: paidAiTransactions },
        { data: pendingPayoutRows },
        { data: refundRows },
        { count: newPatientRegistrations },
        { count: newDoctorRegistrations },
      ] = await Promise.all([
        this.supabase.admin
          .from('profiles')
          .select('*', { count: 'exact', head: true }),
        this.supabase.admin
          .from('profiles')
          .select('*', { count: 'exact', head: true })
          .eq('role', ProfileRole.DOCTOR),
        this.supabase.admin
          .from('profiles')
          .select('*', { count: 'exact', head: true })
          .eq('role', ProfileRole.DOCTOR)
          .eq('kyc_verified', true),
        this.supabase.admin
          .from('profiles')
          .select('*', { count: 'exact', head: true })
          .eq('role', ProfileRole.PATIENT),
        applyWindow(
          this.supabase.admin
            .from('appointments')
            .select('*', { count: 'exact', head: true })
            .is('deleted_at', null),
        ),
        this.supabase.admin
          .from('appointments')
          .select('*', { count: 'exact', head: true })
          .is('deleted_at', null)
          .eq('scheduled_date', todayStr),
        applyWindow(
          this.supabase.admin
            .from('appointments')
            .select('*', { count: 'exact', head: true })
            .is('deleted_at', null)
            .eq('status', AppointmentStatus.DONE),
        ),
        applyWindow(
          this.supabase.admin
            .from('appointments')
            .select('*', { count: 'exact', head: true })
            .is('deleted_at', null)
            .eq('status', AppointmentStatus.CANCELLED),
        ),
        applyWindow(
          this.supabase.admin
            .from('appointments')
            .select('*', { count: 'exact', head: true })
            .is('deleted_at', null)
            .eq('status', 'No-Show'),
        ),
        this.supabase.admin
          .from('profiles')
          .select('*', { count: 'exact', head: true })
          .eq('role', ProfileRole.DOCTOR)
          .eq('kyc_verified', false),
        this.supabase.admin
          .from('support_tickets')
          .select('*', { count: 'exact', head: true })
          .in('status', ['Open', 'Investigating', 'In Progress', 'Escalated']),
        this.supabase.admin
          .from('refund_requests')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'Pending'),
        applyWindow(
          this.supabase.admin
            .from('payments')
            .select(
              'amount, original_amount, currency, original_currency, reporting_amount, reporting_currency, fx_rate, platform_fee_amount, doctor_payout_amount',
            )
            .eq('status', 'Paid'),
        ),
        applyWindow(
          this.supabase.admin
            .from('payments')
            .select(
              'amount, original_amount, currency, original_currency, reporting_amount, reporting_currency, fx_rate',
            )
            .eq('status', 'Failed'),
        ),
        applyWindow(
          this.supabase.admin
            .from('ai_transactions')
            .select(
              'final_amount, base_amount, original_currency, reporting_currency, fx_rate_applied, status',
            )
            .in('status', ['Paid', 'paid', 'success', 'Success', 'active']),
        ),
        this.supabase.admin
          .from('payouts')
          .select('amount, currency')
          .eq('status', 'Pending'),
        applyWindow(
          this.supabase.admin
            .from('refund_requests')
            .select('amount, status')
            .eq('status', 'Processed'),
        ),
        applyWindow(
          this.supabase.admin
            .from('profiles')
            .select('*', { count: 'exact', head: true })
            .eq('role', ProfileRole.PATIENT),
        ),
        applyWindow(
          this.supabase.admin
            .from('profiles')
            .select('*', { count: 'exact', head: true })
            .eq('role', ProfileRole.DOCTOR),
        ),
      ]);

      let normalizedPlatformRevenue = 0;
      let normalizedGrossVolume = 0;
      let normalizedAiRevenue = 0;
      let normalizedDoctorPayable = 0;
      let normalizedFailedAmount = 0;

      (paidPayments || []).forEach((p: any) => {
        const origAmt = Number(p.original_amount || p.amount || 0);
        const origCurr = (
          p.original_currency ||
          p.currency ||
          'INR'
        ).toUpperCase();
        const feeAmt = Number(
          p.platform_fee_amount ||
            CommissionCalculator.fromStoredPayment(p).commissionAmount,
        );
        const docPayable = Number(
          p.doctor_payout_amount ?? Math.max(0, origAmt - feeAmt),
        );

        const convertedGross = this.fxRateService.reproduceReportingValue(
          origAmt,
          origCurr,
          repCurr,
          p.fx_rate,
          p.reporting_currency,
          p.reporting_amount,
        );
        const convertedFee = this.fxRateService.reproduceReportingValue(
          feeAmt,
          origCurr,
          repCurr,
          p.fx_rate,
          p.reporting_currency,
        );
        const convertedDocPayable = this.fxRateService.reproduceReportingValue(
          docPayable,
          origCurr,
          repCurr,
          p.fx_rate,
          p.reporting_currency,
        );

        normalizedGrossVolume = DecimalMath.add(
          normalizedGrossVolume,
          convertedGross,
        );
        normalizedPlatformRevenue = DecimalMath.add(
          normalizedPlatformRevenue,
          convertedFee,
        );
        normalizedDoctorPayable = DecimalMath.add(
          normalizedDoctorPayable,
          convertedDocPayable,
        );
      });

      (failedPayments || []).forEach((p: any) => {
        const origAmt = Number(p.original_amount || p.amount || 0);
        const origCurr = (
          p.original_currency ||
          p.currency ||
          'INR'
        ).toUpperCase();
        const converted = this.fxRateService.reproduceReportingValue(
          origAmt,
          origCurr,
          repCurr,
          p.fx_rate,
          p.reporting_currency,
        );
        normalizedFailedAmount = DecimalMath.add(
          normalizedFailedAmount,
          converted,
        );
      });

      // Integrate paid AI Plan Subscriptions (100% platform revenue)
      (paidAiTransactions || []).forEach((t: any) => {
        const origAmt = Number(t.final_amount || t.base_amount || 0);
        const origCurr = (t.original_currency || 'INR').toUpperCase();
        const convertedGross = this.fxRateService.reproduceReportingValue(
          origAmt,
          origCurr,
          repCurr,
          t.fx_rate_applied,
          t.reporting_currency,
        );
        normalizedGrossVolume = DecimalMath.add(
          normalizedGrossVolume,
          convertedGross,
        );
        normalizedPlatformRevenue = DecimalMath.add(
          normalizedPlatformRevenue,
          convertedGross,
        );
        normalizedAiRevenue = DecimalMath.add(
          normalizedAiRevenue,
          convertedGross,
        );
      });

      const pendingPayoutsAmount = (pendingPayoutRows || []).reduce(
        (sum: number, p: any) =>
          DecimalMath.add(
            sum,
            this.fxRateService.reproduceReportingValue(
              Number(p.amount || 0),
              (p.currency || 'INR').toUpperCase(),
              repCurr,
            ),
          ),
        0,
      );
      const refundedAmount = (refundRows || []).reduce(
        (sum: number, r: any) => sum + Number(r.amount || 0),
        0,
      );

      const result = {
        totalUsers: totalUsers || 0,
        activeDoctors: totalDoctors || 0,
        registeredDoctors: totalDoctors || 0,
        verifiedDoctors: verifiedDoctors || 0,
        totalPatients: totalPatients || 0,
        platformRevenue: normalizedPlatformRevenue,
        platformRevenueCurrency: repCurr,
        grossVolume: normalizedGrossVolume,
        grossVolumeCurrency: repCurr,
        aiSubscriptionRevenue: normalizedAiRevenue,
        doctorPayableTotal: normalizedDoctorPayable,
        pendingVerifications: pendingVerifications || 0,
        totalAppointments: totalAppointments || 0,
        todayAppointments: todayAppointments || 0,
        completedConsultations: completedAppointments || 0,
        cancelledAppointments: cancelledAppointments || 0,
        noShowAppointments: noShowAppointments || 0,
        openTickets: openTickets || 0,
        pendingRefunds: pendingRefunds || 0,
        refundedAmount,
        failedPaymentsCount: (failedPayments || []).length,
        failedPaymentsAmount: normalizedFailedAmount,
        pendingPayoutsCount: (pendingPayoutRows || []).length,
        pendingPayoutsAmount,
        newPatientRegistrations: newPatientRegistrations || 0,
        newDoctorRegistrations: newDoctorRegistrations || 0,
        dateRange: windowFilter.label,
        startDate: windowStartIso || null,
        endDate: windowEndIso || null,
      };

      this.statsCache.set(cacheKey, { timestamp: Date.now(), data: result });
      return result;
    } catch (error) {
      console.error(error);
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getSystemHealth() {
    try {
      const dbStart = Date.now();
      const { count: dbCheck, error } = await this.supabase.admin
        .from('profiles')
        .select('*', { count: 'exact', head: true });
      const dbLatencyMs = Date.now() - dbStart;
      const smtpStatus = await this.email.verifyConnection().catch(() => null);
      return [
        {
          name: 'API Services',
          status: 'Operational',
          ping: `${dbLatencyMs}ms`,
        },
        {
          name: 'Database',
          status:
            !error && dbCheck !== null && dbCheck >= 0
              ? 'Operational'
              : 'Degraded',
          ping: `${dbCheck ?? 0} profiles (${dbLatencyMs}ms)`,
        },
        {
          name: 'Email Delivery (SMTP)',
          status:
            smtpStatus?.status === 'CONNECTED' ? 'Operational' : 'Standby',
          ping:
            smtpStatus?.status === 'CONNECTED' ? 'Connected' : 'Not Configured',
        },
      ];
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ─── Compliance & Audit ──────────────────────────────────────────
  async getPhiAuditLogs() {
    let { data, error } = await this.supabase.admin
      .from('phi_audit_logs')
      .select(
        `
        id, actor_id, actor_role, target_patient_id, action, resource, status, ip_address, created_at,
        actor:profiles!phi_audit_logs_actor_id_fkey(full_name, email),
        target:profiles!phi_audit_logs_target_patient_id_fkey(full_name, email)
      `,
      )
      .order('created_at', { ascending: false })
      .limit(500);

    if (
      error &&
      (error.message?.includes('target_patient_id') ||
        error.message?.includes('relationship'))
    ) {
      const fallback = await this.supabase.admin
        .from('phi_audit_logs')
        .select(
          `
          id, actor_id, actor_role, action, resource, status, ip_address, details, created_at,
          actor:profiles!phi_audit_logs_actor_id_fkey(full_name, email)
        `,
        )
        .order('created_at', { ascending: false })
        .limit(500);
      data = fallback.data as any;
      error = fallback.error;
    }

    if (error) {
      this.logger.error(
        `Failed to fetch admin PHI audit logs: ${error.message}`,
        error,
      );
      return [];
    }
    return data || [];
  }

  // ─── Analytics ───────────────────────────────────────────────────
  async getAnalytics() {
    try {
      const [{ data: profiles }, { data: appointments }, { data: payments }] =
        await Promise.all([
          this.supabase.admin
            .from('profiles')
            .select('id, role, country, created_at'),
          this.supabase.admin
            .from('appointments')
            .select('id, status, type, specialty'),
          this.supabase.admin
            .from('payments')
            .select(
              'id, amount, currency, status, created_at, base_amount, base_currency, original_amount, original_currency, reporting_currency, fx_rate, appointment_id',
            ),
        ]);

      const profs = profiles || [];
      const apts = appointments || [];
      const pays = payments || [];

      // financialData: User Growth (Patients vs Doctors) - Last 6 months
      const now = new Date();
      const monthNames: string[] = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        monthNames.push(d.toLocaleString('en-US', { month: 'short' }));
      }

      const financialData = monthNames.map((name) => {
        const monthEnd = new Date(
          now.getFullYear(),
          now.getMonth() -
            (monthNames.length - 1 - monthNames.indexOf(name)) +
            1,
          0,
        );
        const upToMonth = profs.filter(
          (p) => new Date(p.created_at) <= monthEnd,
        );
        return {
          name,
          patients: upToMonth.filter((p) => p.role === ProfileRole.PATIENT)
            .length,
          doctors: upToMonth.filter((p) => p.role === ProfileRole.DOCTOR)
            .length,
        };
      });

      // crossBorderTrends (International vs Domestic growth over last 6 months)
      const crossBorderTrends = monthNames.map((month) => {
        const monthEnd = new Date(
          now.getFullYear(),
          now.getMonth() -
            (monthNames.length - 1 - monthNames.indexOf(month)) +
            1,
          0,
        );
        const upToMonth = profs.filter(
          (p) =>
            p.role === ProfileRole.PATIENT &&
            new Date(p.created_at) <= monthEnd,
        );
        const domestic = upToMonth.filter((p) => p.country === 'IN').length;
        const international = upToMonth.length - domestic;
        // Total international revenue settled up to this month converted to USD
        const monthEndGrossUSD = pays
          .filter(
            (p) => p.status === 'Paid' && new Date(p.created_at) <= monthEnd,
          )
          .reduce((sum, p) => {
            const amt = Number(p.original_amount || p.amount || 0);
            const curr = (
              p.original_currency ||
              p.currency ||
              'INR'
            ).toUpperCase();
            return (
              sum +
              this.fxRateService.reproduceReportingValue(
                amt,
                curr,
                'USD',
                p.fx_rate,
                p.reporting_currency,
              )
            );
          }, 0);
        return {
          month,
          Domestic: domestic,
          International: international,
          TotalUSD: Number(monthEndGrossUSD.toFixed(2)),
        };
      });

      // geographicDistribution
      const geoCount = new Map<string, number>();
      let totalPatients = 0;
      profs
        .filter((p) => p.role === ProfileRole.PATIENT)
        .forEach((p) => {
          const c = p.country || 'US';
          geoCount.set(c, (geoCount.get(c) || 0) + 1);
          totalPatients++;
        });
      const geographicDistribution = Array.from(geoCount.entries())
        .map(([code, count]) => {
          let name = code;
          let flag = '🌍';
          if (code === 'US') {
            name = 'United States';
            flag = '🇺🇸';
          }
          if (code === 'GB') {
            name = 'United Kingdom';
            flag = '🇬🇧';
          }
          if (code === 'AE') {
            name = 'United Arab Emirates';
            flag = '🇦🇪';
          }
          if (code === 'IN') {
            name = 'India';
            flag = '🇮🇳';
          }
          if (code === 'EU') {
            name = 'European Union';
            flag = '🇪🇺';
          }
          return {
            code,
            name,
            flag,
            patientCount: count,
            percentage:
              totalPatients > 0 ? Math.round((count / totalPatients) * 100) : 0,
          };
        })
        .sort((a, b) => b.patientCount - a.patientCount);

      const crossBorderSplit = {
        international: geographicDistribution
          .filter((g) => g.code !== 'IN')
          .reduce((acc, g) => acc + g.patientCount, 0),
        domestic:
          geographicDistribution.find((g) => g.code === 'IN')?.patientCount ||
          0,
        internationalPercentage: 0,
      };
      if (totalPatients > 0) {
        crossBorderSplit.internationalPercentage = Math.round(
          (crossBorderSplit.international / totalPatients) * 100,
        );
      }

      // revenueByCurrency
      const revCurrMap = new Map<string, { amount: number; count: number }>();
      pays
        .filter((p) => p.status === 'Paid')
        .forEach((p) => {
          const curr = (
            (p.base_currency ??
              p.original_currency ??
              p.currency ??
              'INR') as string
          ).toUpperCase();
          const exist = revCurrMap.get(curr) || { amount: 0, count: 0 };
          revCurrMap.set(curr, {
            amount:
              exist.amount +
              Number(p.base_amount ?? p.original_amount ?? p.amount ?? 0),
            count: exist.count + 1,
          });
        });
      const revenueByCurrency = Array.from(revCurrMap.entries()).map(
        ([currency, data]) => {
          let flag = '🌍';
          let symbol = currency;
          let name = currency;
          if (currency === 'USD') {
            flag = '🇺🇸';
            symbol = '$';
            name = 'US Dollar';
          } else if (currency === 'INR') {
            flag = '🇮🇳';
            symbol = '₹';
            name = 'Indian Rupee';
          } else if (currency === 'GBP') {
            flag = '🇬🇧';
            symbol = '£';
            name = 'British Pound';
          } else if (currency === 'EUR') {
            flag = '🇪🇺';
            symbol = '€';
            name = 'Euro';
          } else if (currency === 'AED') {
            flag = '🇦🇪';
            symbol = 'AED';
            name = 'UAE Dirham';
          }
          return { currency, name, symbol, flag, ...data };
        },
      );

      // appointmentStatusBreakdown
      const statusCounts = new Map<string, number>();
      apts.forEach((a) =>
        statusCounts.set(a.status, (statusCounts.get(a.status) || 0) + 1),
      );
      const appointmentStatusBreakdown = Array.from(statusCounts.entries()).map(
        ([status, count]) => ({ status, count }),
      );

      // consultTypeSplit
      const consultTypeSplit = { video: 0, clinic: 0 };
      apts.forEach((a) => {
        if (a.type === 'video') consultTypeSplit.video++;
        else consultTypeSplit.clinic++;
      });

      const specRevMap = new Map<string, number>();
      const aptPaymentMap = new Map<string, number>();
      pays
        .filter((p) => p.status === 'Paid')
        .forEach((p) => {
          if (p.appointment_id) {
            aptPaymentMap.set(
              p.appointment_id,
              Number(p.base_amount ?? p.original_amount ?? p.amount ?? 0),
            );
          }
        });
      apts
        .filter((a) => a.status === 'Done')
        .forEach((a) => {
          const spec =
            a.specialty ||
            (a.type === 'video' ? 'Telehealth' : 'In-Clinic Care');
          const amt = aptPaymentMap.get(a.id) || 0;
          specRevMap.set(spec, (specRevMap.get(spec) || 0) + amt);
        });
      const specialtyRevenue = Array.from(specRevMap.entries()).map(
        ([name, value]) => ({
          name,
          value,
          color: name === 'Telehealth' ? '#6B46C1' : '#0ea5e9',
        }),
      );

      return {
        financialData,
        geographicDistribution,
        crossBorderSplit,
        crossBorderTrends,
        revenueByCurrency,
        specialtyRevenue,
        appointmentStatusBreakdown,
        consultTypeSplit,
        totalPatients,
        totalDoctors: profs.filter((p) => p.role === ProfileRole.DOCTOR).length,
      };
    } catch (error) {
      console.error(error);
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ─── Users ───────────────────────────────────────────────────────
  async getAllUsers(role?: string, page = 1, limit = 50, search?: string) {
    try {
      let q = this.supabase.admin
        .from('profiles')
        .select('id, full_name, email, phone, role, status, created_at', {
          count: 'exact',
        });
      if (role) q = q.eq('role', role);
      else q = q.eq('role', ProfileRole.PATIENT);
      if (search) {
        // Strip characters that are structurally significant in a PostgREST
        // filter string (`,` separates or-conditions, `(`/`)` group them) so
        // a search term can't break out of the ilike clauses below.
        const safeSearch = search.replace(/[,()%_]/g, ' ').trim();
        if (safeSearch)
          q = q.or(
            `full_name.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%`,
          );
      }

      const from = (page - 1) * limit;
      const { data, count } = await q
        .order('created_at', { ascending: false })
        .range(from, from + limit - 1);

      const userIds = (data || []).map((u) => u.id);
      const { data: userSubs } = userIds.length
        ? await this.supabase.admin
            .from('ai_subscriptions')
            .select(
              'user_id, plan_id, status, monthly_ai_credits, credits_used, current_period_end',
            )
            .in('user_id', userIds)
        : { data: [] as any[] };
      const subByUserId = new Map((userSubs || []).map((s) => [s.user_id, s]));

      return {
        users: (data || []).map((u) => {
          const sub = subByUserId.get(u.id);
          const planId =
            sub?.plan_id ||
            (u.role === 'doctor' ? 'doctor_plan_1' : 'patient_plan_1');
          return {
            id: u.id,
            name: u.full_name || 'Unknown',
            email: u.email || '',
            phone: u.phone || '',
            role: u.role,
            status: u.status || 'Active',
            aiPlan: {
              id: planId,
              name:
                AdminService.CANONICAL_PLAN_NAMES[planId] ||
                (u.role === 'doctor' ? 'Doctor Starter' : 'Patient Basic'),
              status: sub?.status || 'active',
              monthlyCredits:
                sub?.monthly_ai_credits ||
                (planId.includes('3') ? 150 : planId.includes('2') ? 60 : 15),
              creditsUsed: sub?.credits_used || 0,
              renewalDate: sub?.current_period_end || null,
            },
            joined: u.created_at
              ? new Date(u.created_at).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : '',
            ltv: 0,
            lastVisit: 'N/A',
          };
        }),
        total: count || 0,
      };
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getUserById(id: string) {
    try {
      const { data: profile } = await this.supabase.admin
        .from('profiles')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (!profile) throw new NotFoundException('User not found');

      const [
        { data: appointments },
        { data: payments },
        { data: aiSub },
        { data: aiTransactions },
      ] = await Promise.all([
        this.supabase.admin
          .from('appointments')
          .select('id, doctor_id, specialty, type, status, scheduled_date')
          .is('deleted_at', null)
          .eq('patient_id', id)
          .order('scheduled_date', { ascending: false })
          .limit(20),
        this.supabase.admin
          .from('payments')
          .select(
            'id, doctor_id, appointment_id, amount, status, category, service, created_at',
          )
          .eq('patient_id', id)
          .order('created_at', { ascending: false }),
        this.supabase.admin
          .from('ai_subscriptions')
          .select('*')
          .eq('user_id', id)
          .maybeSingle(),
        this.supabase.admin
          .from('ai_transactions')
          .select('*')
          .eq('user_id', id)
          .order('created_at', { ascending: false }),
      ]);

      const apts = appointments || [];
      const pays = payments || [];

      const doctorIds = [
        ...new Set(
          [
            ...apts.map((a) => a.doctor_id),
            ...pays.map((p) => p.doctor_id),
          ].filter(Boolean),
        ),
      ];
      const { data: doctorProfiles } = doctorIds.length
        ? await this.supabase.admin
            .from('profiles')
            .select('id, full_name')
            .in('id', doctorIds)
        : { data: [] as { id: string; full_name: string }[] };
      const nameByDoctorId = new Map(
        (doctorProfiles || []).map((d) => [d.id, d.full_name]),
      );
      const amountByAppointmentId = new Map(
        pays.filter((p) => p.appointment_id).map((p) => [p.appointment_id, p]),
      );

      const paidPayments = pays.filter((p) => p.status === 'Paid');

      // Spending trend, last 6 months
      const now = new Date();
      const spentByMonth = new Map<string, number>();
      paidPayments.forEach((p) => {
        const key = new Date(p.created_at).toISOString().slice(0, 7);
        spentByMonth.set(key, (spentByMonth.get(key) || 0) + Number(p.amount));
      });
      const spendingTrend = Array.from({ length: 6 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
        const key = d.toISOString().slice(0, 7);
        return {
          month: d.toLocaleString('en-US', { month: 'short' }),
          spent: spentByMonth.get(key) || 0,
        };
      });

      // Spending by category
      const byCategory = new Map<string, number>();
      paidPayments.forEach((p) => {
        const cat = p.category || 'Other';
        byCategory.set(cat, (byCategory.get(cat) || 0) + Number(p.amount));
      });
      const spendingByCategory = [...byCategory.entries()].map(
        ([category, amount]) => ({ category, amount }),
      );

      const consultations = apts.map((a) => ({
        id: a.id,
        doctor: nameByDoctorId.get(a.doctor_id) || 'Doctor',
        specialty: a.specialty || 'General',
        date: a.scheduled_date
          ? new Date(a.scheduled_date).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : '',
        type: a.type === 'video' ? 'Video' : 'Clinic',
        status: a.status,
        cost: Number(amountByAppointmentId.get(a.id)?.amount || 0),
      }));

      const activePlanId = aiSub?.plan_id || 'patient_plan_1';
      const monthlyCredits =
        aiSub?.monthly_ai_credits ||
        (activePlanId === 'patient_plan_3'
          ? 150
          : activePlanId === 'patient_plan_2'
            ? 60
            : 15);
      const creditsUsed = aiSub?.credits_used || 0;

      const aiSubscription = {
        id: aiSub?.id || null,
        planId: activePlanId,
        planName:
          AdminService.CANONICAL_PLAN_NAMES[activePlanId] || 'Patient Basic',
        status: aiSub?.status || 'active',
        monthlyCredits,
        creditsUsed,
        creditsRemaining: Math.max(0, monthlyCredits - creditsUsed),
        renewalDate: aiSub?.current_period_end || null,
        billingCycle: aiSub?.billing_cycle || 'monthly',
        currency: aiSub?.currency || 'INR',
        amount: aiSub?.amount || 0,
      };

      const aiPurchaseHistory = (aiTransactions || []).map((t: any) => ({
        id: t.id,
        planId: t.plan_id,
        planName: AdminService.CANONICAL_PLAN_NAMES[t.plan_id] || t.plan_id,
        baseAmount: Number(t.base_amount || 0),
        finalAmount: Number(t.final_amount || 0),
        currency: t.original_currency || 'INR',
        gateway: t.gateway || 'Cashfree',
        gatewayTxnId: t.gateway_txn_id || null,
        status: t.status || 'Paid',
        createdAt: t.created_at,
      }));

      return {
        profile,
        kpis: {
          lifetimeValue: paidPayments.reduce(
            (sum, p) => sum + Number(p.amount),
            0,
          ),
          consultationsCompleted: apts.filter(
            (a) => a.status === AppointmentStatus.DONE,
          ).length,
        },
        spendingTrend,
        spendingByCategory,
        consultations,
        payments: pays,
        aiSubscription,
        aiPurchaseHistory,
      };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async updateUserStatus(
    id: string,
    status: string,
    admin?: AuthUser,
    reason?: string,
  ) {
    try {
      const { data: before } = await this.supabase.admin
        .from('profiles')
        .select('id, status')
        .eq('id', id)
        .maybeSingle();
      if (!before) throw new NotFoundException(ERROR_MESSAGES.USER_NOT_FOUND);

      const { data: updated, error } = await this.supabase.admin
        .from('profiles')
        .update({ status })
        .eq('id', id)
        .select('id, status')
        .maybeSingle();
      if (error || !updated)
        throw new NotFoundException(ERROR_MESSAGES.USER_NOT_FOUND);

      if (admin) {
        this.writeAudit(
          admin,
          'user.status.update',
          'profiles',
          id,
          { status: before.status },
          { status: updated.status, reason: reason || null },
        );
      }
      this.invalidateStatsCache();
      return {
        userId: updated.id,
        status: updated.status,
        updatedAt: new Date().toISOString(),
      };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /** Controlled Break-Glass Clinical Summary Access — requires written
   * justification & optional support ticket reference; records an immutable audit
   * + break_glass_access_logs entry and returns high-level metadata only. */
  async requestPatientBreakGlassAccess(
    admin: AuthUser,
    patientId: string,
    justification: string,
    ticketReference?: string,
  ) {
    const cleanReason = (justification || '').trim();
    if (cleanReason.length < 10) {
      throw new BadRequestException(
        'Break-glass clinical access requires a written justification of at least 10 characters.',
      );
    }

    const { data: patient } = await this.supabase.admin
      .from('profiles')
      .select('id, full_name, role')
      .eq('id', patientId)
      .maybeSingle();
    if (!patient) throw new NotFoundException(ERROR_MESSAGES.USER_NOT_FOUND);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

    const { error: bgErr } = await this.supabase.admin
      .from('break_glass_access_logs')
      .insert({
        admin_id: admin.id,
        admin_email: admin.email || null,
        target_patient_id: patientId,
        justification: cleanReason,
        scope: 'clinical_summary_view',
        ticket_reference: ticketReference?.trim() || null,
        expires_at: expiresAt,
      });

    if (bgErr && !this.isMissingSchemaError(bgErr)) {
      this.logger.warn(`Break-glass log insert warning: ${bgErr.message}`);
    }

    this.supabase.admin
      .from('phi_audit_logs')
      .insert({
        actor_id: admin.id,
        actor_role: 'admin',
        target_patient_id: patientId,
        action: 'BREAK_GLASS_CLINICAL_SUMMARY',
        resource: `patients/${patientId}/clinical-summary`,
        status: 'GRANTED',
        details: {
          justification: cleanReason,
          ticketReference: ticketReference || null,
          expiresAt,
        },
      })
      .then(({ error }: any) => {
        if (error)
          this.logger.warn(
            `phi_audit_logs break-glass warning: ${error.message}`,
          );
      });

    this.writeAudit(
      admin,
      'patient.break_glass_access',
      'profiles',
      patientId,
      null,
      {
        justification: cleanReason,
        ticketReference: ticketReference || null,
        expiresAt,
      },
    );

    const [
      { data: consultations },
      { data: prescriptions },
      { data: healthProfile },
    ] = await Promise.all([
      this.supabase.admin
        .from('consultations')
        .select('id, status, scheduled_date, doctor_id, created_at')
        .eq('patient_id', patientId)
        .order('created_at', { ascending: false })
        .limit(15),
      this.supabase.admin
        .from('prescriptions')
        .select('id, created_at, doctor_id, status')
        .eq('patient_id', patientId)
        .order('created_at', { ascending: false })
        .limit(15),
      this.supabase.admin
        .from('patient_health_profiles')
        .select('blood_group, allergies, chronic_conditions, updated_at')
        .eq('patient_id', patientId)
        .maybeSingle(),
    ]);

    return {
      grantedAt: now.toISOString(),
      expiresAt,
      patientId,
      patientName: patient.full_name,
      justification: cleanReason,
      ticketReference: ticketReference || null,
      clinicalSummary: {
        bloodGroup: healthProfile?.blood_group || 'Not recorded',
        allergyCount: Array.isArray(healthProfile?.allergies)
          ? healthProfile.allergies.length
          : healthProfile?.allergies
            ? 1
            : 0,
        chronicConditionCount: Array.isArray(healthProfile?.chronic_conditions)
          ? healthProfile.chronic_conditions.length
          : healthProfile?.chronic_conditions
            ? 1
            : 0,
        consultationRecordsCount: (consultations || []).length,
        recentConsultationStatuses: (consultations || [])
          .slice(0, 5)
          .map((c: any) => ({
            id: c.id,
            status: c.status,
            createdAt: c.created_at,
          })),
        prescriptionsCount: (prescriptions || []).length,
        recentPrescriptionDates: (prescriptions || [])
          .slice(0, 5)
          .map((rx: any) => ({
            id: rx.id,
            status: rx.status,
            createdAt: rx.created_at,
          })),
      },
    };
  }

  /** Platform Appointments Monitor across all patients, doctors, and clinics */
  async getPlatformAppointments(filters: {
    range?: string;
    from?: string;
    to?: string;
    status?: string;
    paymentStatus?: string;
    doctorId?: string;
    patientId?: string;
    specialty?: string;
    type?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    try {
      const page = Math.max(1, Number(filters.page) || 1);
      const limit = Math.min(200, Math.max(1, Number(filters.limit) || 50));
      const rangeWindow = this.parseDashboardDateRange(
        filters.range,
        filters.from,
        filters.to,
      );

      let query = this.supabase.admin
        .from('appointments')
        .select(
          'id, patient_id, doctor_id, specialty, type, status, scheduled_date, scheduled_time, reason, cancellation_reason, cancelled_by, booking_source, created_at',
          { count: 'exact' },
        )
        .is('deleted_at', null);

      if (rangeWindow.start) {
        query = query.gte(
          'scheduled_date',
          rangeWindow.start.toISOString().split('T')[0],
        );
      }
      if (rangeWindow.end) {
        query = query.lte(
          'scheduled_date',
          rangeWindow.end.toISOString().split('T')[0],
        );
      }
      if (filters.status && filters.status !== 'All') {
        query = query.eq('status', filters.status);
      }
      if (filters.doctorId) {
        query = query.eq('doctor_id', filters.doctorId);
      }
      if (filters.patientId) {
        query = query.eq('patient_id', filters.patientId);
      }
      if (filters.specialty && filters.specialty !== 'All') {
        query = query.eq('specialty', filters.specialty);
      }
      if (filters.type && filters.type !== 'All') {
        query = query.eq('type', filters.type);
      }

      const {
        data: rows,
        count,
        error,
      } = await query
        .order('scheduled_date', { ascending: false })
        .order('scheduled_time', { ascending: false })
        .range((page - 1) * limit, page * limit - 1);

      if (error) {
        throw new InternalServerErrorException(
          ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
        );
      }

      const apts = rows || [];
      const profileIds = [
        ...new Set(
          apts.flatMap((a: any) => [a.patient_id, a.doctor_id]).filter(Boolean),
        ),
      ];
      const aptIds = apts.map((a: any) => a.id);

      const [{ data: profiles }, { data: payments }, { data: refunds }] =
        await Promise.all([
          profileIds.length
            ? this.supabase.admin
                .from('profiles')
                .select('id, full_name, email, phone, specialty, role')
                .in('id', profileIds)
            : Promise.resolve({ data: [] as any[] }),
          aptIds.length
            ? this.supabase.admin
                .from('payments')
                .select(
                  'id, appointment_id, amount, currency, status, platform_fee_amount, doctor_payout_amount, created_at',
                )
                .in('appointment_id', aptIds)
            : Promise.resolve({ data: [] as any[] }),
          aptIds.length
            ? this.supabase.admin
                .from('refund_requests')
                .select('id, appointment_id, status, amount, reason')
                .in('appointment_id', aptIds)
            : Promise.resolve({ data: [] as any[] }),
        ]);

      const profileById = new Map((profiles || []).map((p: any) => [p.id, p]));
      const payByAptId = new Map<string, any>();
      for (const p of payments || []) {
        const existing = payByAptId.get(p.appointment_id);
        if (!existing || p.status === 'Paid')
          payByAptId.set(p.appointment_id, p);
      }
      const refundByAptId = new Map(
        (refunds || []).map((r: any) => [r.appointment_id, r]),
      );

      let enriched = apts.map((a: any) => {
        const pat = profileById.get(a.patient_id);
        const doc = profileById.get(a.doctor_id);
        const pay = payByAptId.get(a.id);
        const refund = refundByAptId.get(a.id);
        return {
          ...a,
          patientName: pat?.full_name || 'Patient',
          patientEmail: pat?.email || null,
          patientPhone: pat?.phone || null,
          doctorName: doc?.full_name || 'Doctor',
          doctorSpecialty: doc?.specialty || a.specialty || null,
          paymentStatus: pay?.status || 'Unpaid',
          amount: pay ? Number(pay.amount || 0) : 0,
          currency: pay?.currency || 'INR',
          platformFee: pay ? Number(pay.platform_fee_amount || 0) : 0,
          refundStatus: refund?.status || null,
          refundAmount: refund ? Number(refund.amount || 0) : null,
        };
      });

      if (filters.paymentStatus && filters.paymentStatus !== 'All') {
        enriched = enriched.filter(
          (a) =>
            a.paymentStatus.toLowerCase() ===
            filters.paymentStatus!.toLowerCase(),
        );
      }

      if (filters.search && filters.search.trim()) {
        const q = filters.search.trim().toLowerCase();
        enriched = enriched.filter(
          (a) =>
            a.patientName.toLowerCase().includes(q) ||
            a.doctorName.toLowerCase().includes(q) ||
            String(a.id).toLowerCase().includes(q) ||
            String(a.specialty || '')
              .toLowerCase()
              .includes(q),
        );
      }

      return {
        appointments: enriched,
        total: count || enriched.length,
        page,
        limit,
      };
    } catch (error) {
      if (error instanceof InternalServerErrorException) throw error;
      this.logger.error('Failed loading platform appointments:', error);
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async updateUserAiPlan(
    admin: AuthUser,
    userId: string,
    planId: string,
    resetCredits = true,
  ) {
    try {
      const { data: profile } = await this.supabase.admin
        .from('profiles')
        .select('id, full_name, role')
        .eq('id', userId)
        .maybeSingle();

      if (!profile) throw new NotFoundException(ERROR_MESSAGES.USER_NOT_FOUND);

      const isDoctor = profile.role === 'doctor';
      const monthlyCredits =
        planId === 'doctor_plan_3'
          ? 300
          : planId === 'doctor_plan_2'
            ? 100
            : planId === 'patient_plan_3'
              ? 150
              : planId === 'patient_plan_2'
                ? 60
                : isDoctor
                  ? 25
                  : 15;

      const now = new Date();
      const nextMonth = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

      const { data: existingSub } = await this.supabase.admin
        .from('ai_subscriptions')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      const oldPlanId = existingSub?.plan_id;

      const subPayload: Record<string, any> = {
        user_id: userId,
        plan_id: planId,
        role: profile.role,
        status: 'active',
        billing_cycle: 'monthly',
        monthly_ai_credits: monthlyCredits,
        updated_at: now.toISOString(),
      };

      if (resetCredits || !existingSub) {
        subPayload.credits_used = 0;
        subPayload.current_period_start = now.toISOString();
        subPayload.current_period_end = nextMonth.toISOString();
      }

      let updatedSub: any;
      if (existingSub) {
        const { data, error } = await this.supabase.admin
          .from('ai_subscriptions')
          .update(subPayload)
          .eq('user_id', userId)
          .select('*')
          .single();
        if (error) throw error;
        updatedSub = data;
      } else {
        const { data, error } = await this.supabase.admin
          .from('ai_subscriptions')
          .insert(subPayload)
          .select('*')
          .single();
        if (error) throw error;
        updatedSub = data;
      }

      this.writeAudit(
        admin,
        'ai_subscription.admin_override',
        'ai_subscriptions',
        updatedSub.id,
        { planId: oldPlanId },
        { planId, monthlyCredits },
      );

      return {
        id: updatedSub.id,
        planId,
        planName: AdminService.CANONICAL_PLAN_NAMES[planId] || planId,
        monthlyCredits: updatedSub.monthly_ai_credits,
        creditsUsed: updatedSub.credits_used,
        creditsRemaining: Math.max(
          0,
          updatedSub.monthly_ai_credits - updatedSub.credits_used,
        ),
        status: updatedSub.status,
        renewalDate: updatedSub.current_period_end,
      };
    } catch (error: any) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException(
        error?.message || ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ─── Doctors ─────────────────────────────────────────────────────
  async getDoctorsAndClinics() {
    try {
      const { data } = await this.supabase.admin
        .from('profiles')
        .select(
          'id, full_name, email, phone, specialty, kyc_verified, consultation_fee, commission_rate, status, created_at',
        )
        .eq('role', ProfileRole.DOCTOR)
        .order('created_at', { ascending: false });

      if (!data || data.length === 0) return [];

      const doctorIds = data.map((d) => d.id);
      const [{ data: apts }, { data: payments }, { data: doctorSubs }] =
        await Promise.all([
          this.supabase.admin
            .from('appointments')
            .select('doctor_id, status')
            .is('deleted_at', null)
            .in('doctor_id', doctorIds),
          this.supabase.admin
            .from('payments')
            .select(
              'doctor_id, amount, platform_fee_amount, provider_payout_amount, status',
            )
            .in('doctor_id', doctorIds),
          this.supabase.admin
            .from('ai_subscriptions')
            .select(
              'user_id, plan_id, status, monthly_ai_credits, credits_used, current_period_end',
            )
            .in('user_id', doctorIds),
        ]);

      const subByDoctorId = new Map(
        (doctorSubs || []).map((s) => [s.user_id, s]),
      );

      const aptCountByDoctor = new Map<string, number>();
      (apts || []).forEach((a) => {
        aptCountByDoctor.set(
          a.doctor_id,
          (aptCountByDoctor.get(a.doctor_id) || 0) + 1,
        );
      });

      const globalCommissionRate =
        await this.commissionService.getGlobalCommissionRate();

      const revenueByDoctor = new Map<string, number>();
      const platformFeeByDoctor = new Map<string, number>();
      const doctorNetByDoctor = new Map<string, number>();

      (payments || [])
        .filter((p) => p.status === 'Paid')
        .forEach((p) => {
          const amt = Number(p.amount || 0);
          const fee = Number(
            p.platform_fee_amount ?? amt * (globalCommissionRate / 100),
          );
          const net = Number(p.provider_payout_amount ?? amt - fee);

          revenueByDoctor.set(
            p.doctor_id,
            (revenueByDoctor.get(p.doctor_id) || 0) + amt,
          );
          platformFeeByDoctor.set(
            p.doctor_id,
            (platformFeeByDoctor.get(p.doctor_id) || 0) + fee,
          );
          doctorNetByDoctor.set(
            p.doctor_id,
            (doctorNetByDoctor.get(p.doctor_id) || 0) + net,
          );
        });

      return data.map((d) => {
        const sub = subByDoctorId.get(d.id);
        const planId = sub?.plan_id || 'doctor_plan_1';
        const totalGross = revenueByDoctor.get(d.id) || 0;
        const totalPlatformFee = platformFeeByDoctor.get(d.id) || 0;
        const totalDoctorNet = doctorNetByDoctor.get(d.id) || 0;
        const totalConsults = aptCountByDoctor.get(d.id) || 0;
        const isVerified = Boolean(d.kyc_verified);
        const docCommissionRate =
          d.commission_rate !== null && d.commission_rate !== undefined
            ? Number(d.commission_rate)
            : globalCommissionRate;

        return {
          id: d.id,
          name: d.full_name || 'Dr. Unknown',
          email: d.email || '',
          specialty: d.specialty || 'General Practitioner',
          status: d.status || 'Active',
          kyc_verified: isVerified,
          verified: isVerified,
          totalAppointments: totalConsults,
          totalConsults: totalConsults,
          totalRevenue: totalGross,
          totalGross: totalGross,
          totalPlatformFee: totalPlatformFee,
          totalDoctorNet: totalDoctorNet,
          consultation_fee: d.consultation_fee || 0,
          commission_rate: docCommissionRate,
          commissionRate: docCommissionRate,
          global_commission_rate: globalCommissionRate,
          phone: d.phone || '',
          aiPlan: {
            id: planId,
            name: AdminService.CANONICAL_PLAN_NAMES[planId] || 'Doctor Starter',
            status: sub?.status || 'active',
            monthlyCredits:
              sub?.monthly_ai_credits ||
              (planId === 'doctor_plan_3'
                ? 300
                : planId === 'doctor_plan_2'
                  ? 100
                  : 25),
            creditsUsed: sub?.credits_used || 0,
            renewalDate: sub?.current_period_end || null,
          },
        };
      });
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getDoctorDetail(id: string) {
    try {
      const globalRate = await this.commissionService.getGlobalCommissionRate();
      const { data: doctor } = await this.supabase.admin
        .from('profiles')
        .select('*')
        .eq('id', id)
        .eq('role', ProfileRole.DOCTOR)
        .maybeSingle();
      if (!doctor) throw new NotFoundException(ERROR_MESSAGES.DOCTOR_NOT_FOUND);

      doctor.commission_rate =
        doctor.commission_rate !== null && doctor.commission_rate !== undefined
          ? Number(doctor.commission_rate)
          : globalRate;
      doctor.global_commission_rate = globalRate;

      const [
        { data: appointments },
        { data: payments },
        { data: aiSub },
        { data: aiTransactions },
        { data: docPayouts },
      ] = await Promise.all([
        this.supabase.admin
          .from('appointments')
          .select('id, patient_id, type, status, scheduled_date')
          .is('deleted_at', null)
          .eq('doctor_id', id)
          .order('scheduled_date', { ascending: false }),
        this.supabase.admin
          .from('payments')
          .select(
            'id, patient_id, amount, status, service, created_at, commission_rate, platform_fee_amount, provider_payout_amount',
          )
          .eq('doctor_id', id)
          .order('created_at', { ascending: false }),
        this.supabase.admin
          .from('ai_subscriptions')
          .select('*')
          .eq('user_id', id)
          .maybeSingle(),
        this.supabase.admin
          .from('ai_transactions')
          .select('*')
          .eq('user_id', id)
          .order('created_at', { ascending: false }),
        this.supabase.admin
          .from('payouts')
          .select('*')
          .eq('doctor_id', id)
          .order('requested_at', { ascending: false }),
      ]);

      const apts = appointments || [];
      const pays = payments || [];

      const patientIds = [
        ...new Set(
          [
            ...apts.map((a) => a.patient_id),
            ...pays.map((p) => p.patient_id),
          ].filter(Boolean),
        ),
      ];

      const { data: patientProfiles } = patientIds.length
        ? await this.supabase.admin
            .from('profiles')
            .select('id, full_name')
            .in('id', patientIds)
        : { data: [] as { id: string; full_name: string }[] };
      const nameByPatientId = new Map(
        (patientProfiles || []).map((p) => [p.id, p.full_name]),
      );

      const paidPayments = pays.filter((p) => p.status === 'Paid');

      // Gross revenue trend, last 6 months
      const now = new Date();
      const revenueByMonth = new Map<string, number>();
      paidPayments.forEach((p) => {
        const key = new Date(p.created_at).toISOString().slice(0, 7);
        revenueByMonth.set(
          key,
          (revenueByMonth.get(key) || 0) + Number(p.amount),
        );
      });
      const revenueTrend = Array.from({ length: 6 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
        const key = d.toISOString().slice(0, 7);
        return {
          month: d.toLocaleString('en-US', { month: 'short' }),
          revenue: revenueByMonth.get(key) || 0,
        };
      });

      // Appointment status breakdown
      const statusCounts = new Map<string, number>();
      apts.forEach((a) =>
        statusCounts.set(a.status, (statusCounts.get(a.status) || 0) + 1),
      );
      const appointmentStatusBreakdown = [...statusCounts.entries()].map(
        ([status, count]) => ({ status, count }),
      );

      const ledger = pays.slice(0, 20).map((p) => {
        const breakdown = CommissionCalculator.fromStoredPayment(p);
        return {
          id: p.id,
          patient: nameByPatientId.get(p.patient_id) || 'Patient',
          date: new Date(p.created_at).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
          service: p.service,
          amount: Number(p.amount),
          status: p.status,
          commissionRate: breakdown.commissionRate,
          platformFee: breakdown.commissionAmount,
          doctorNet: breakdown.providerPayoutAmount,
        };
      });

      // Compute doctor financial KPIs from stored per-payment amounts
      const totalPlatformFee = paidPayments.reduce(
        (sum, p) => sum + Number(p.platform_fee_amount || 0),
        0,
      );
      const totalDoctorNet = paidPayments.reduce(
        (sum, p) => sum + Number(p.provider_payout_amount || p.amount || 0),
        0,
      );

      const activePlanId = aiSub?.plan_id || 'doctor_plan_1';
      const monthlyCredits =
        aiSub?.monthly_ai_credits ||
        (activePlanId === 'doctor_plan_3'
          ? 300
          : activePlanId === 'doctor_plan_2'
            ? 100
            : 25);
      const creditsUsed = aiSub?.credits_used || 0;

      const aiSubscription = {
        id: aiSub?.id || null,
        planId: activePlanId,
        planName:
          AdminService.CANONICAL_PLAN_NAMES[activePlanId] || 'Doctor Starter',
        status: aiSub?.status || 'active',
        monthlyCredits,
        creditsUsed,
        creditsRemaining: Math.max(0, monthlyCredits - creditsUsed),
        renewalDate: aiSub?.current_period_end || null,
        billingCycle: aiSub?.billing_cycle || 'monthly',
        currency: aiSub?.currency || 'INR',
        amount: aiSub?.amount || 0,
      };

      const aiPurchaseHistory = (aiTransactions || []).map((t: any) => ({
        id: t.id,
        planId: t.plan_id,
        planName: AdminService.CANONICAL_PLAN_NAMES[t.plan_id] || t.plan_id,
        baseAmount: Number(t.base_amount || 0),
        finalAmount: Number(t.final_amount || 0),
        currency: t.original_currency || 'INR',
        gateway: t.gateway || 'Cashfree',
        gatewayTxnId: t.gateway_txn_id || null,
        status: t.status || 'Paid',
        createdAt: t.created_at,
      }));

      return {
        doctor,
        kpis: {
          totalGross: paidPayments.reduce(
            (sum, p) => sum + Number(p.amount),
            0,
          ),
          totalPlatformFee,
          totalDoctorNet,
          totalConsults:
            apts.filter((a) => a.status === AppointmentStatus.DONE).length ||
            apts.length,
          totalAppointments: apts.length,
          completedConsults: apts.filter(
            (a) => a.status === AppointmentStatus.DONE,
          ).length,
        },
        revenueTrend,
        appointmentStatusBreakdown,
        ledger,
        payouts: docPayouts || [],
        aiSubscription,
        aiPurchaseHistory,
      };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getDoctorLedger(id: string) {
    try {
      const { data: payments } = await this.supabase.admin
        .from('payments')
        .select(
          'id, patient_id, amount, status, service, created_at, commission_rate, platform_fee_amount, provider_payout_amount',
        )
        .eq('doctor_id', id)
        .order('created_at', { ascending: false });

      const pays = payments || [];
      const patientIds = [
        ...new Set(pays.map((p) => p.patient_id).filter(Boolean)),
      ];

      const { data: patientProfiles } = patientIds.length
        ? await this.supabase.admin
            .from('profiles')
            .select('id, full_name')
            .in('id', patientIds)
        : { data: [] as { id: string; full_name: string }[] };

      const nameByPatientId = new Map(
        (patientProfiles || []).map((p) => [p.id, p.full_name]),
      );

      return pays.map((p) => {
        const breakdown = CommissionCalculator.fromStoredPayment(p);
        return {
          id: p.id,
          patient: nameByPatientId.get(p.patient_id) || 'Patient',
          date: new Date(p.created_at).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
          rawDate: p.created_at,
          service: p.service,
          amount: Number(p.amount),
          status: p.status,
          commissionRate: breakdown.commissionRate,
          platformFee: breakdown.commissionAmount,
          doctorNet: breakdown.providerPayoutAmount,
        };
      });
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getDoctorPayouts(id: string) {
    try {
      const { data: payouts } = await this.supabase.admin
        .from('payouts')
        .select('*')
        .eq('doctor_id', id)
        .order('requested_at', { ascending: false });

      return (payouts || []).map((p) => ({
        ...p,
        amount: Number(p.amount),
      }));
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ─── Global Platform Commission (Single Source of Truth) ─────────────
  async getGlobalCommission() {
    try {
      const currentRate =
        await this.commissionService.getGlobalCommissionRate();
      const { data: history } = await this.supabase.admin
        .from('platform_commission_history')
        .select('*')
        .order('effective_from', { ascending: false });

      return {
        currentRate,
        history: history || [],
      };
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async updateGlobalCommission(
    admin: AuthUser,
    newRate: number,
    reason?: string,
  ) {
    try {
      const previousRate =
        await this.commissionService.getGlobalCommissionRate();
      const safeNewRate = Number(newRate);

      if (isNaN(safeNewRate) || safeNewRate < 0 || safeNewRate > 100) {
        throw new BadRequestException(
          'Commission rate must be between 0 and 100',
        );
      }

      // Upsert singleton landing_settings table
      const { error: updateError } = await this.supabase.admin
        .from('landing_settings')
        .upsert({ id: 1, platform_commission_rate: safeNewRate });

      if (updateError) {
        throw new InternalServerErrorException(
          `Failed to update global commission: ${updateError.message}`,
        );
      }

      // Verify if admin.id is present in profiles before using as foreign key
      let changedBy: string | null = null;
      if (admin?.id) {
        const { data: prof } = await this.supabase.admin
          .from('profiles')
          .select('id')
          .eq('id', admin.id)
          .maybeSingle();
        if (prof?.id) changedBy = prof.id;
      }

      // Insert audit history record
      await this.supabase.admin.from('platform_commission_history').insert({
        previous_rate: previousRate,
        new_rate: safeNewRate,
        effective_from: new Date().toISOString(),
        changed_by: changedBy,
        change_reason:
          reason ||
          `Admin updated global platform commission from ${previousRate}% to ${safeNewRate}%`,
      });

      // Write general audit log
      this.writeAudit(
        admin,
        'global_commission.update',
        'landing_settings',
        '1',
        { platform_commission_rate: previousRate },
        { platform_commission_rate: safeNewRate },
      );

      // Invalidate dynamic cache & sync static calculator
      this.commissionService.invalidateCache();
      CommissionCalculator.GLOBAL_COMMISSION_RATE = safeNewRate;
      this.invalidateStatsCache();

      return {
        currentRate: safeNewRate,
        previousRate,
        updatedAt: new Date().toISOString(),
      };
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new InternalServerErrorException(
        error?.message || ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async updateDoctorCommission(
    admin: AuthUser,
    id: string,
    commissionRate: number,
  ) {
    try {
      // Fetch current rate for audit trail
      const { data: current } = await this.supabase.admin
        .from('profiles')
        .select('commission_rate')
        .eq('id', id)
        .eq('role', ProfileRole.DOCTOR)
        .maybeSingle();
      if (!current)
        throw new NotFoundException(ERROR_MESSAGES.DOCTOR_NOT_FOUND);

      const previousRate = Number(current.commission_rate);

      // Update the doctor's commission rate
      const { data: updated, error } = await this.supabase.admin
        .from('profiles')
        .update({ commission_rate: commissionRate })
        .eq('id', id)
        .eq('role', ProfileRole.DOCTOR)
        .select('id, commission_rate')
        .maybeSingle();
      if (error || !updated)
        throw new NotFoundException(ERROR_MESSAGES.DOCTOR_NOT_FOUND);

      // Supersede the currently active history row
      await this.supabase.admin
        .from('doctor_commission_history')
        .update({
          status: 'Superseded',
          effective_to: new Date().toISOString(),
        })
        .eq('doctor_id', id)
        .eq('status', 'Active');

      // Insert new active commission history row
      await this.supabase.admin.from('doctor_commission_history').insert({
        doctor_id: id,
        commission_rate: commissionRate,
        previous_rate: previousRate,
        effective_from: new Date().toISOString(),
        status: 'Active',
        changed_by: admin.id,
        change_reason: `Admin changed from ${previousRate}% to ${commissionRate}%`,
      });

      // Audit trail
      this.writeAudit(
        admin,
        'commission.update',
        'profiles',
        id,
        { commission_rate: previousRate },
        { commission_rate: commissionRate },
      );

      return {
        doctorId: updated.id,
        commissionRate: Number(updated.commission_rate),
        previousRate,
        updatedAt: new Date().toISOString(),
      };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getDoctorCommissionHistory(doctorId: string) {
    const { data } = await this.supabase.admin
      .from('doctor_commission_history')
      .select('*')
      .eq('doctor_id', doctorId)
      .order('effective_from', { ascending: false });
    return data || [];
  }

  async getPendingVerifications(statusFilter?: string) {
    try {
      const [{ data: profiles }, { data: applications }] = await Promise.all([
        this.supabase.admin
          .from('profiles')
          .select(
            'id, full_name, email, specialty, created_at, registration_no, avatar_url, kyc_verified, status, verification_status, verification_notes, verified_at',
          )
          .eq('role', ProfileRole.DOCTOR)
          .order('created_at', { ascending: false })
          .limit(100),
        this.supabase.admin
          .from('provider_applications')
          .select(
            'id, full_name, email, specialty, submitted_at, status, registration_no, medical_council, experience_years, phone, country_code, clinic_name, license_file_name, license_file_url, license_file_type',
          )
          .eq('status', 'pending')
          .order('submitted_at', { ascending: false })
          .limit(50),
      ]);

      const fromProfiles = (profiles || [])
        .map((d: any) => {
          const vStatus =
            d.verification_status ||
            (d.kyc_verified
              ? d.status === 'Suspended'
                ? 'Suspended'
                : 'Verified'
              : 'Submitted');
          return {
            id: d.id,
            name: d.full_name || 'Unknown',
            email: d.email || '',
            specialty: d.specialty || 'General',
            country: 'IN',
            medical_council: 'State Medical Licensing Board',
            registration_no: d.registration_no,
            regNo: d.registration_no,
            kycVerified: Boolean(d.kyc_verified),
            verificationStatus: vStatus,
            verificationNotes: d.verification_notes || null,
            verifiedAt: d.verified_at || null,
            appliedOn: d.created_at
              ? new Date(d.created_at).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : '',
            source: 'registered',
            licenseFileUrl: d.avatar_url || null,
            docs: d.avatar_url
              ? [
                  {
                    name: 'Medical_Registration_Certificate.pdf',
                    url: d.avatar_url,
                    type: 'pdf',
                  },
                ]
              : [
                  {
                    name: 'Medical_Registration_Certificate.pdf',
                    url: '',
                    type: 'pdf',
                  },
                ],
          };
        })
        .filter((d) => {
          if (!statusFilter || statusFilter === 'All') {
            return d.verificationStatus !== 'Verified';
          }
          if (statusFilter === 'Pending') {
            return ['Submitted', 'Under Review', 'Needs Info'].includes(
              d.verificationStatus,
            );
          }
          return (
            d.verificationStatus.toLowerCase() === statusFilter.toLowerCase()
          );
        });

      const fromApplications =
        !statusFilter ||
        statusFilter === 'All' ||
        statusFilter === 'Pending' ||
        statusFilter === 'Submitted'
          ? (applications || []).map((a) => ({
              id: a.id,
              name: a.full_name || 'Unknown',
              email: a.email || '',
              specialty: a.specialty || 'General',
              verificationStatus: 'Submitted',
              kycVerified: false,
              appliedOn: a.submitted_at
                ? new Date(a.submitted_at).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })
                : '',
              source: 'application',
              phone: a.phone,
              country: a.country_code || 'IN',
              country_code: a.country_code || 'IN',
              registration_no: a.registration_no,
              regNo: a.registration_no,
              medical_council: a.medical_council || 'State Licensing Board',
              medicalCouncil: a.medical_council,
              experienceYears: a.experience_years,
              clinicName: a.clinic_name,
              licenseFileName: a.license_file_name,
              licenseFileUrl: a.license_file_url,
              licenseFileType: a.license_file_type,
              docs: a.license_file_url
                ? [
                    {
                      name: a.license_file_name || 'Medical_License.pdf',
                      url: a.license_file_url,
                      type: a.license_file_type || 'pdf',
                    },
                  ]
                : a.license_file_name
                  ? [{ name: a.license_file_name, url: '', type: 'pdf' }]
                  : [],
            }))
          : [];

      return [...fromApplications, ...fromProfiles];
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getDoctorVerificationHistory(doctorId: string) {
    const { data, error } = await this.supabase.admin
      .from('doctor_verification_history')
      .select('*')
      .eq('doctor_id', doctorId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      if (this.isMissingSchemaError(error)) return [];
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
    return data || [];
  }

  async updateDoctorVerification(
    admin: AuthUser,
    id: string,
    status: string,
    reason?: string,
  ) {
    try {
      const normalizedMap: Record<string, string> = {
        approved: 'Verified',
        verified: 'Verified',
        rejected: 'Rejected',
        under_review: 'Under Review',
        'under review': 'Under Review',
        needs_info: 'Needs Info',
        'needs info': 'Needs Info',
        suspended: 'Suspended',
        submitted: 'Submitted',
      };
      const canonicalStatus =
        normalizedMap[(status || '').toLowerCase().trim()] || 'Rejected';
      const isApproved = canonicalStatus === 'Verified';
      const cleanReason =
        reason?.trim() ||
        (canonicalStatus === 'Needs Info'
          ? 'Additional documentation or clearer medical council registration proof is required.'
          : 'Please review registration certificate requirements and resubmit.');

      const recordVerificationHistory = (
        source: string,
        prevStatus: string | null,
      ) => {
        this.supabase.admin
          .from('doctor_verification_history')
          .insert({
            doctor_id: id,
            source,
            previous_status: prevStatus,
            new_status: canonicalStatus,
            reason: cleanReason,
            reviewed_by: admin.id,
            reviewer_name: admin.profile?.full_name || admin.email || 'Admin',
          })
          .then(({ error }: any) => {
            if (error && !this.isMissingSchemaError(error)) {
              this.logger.warn(
                `Failed inserting doctor_verification_history: ${error.message}`,
              );
            }
          });
      };

      const { data: doctor } = await this.supabase.admin
        .from('profiles')
        .select()
        .eq('id', id)
        .eq('role', ProfileRole.DOCTOR)
        .maybeSingle();

      if (!doctor) {
        const { data: app } = await this.supabase.admin
          .from('provider_applications')
          .select()
          .eq('id', id)
          .maybeSingle();

        if (app) {
          const appStatus = isApproved
            ? 'approved'
            : canonicalStatus === 'Rejected'
              ? 'rejected'
              : 'pending';
          const { data: updatedApp } = await this.supabase.admin
            .from('provider_applications')
            .update({
              status: appStatus,
              reviewed_at: new Date().toISOString(),
            })
            .eq('id', id)
            .select()
            .maybeSingle();

          this.writeAudit(
            admin,
            'provider_application.update',
            'provider_applications',
            id,
            { status: app.status },
            { status: canonicalStatus, reason: cleanReason },
          );
          recordVerificationHistory('application', app.status);

          if (isApproved && app.email) {
            const normalizedEmail = app.email.trim().toLowerCase();
            const tempPassword = `HealNari-${randomBytes(9).toString('base64url')}`;

            let doctorUserId: string | undefined;
            let createdFreshAccount = false;

            const { data: existingProfile } = await this.supabase.admin
              .from('profiles')
              .select('id, role')
              .eq('email', normalizedEmail)
              .maybeSingle();

            if (existingProfile) {
              if (existingProfile.role === ProfileRole.ADMIN) {
                throw new ConflictException(
                  'An administrator account with this email already exists and cannot be overwritten via provider approval.',
                );
              }
              doctorUserId = existingProfile.id;
            } else {
              const { data: authUser, error: authError } =
                await this.supabase.admin.auth.admin.createUser({
                  email: normalizedEmail,
                  password: tempPassword,
                  email_confirm: true,
                  user_metadata: {
                    role: 'doctor',
                    full_name: app.full_name,
                    specialty: app.specialty,
                  },
                });

              if (authUser?.user?.id) {
                doctorUserId = authUser.user.id;
                createdFreshAccount = true;
              } else {
                this.logger.warn(
                  `Provider approval createUser conflict for ${normalizedEmail}: ${authError?.message}`,
                );
                throw new ConflictException(
                  'An authentication account with this email already exists. Have the applicant verify ownership via support/login before linking.',
                );
              }
            }

            if (doctorUserId) {
              await this.supabase.admin.from('profiles').upsert({
                id: doctorUserId,
                role: ProfileRole.DOCTOR,
                full_name: app.full_name,
                email: normalizedEmail,
                phone: app.phone,
                specialty: app.specialty,
                registration_no: app.registration_no,
                kyc_verified: true,
                verification_status: 'Verified',
                verified_by: admin.id,
                verified_at: new Date().toISOString(),
              });
            }

            let credentialUrl = this.email.getUrl(
              `/for-doctors?auth=login&email=${encodeURIComponent(normalizedEmail)}`,
            );
            if (createdFreshAccount) {
              const { data: linkData, error: linkError } =
                await this.supabase.admin.auth.admin.generateLink({
                  type: 'recovery',
                  email: normalizedEmail,
                  options: { redirectTo: this.email.getUrl('/reset-password') },
                });
              if (linkError || !linkData?.properties?.action_link) {
                this.logger.error(
                  `Could not generate doctor password setup link for provider application ${id}`,
                  linkError,
                );
                throw new InternalServerErrorException(
                  'Doctor account was created but its setup link could not be generated. Retry the approval notification.',
                );
              }
              credentialUrl = linkData.properties.action_link;
            }

            this.email
              .sendTemplateEmail({
                templateKey: 'doctor_welcome_credentials',
                to: normalizedEmail,
                variables: {
                  doctorName: app.full_name || 'Doctor',
                  email: normalizedEmail,
                  credentialUrl,
                  accountMessage: createdFreshAccount
                    ? 'Use this secure, one-time link to choose a password for your new account.'
                    : 'Sign in with your existing password. If needed, use Forgot Password to reset it.',
                  buttonLabel: createdFreshAccount
                    ? 'Set Your Password'
                    : 'Log In to Provider Dashboard',
                },
                entityType: 'provider_application',
                entityId: id,
                event: 'doctor_application_approved',
              })
              .catch(() => {});
          } else if (!isApproved && app.email) {
            this.email
              .sendTemplateEmail({
                templateKey: 'doctor_kyc_rejected',
                to: app.email,
                variables: {
                  doctorName: app.full_name || 'Doctor',
                  reason: cleanReason,
                  dashboardUrl: this.email.getUrl('/for-doctors'),
                },
                entityType: 'provider_application',
                entityId: id,
                event: 'doctor_application_rejected',
              })
              .catch(() => {});
          }

          return updatedApp;
        }

        throw new NotFoundException(ERROR_MESSAGES.DOCTOR_NOT_FOUND);
      }

      const prevVerifStatus =
        doctor.verification_status ||
        (doctor.kyc_verified ? 'Verified' : 'Submitted');
      const profilePatch: Record<string, any> = {
        kyc_verified: isApproved,
        verification_status: canonicalStatus,
        verification_notes: cleanReason,
        verified_by: admin.id,
        verified_at: isApproved ? new Date().toISOString() : doctor.verified_at,
      };
      if (canonicalStatus === 'Suspended') {
        profilePatch.status = 'Suspended';
      } else if (isApproved && doctor.status === 'Suspended') {
        profilePatch.status = 'Active';
      }

      let updateRes = await this.supabase.admin
        .from('profiles')
        .update(profilePatch)
        .eq('id', id)
        .select()
        .maybeSingle();

      if (updateRes.error && this.isMissingSchemaError(updateRes.error)) {
        updateRes = await this.supabase.admin
          .from('profiles')
          .update({
            kyc_verified: isApproved,
            ...(canonicalStatus === 'Suspended' ? { status: 'Suspended' } : {}),
          })
          .eq('id', id)
          .select()
          .maybeSingle();
      }

      const updated = updateRes.data || doctor;
      this.writeAudit(
        admin,
        'verification.update',
        'profiles',
        id,
        {
          kyc_verified: doctor.kyc_verified,
          verification_status: prevVerifStatus,
        },
        {
          kyc_verified: isApproved,
          verification_status: canonicalStatus,
          reason: cleanReason,
        },
      );
      recordVerificationHistory('registered', prevVerifStatus);
      this.invalidateStatsCache();

      this.notifications
        .create(id, {
          type: 'doctor_kyc_status',
          title: isApproved
            ? 'Medical Credentials Verified'
            : canonicalStatus === 'Under Review'
              ? 'Credential Review In Progress'
              : canonicalStatus === 'Needs Info'
                ? 'Verification Information Requested'
                : canonicalStatus === 'Suspended'
                  ? 'Practice Verification Suspended'
                  : 'Verification Update Required',
          message: isApproved
            ? 'Your medical credentials and registration details have been verified. You can now publish your schedule and accept consultations.'
            : `${canonicalStatus}: ${cleanReason}`,
          data: {
            path: isApproved
              ? '/doctor-dashboard/schedule'
              : '/doctor-dashboard/profile',
          },
        })
        .catch(() => {});

      if (doctor.email) {
        if (isApproved) {
          this.email
            .sendTemplateEmail({
              templateKey: 'doctor_kyc_approved',
              to: doctor.email,
              variables: {
                doctorName: doctor.full_name || 'Doctor',
                dashboardUrl: this.email.getUrl('/doctor-dashboard/schedule'),
              },
              entityType: 'doctor_kyc',
              entityId: updated.id,
              event: 'doctor_kyc_approved',
            })
            .catch(() => {});
        } else {
          this.email
            .sendTemplateEmail({
              templateKey: 'doctor_kyc_rejected',
              to: doctor.email,
              variables: {
                doctorName: doctor.full_name || 'Doctor',
                reason: cleanReason,
                dashboardUrl: this.email.getUrl('/doctor-dashboard/profile'),
              },
              entityType: 'doctor_kyc',
              entityId: updated.id,
              event: 'doctor_kyc_rejected',
            })
            .catch(() => {});
        }
      }

      return {
        doctorId: updated.id,
        statusUpdated: canonicalStatus,
        reason: cleanReason,
        processedAt: new Date().toISOString(),
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ConflictException
      )
        throw error;
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ─── Tickets & Disputes Desk ───────────────────────────────────────
  async getSupportTickets(filters?: {
    status?: string;
    priority?: string;
    category?: string;
    assignedAdminId?: string;
    search?: string;
  }) {
    try {
      let query = this.supabase.admin
        .from('support_tickets')
        .select()
        .order('created_at', { ascending: false })
        .limit(500);

      if (filters?.status && filters.status !== 'All') {
        query = query.eq('status', filters.status);
      }
      if (filters?.priority && filters.priority !== 'All') {
        query = query.eq('priority', filters.priority);
      }
      if (filters?.category && filters.category !== 'All') {
        query = query.eq('category', filters.category);
      }
      if (filters?.assignedAdminId) {
        query = query.eq('assigned_admin_id', filters.assignedAdminId);
      }

      const { data, error } = await query;
      if (error) {
        if (this.isMissingSchemaError(error)) {
          const fallback = await this.supabase.admin
            .from('support_tickets')
            .select()
            .order('created_at', { ascending: false })
            .limit(500);
          return fallback.data || [];
        }
        throw new InternalServerErrorException(
          ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
        );
      }

      let rows = data || [];
      if (filters?.search && filters.search.trim()) {
        const q = filters.search.trim().toLowerCase();
        rows = rows.filter(
          (t: any) =>
            String(t.subject || '')
              .toLowerCase()
              .includes(q) ||
            String(t.user_name || '')
              .toLowerCase()
              .includes(q) ||
            String(t.ticket_code || `TCK-${t.id}`)
              .toLowerCase()
              .includes(q),
        );
      }
      return rows;
    } catch (error) {
      if (error instanceof InternalServerErrorException) throw error;
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async updateSupportTicket(
    admin: AuthUser,
    ticketId: number,
    patch: {
      status?: string;
      priority?: string;
      category?: string;
      assignedAdminId?: string | null;
      internalNote?: string;
      replyMessage?: string;
    },
  ) {
    try {
      const { data: ticket } = await this.supabase.admin
        .from('support_tickets')
        .select()
        .eq('id', ticketId)
        .maybeSingle();
      if (!ticket) throw new NotFoundException('Ticket not found');

      const nowIso = new Date().toISOString();
      const updatePayload: Record<string, any> = {};
      if (patch.status) updatePayload.status = patch.status;
      if (patch.priority) updatePayload.priority = patch.priority;
      if (patch.category) updatePayload.category = patch.category;
      if (patch.assignedAdminId !== undefined) {
        updatePayload.assigned_admin_id = patch.assignedAdminId || null;
      }

      if (patch.status === 'Escalated' && !ticket.escalated_at) {
        updatePayload.escalated_at = nowIso;
      }
      if (patch.status === 'Resolved' || patch.status === 'Closed') {
        updatePayload.resolved_at = nowIso;
        updatePayload.resolved_by = admin.id;
      }

      if (patch.internalNote && patch.internalNote.trim()) {
        const existingNotes = Array.isArray(ticket.internal_notes)
          ? ticket.internal_notes
          : [];
        updatePayload.internal_notes = [
          ...existingNotes,
          {
            id: randomUUID(),
            authorId: admin.id,
            authorName: admin.profile?.full_name || admin.email || 'Admin',
            note: patch.internalNote.trim(),
            createdAt: nowIso,
          },
        ];
      }

      if (patch.replyMessage && patch.replyMessage.trim()) {
        const existingReplies = Array.isArray(ticket.replies)
          ? ticket.replies
          : [];
        updatePayload.replies = [
          ...existingReplies,
          {
            id: randomUUID(),
            sender: 'admin',
            senderId: admin.id,
            senderName: admin.profile?.full_name || 'HealNari Support',
            message: patch.replyMessage.trim(),
            createdAt: nowIso,
          },
        ];
      }

      let res = await this.supabase.admin
        .from('support_tickets')
        .update(updatePayload)
        .eq('id', ticketId)
        .select()
        .maybeSingle();

      if (res.error && this.isMissingSchemaError(res.error)) {
        const minimalPatch: Record<string, any> = {};
        if (patch.status) minimalPatch.status = patch.status;
        if (patch.priority) minimalPatch.priority = patch.priority;
        res = await this.supabase.admin
          .from('support_tickets')
          .update(minimalPatch)
          .eq('id', ticketId)
          .select()
          .maybeSingle();
      }

      const updated = res.data || ticket;
      this.writeAudit(
        admin,
        'ticket.update',
        'support_tickets',
        String(ticketId),
        {
          status: ticket.status,
          priority: ticket.priority,
          assigned_admin_id: ticket.assigned_admin_id || null,
        },
        updatePayload,
      );
      this.invalidateStatsCache();

      if (patch.replyMessage?.trim()) {
        if (ticket.user_id) {
          this.notifications
            .create(ticket.user_id, {
              type: 'support_reply',
              title: `Support Update: ${ticket.subject}`,
              message: patch.replyMessage.trim(),
              data: { ticketId },
            })
            .catch(() => {});
        }
        if (ticket.user_email) {
          this.email
            .sendMail({
              to: ticket.user_email,
              subject: `[HealNari Support #${ticket.ticket_code || ticket.id}] ${ticket.subject}`,
              html: `<p>Hello ${ticket.user_name || 'there'},</p><p>${patch.replyMessage.trim()}</p>`,
              event: 'support_ticket_reply',
            })
            .catch(() => {});
        }
      }

      return updated;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async resolveTicket(admin: AuthUser, ticketId: number) {
    return this.updateSupportTicket(admin, ticketId, { status: 'Resolved' });
  }

  // ─── Doctor-Owned Staff Oversight (Governance & Security Only) ───
  async getStaffOversight(filters?: {
    status?: string;
    doctorId?: string;
    search?: string;
  }) {
    const { data: memberships, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .select(
        'id, doctor_id, staff_user_id, employee_code, name, email, phone, role, role_key, department, status, invitation_status, last_login_at, created_at',
      )
      .order('created_at', { ascending: false })
      .limit(200);

    if (error && !this.isMissingSchemaError(error)) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }

    const { data: securityEvents, error: actErr } = await this.supabase.admin
      .from('doctor_staff_activity')
      .select(
        'id, doctor_id, membership_id, actor_user_id, action, module, metadata, created_at',
      )
      .in('action', [
        'unauthorized_access_attempt',
        'staff.suspended',
        'admin_emergency_suspend',
        'role.changed',
      ])
      .order('created_at', { ascending: false })
      .limit(100);

    if (actErr && !this.isMissingSchemaError(actErr)) {
      this.logger.warn(
        `Staff oversight activity query warning: ${actErr.message}`,
      );
    }

    const rows = memberships || [];
    const doctorIds = [
      ...new Set(rows.map((m: any) => m.doctor_id).filter(Boolean)),
    ];
    const { data: doctors } = doctorIds.length
      ? await this.supabase.admin
          .from('profiles')
          .select('id, full_name, specialty, clinic_name')
          .in('id', doctorIds)
      : { data: [] as any[] };
    const doctorById = new Map((doctors || []).map((d: any) => [d.id, d]));

    let enriched = rows.map((m: any) => {
      const doc = doctorById.get(m.doctor_id);
      return {
        ...m,
        doctorName: doc?.full_name || 'Clinic Doctor',
        doctorSpecialty: doc?.specialty || '',
        clinicName: doc?.clinic_name || '',
      };
    });

    if (filters?.status && filters.status !== 'All') {
      enriched = enriched.filter(
        (m: any) =>
          String(m.status || '').toLowerCase() ===
          filters.status!.toLowerCase(),
      );
    }
    if (filters?.doctorId) {
      enriched = enriched.filter((m: any) => m.doctor_id === filters.doctorId);
    }
    if (filters?.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      enriched = enriched.filter(
        (m: any) =>
          String(m.name || '')
            .toLowerCase()
            .includes(q) ||
          String(m.email || '')
            .toLowerCase()
            .includes(q) ||
          String(m.doctorName || '')
            .toLowerCase()
            .includes(q) ||
          String(m.employee_code || '')
            .toLowerCase()
            .includes(q),
      );
    }

    return {
      memberships: enriched,
      securityEvents: securityEvents || [],
      summary: {
        totalMemberships: rows.length,
        activeMemberships: rows.filter((r: any) => r.status === 'active')
          .length,
        suspendedMemberships: rows.filter((r: any) => r.status === 'suspended')
          .length,
        pendingInvites: rows.filter(
          (r: any) =>
            r.invitation_status === 'pending' || r.invitation_status === 'sent',
        ).length,
        unauthorizedAttemptCount: (securityEvents || []).filter(
          (e: any) => e.action === 'unauthorized_access_attempt',
        ).length,
      },
    };
  }

  async suspendCompromisedStaff(
    admin: AuthUser,
    membershipId: string,
    reason: string,
  ) {
    const cleanReason = (reason || '').trim();
    if (cleanReason.length < 10) {
      throw new BadRequestException(
        'Emergency suspension requires a security justification of at least 10 characters.',
      );
    }

    const { data: membership } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .select('id, doctor_id, staff_user_id, name, email, status')
      .eq('id', membershipId)
      .maybeSingle();

    if (!membership) {
      throw new NotFoundException('Clinic staff membership not found.');
    }

    const { data: updated, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .update({ status: 'suspended' })
      .eq('id', membershipId)
      .select()
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }

    this.supabase.admin
      .from('doctor_staff_activity')
      .insert({
        doctor_id: membership.doctor_id,
        membership_id: membershipId,
        actor_user_id: admin.id,
        action: 'admin_emergency_suspend',
        module: 'staff_oversight',
        metadata: { reason: cleanReason, suspendedByAdminId: admin.id },
      })
      .then(() => {});

    this.writeAudit(
      admin,
      'staff.emergency_suspend',
      'doctor_staff_memberships',
      membershipId,
      { status: membership.status },
      { status: 'suspended', reason: cleanReason },
    );

    if (membership.doctor_id) {
      this.notifications
        .create(membership.doctor_id, {
          type: 'security_alert',
          title: 'Clinic Staff Access Suspended by Platform Security',
          message: `${membership.name} (${membership.email}) was suspended for security review: ${cleanReason}`,
          data: { path: '/doctor-dashboard/staff' },
        })
        .catch(() => {});
    }

    return updated;
  }

  // ─── Refunds ─────────────────────────────────────────────────────
  async getRefundRequests() {
    try {
      const { data } = await this.supabase.admin
        .from('refund_requests')
        .select()
        .order('created_at', { ascending: false })
        .limit(500);
      return data || [];
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /** Actually calls Cashfree's refund API for gateway-linked payments —
   * previously this just flipped refund_requests.status to 'Processed' with
   * no money ever moving. Payments with no cf_order_id (manual/cash charges,
   * or rows predating the Cashfree integration) fall back to the old
   * admin-confirms-it-happened-manually behavior, since there's no gateway
   * transaction to call a refund API against. */
  async processRefund(admin: AuthUser, refundId: number) {
    const { data: refund } = await this.supabase.admin
      .from('refund_requests')
      .select()
      .eq('id', refundId)
      .maybeSingle();
    if (!refund) throw new NotFoundException('Refund not found');
    if (refund.status === 'Processed') return refund; // idempotent — don't double-refund on a retried click

    const payment = refund.payment_id
      ? (
          await this.supabase.admin
            .from('payments')
            .select()
            .eq('id', refund.payment_id)
            .maybeSingle()
        ).data
      : null;

    let cfRefundId: string | null = null;
    const deterministicRefundId = payment?.id
      ? `rf_auto_${payment.id}`
      : `rf_req_${refundId}`;

    // Already refunded by cron or another request — keep idempotent and reconcile request row
    if (payment?.status === 'Refunded') {
      const { data: reconciled } = await this.supabase.admin
        .from('refund_requests')
        .update({
          status: 'Processed',
          cf_refund_id: payment.txn_ref || null,
        })
        .eq('id', refundId)
        .eq('status', 'Pending')
        .select()
        .maybeSingle();
      return reconciled || refund;
    }

    if (payment?.cf_order_id) {
      const result = await this.cashfree.createRefund(
        payment.cf_order_id,
        Number(refund.amount),
        deterministicRefundId,
        refund.reason,
      );
      if (result.refund_status === 'FAILED') {
        throw new InternalServerErrorException(
          `Cashfree refund failed: ${result.refund_arn || result.refund_status}`,
        );
      }
      cfRefundId = result.cf_refund_id ? String(result.cf_refund_id) : deterministicRefundId;
      await this.supabase.admin
        .from('payments')
        .update({
          status: 'Refunded',
          txn_ref: cfRefundId,
          refund_amount: Number(refund.amount),
          refund_currency: payment.paid_currency || payment.currency || 'INR',
        })
        .eq('id', payment.id);
    } else if (payment) {
      // No gateway order to refund against (e.g. a doctor-recorded cash
      // charge) — this confirms the admin handled it out-of-band.
      await this.supabase.admin
        .from('payments')
        .update({
          status: 'Refunded',
          refund_amount: Number(refund.amount),
          refund_currency: payment.paid_currency || payment.currency || 'INR',
        })
        .eq('id', payment.id);
    }

    if (payment?.appointment_id) {
      await this.supabase.admin
        .from('appointments')
        .update({ refund_processed_at: new Date().toISOString() })
        .eq('id', payment.appointment_id);
    }

    const { data: updated } = await this.supabase.admin
      .from('refund_requests')
      .update({
        status: 'Processed',
        cf_refund_id: cfRefundId,
      })
      .eq('id', refundId)
      .eq('status', 'Pending')
      .select()
      .maybeSingle();

    if (!updated) {
      const { data: latest } = await this.supabase.admin
        .from('refund_requests')
        .select()
        .eq('id', refundId)
        .maybeSingle();
      return latest || refund;
    }

    this.writeAudit(
      admin,
      'refund.process',
      'refund_requests',
      String(refundId),
      { status: refund.status },
      { status: updated.status, cf_refund_id: cfRefundId },
    );

    const patientId = refund.patient_id || payment?.patient_id;
    if (patientId) {
      await this.notifications
        .create(patientId, {
          type: 'refund_processed',
          title: 'Refund Processed',
          message: `Your refund of ₹${Number(refund.amount).toFixed(0)} has been processed to your original payment method.`,
          data: { refundId, path: '/patient-dashboard/billing' },
        })
        .catch((err) =>
          this.logger.warn(
            `Failed to send refund notification to ${patientId}: ${err?.message}`,
          ),
        );

      const { data: patProfile } = await this.supabase.admin
        .from('profiles')
        .select('email, full_name')
        .eq('id', patientId)
        .maybeSingle();
      if (patProfile?.email) {
        this.email
          .sendTemplateEmail({
            templateKey: 'refund_completed',
            to: patProfile.email,
            variables: {
              patientName: patProfile.full_name || 'Patient',
              amount: `₹${Number(refund.amount).toFixed(0)}`,
              referenceId: cfRefundId || String(refundId),
              dashboardUrl: this.email.getUrl('/patient-dashboard/billing'),
            },
            entityType: 'refund',
            entityId: String(refundId),
            event: 'refund_completed',
          })
          .catch(() => {});
      }
    }

    return updated;
  }

  async updateAppointmentStatus(
    admin: AuthUser,
    id: string,
    status: string,
    reason?: string,
  ) {
    const { data: appointment } = await this.supabase.admin
      .from('appointments')
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, email), doctor:profiles!appointments_doctor_id_fkey(full_name, email)',
      )
      .eq('id', id)
      .maybeSingle();

    if (!appointment) throw new NotFoundException('Appointment not found');

    const oldStatus = appointment.status;
    const updatePayload: Record<string, any> = { status };
    if (status === 'Cancelled') {
      updatePayload.cancelled_by = admin.id;
      updatePayload.cancelled_at = new Date().toISOString();
      if (reason) updatePayload.cancellation_reason = reason;
    }

    const { data: updated, error } = await this.supabase.admin
      .from('appointments')
      .update(updatePayload)
      .eq('id', id)
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, email), doctor:profiles!appointments_doctor_id_fkey(full_name, email)',
      )
      .maybeSingle();

    if (error || !updated) {
      throw new InternalServerErrorException(
        error?.message || 'Failed to update appointment status',
      );
    }

    // Synchronize consultation_requests table if applicable
    if (status === 'Approved') {
      await this.supabase.admin
        .from('consultation_requests')
        .update({ status: 'Converted' })
        .eq('doctor_id', appointment.doctor_id)
        .eq('patient_id', appointment.patient_id)
        .eq('status', 'New');
    } else if (status === 'Cancelled') {
      await this.supabase.admin
        .from('consultation_requests')
        .update({ status: 'Closed' })
        .eq('doctor_id', appointment.doctor_id)
        .eq('patient_id', appointment.patient_id)
        .eq('status', 'New');

      // If paid, initiate refund request
      const { data: payment } = await this.supabase.admin
        .from('payments')
        .select()
        .eq('appointment_id', id)
        .eq('status', 'Paid')
        .maybeSingle();

      if (payment) {
        const { data: existingRefund } = await this.supabase.admin
          .from('refund_requests')
          .select('id')
          .eq('payment_id', payment.id)
          .maybeSingle();

        if (!existingRefund) {
          await this.supabase.admin
            .from('payments')
            .update({ status: 'Refund Pending' })
            .eq('id', payment.id);

          await this.supabase.admin.from('refund_requests').insert({
            patient_id: appointment.patient_id,
            patient_name: updated.patient?.full_name || 'Patient',
            payment_id: payment.id,
            amount: payment.amount,
            reason: reason || `Appointment cancelled by administrator`,
          });
        }
      }
    }

    this.writeAudit(
      admin,
      'appointment.status_override',
      'appointments',
      id,
      { status: oldStatus },
      { status, reason },
    );

    return updated;
  }

  // ─── Revenue & Multi-Currency Accounting ─────────────────────────
  async getRevenueData(reportingCurrency = 'INR') {
    try {
      const repCurr = (reportingCurrency || 'INR').toUpperCase();

      const [
        { count: completedCount },
        { data: allPayments },
        { data: allAiTransactions },
      ] = await Promise.all([
        this.supabase.admin
          .from('appointments')
          .select('*', { count: 'exact', head: true })
          .is('deleted_at', null)
          .eq('status', AppointmentStatus.DONE),
        this.supabase.admin
          .from('payments')
          .select(
            'id, amount, base_amount, original_amount, currency, base_currency, original_currency, reporting_amount, reporting_currency, fx_rate, fx_rate_source, fx_rate_timestamp, platform_fee_amount, provider_payout_amount, refund_amount, status, method, txn_ref, created_at, category, service, doctor_id, patient_id',
          )
          .in('status', ['Paid', 'Refunded', 'Insurance Claimed']),
        this.supabase.admin
          .from('ai_transactions')
          .select(
            'id, user_id, plan_id, original_currency, base_amount, final_amount, reporting_currency, reporting_amount, fx_rate_applied, gateway, gateway_txn_id, status, created_at',
          )
          .in('status', ['Paid', 'paid', 'success', 'Success', 'active']),
      ]);

      const payments = allPayments || [];
      const aiTxList = allAiTransactions || [];

      // 1. Original Currency Distribution Map (NEVER mixes currencies)
      const originalCurrencyMap = new Map<
        string,
        {
          currency: string;
          count: number;
          grossAmount: number;
          platformFeeAmount: number;
          providerPayoutAmount: number;
          refundAmount: number;
          netAmount: number;
        }
      >();

      // 2. Normalized Totals in requested reportingCurrency
      let totalGrossGMV = 0;
      let totalPlatformRevenue = 0;
      let totalProviderPayouts = 0;
      let totalRefundsAmount = 0;
      let settledCount = 0;

      // 3. Monthly Revenue Stream Map (Last 6 Months)
      const monthlyStreamMap = new Map<string, Record<string, any>>();
      const now = new Date();
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const month = d.toLocaleString('en-US', { month: 'short' });
        monthlyStreamMap.set(month, {
          month,
          grossReporting: 0,
          platformReporting: 0,
          USD: 0,
          INR: 0,
        });
      }

      // 4. Clinical Specialty Revenue Map (Normalized in reporting currency)
      const bySpecialtyMap = new Map<string, number>();

      // Process Payments
      payments.forEach((p) => {
        const origAmt = Number(p.original_amount || p.amount || 0);
        const origCurr = (
          p.original_currency ||
          p.currency ||
          'INR'
        ).toUpperCase();
        const isPaid = p.status === 'Paid' || p.status === 'Insurance Claimed';
        const isRefunded = p.status === 'Refunded';

        const breakdown = CommissionCalculator.fromStoredPayment(p);
        const platformFee = breakdown.commissionAmount;
        const providerPayout = breakdown.providerPayoutAmount;
        const refAmt = isRefunded ? origAmt : Number(p.refund_amount || 0);

        // Group by Original Currency
        const existing = originalCurrencyMap.get(origCurr) || {
          currency: origCurr,
          count: 0,
          grossAmount: 0,
          platformFeeAmount: 0,
          providerPayoutAmount: 0,
          refundAmount: 0,
          netAmount: 0,
        };

        existing.count += 1;
        if (isPaid) {
          existing.grossAmount = DecimalMath.add(existing.grossAmount, origAmt);
          existing.platformFeeAmount = DecimalMath.add(
            existing.platformFeeAmount,
            platformFee,
          );
          existing.providerPayoutAmount = DecimalMath.add(
            existing.providerPayoutAmount,
            providerPayout,
          );
        }
        if (refAmt > 0) {
          existing.refundAmount = DecimalMath.add(
            existing.refundAmount,
            refAmt,
          );
        }
        existing.netAmount = DecimalMath.subtract(
          existing.grossAmount,
          existing.refundAmount,
        );
        originalCurrencyMap.set(origCurr, existing);

        // Normalized Conversion to reportingCurrency
        if (isPaid) {
          settledCount++;
          const convertedGross = this.fxRateService.reproduceReportingValue(
            origAmt,
            origCurr,
            repCurr,
            p.fx_rate,
            p.reporting_currency,
            p.reporting_amount,
          );
          const convertedFee = this.fxRateService.reproduceReportingValue(
            platformFee,
            origCurr,
            repCurr,
            p.fx_rate,
            p.reporting_currency,
          );
          const convertedPayout = this.fxRateService.reproduceReportingValue(
            providerPayout,
            origCurr,
            repCurr,
            p.fx_rate,
            p.reporting_currency,
          );

          totalGrossGMV = DecimalMath.add(totalGrossGMV, convertedGross);
          totalPlatformRevenue = DecimalMath.add(
            totalPlatformRevenue,
            convertedFee,
          );
          totalProviderPayouts = DecimalMath.add(
            totalProviderPayouts,
            convertedPayout,
          );

          // Monthly Stream Bucket
          if (p.created_at) {
            const pDate = new Date(p.created_at);
            const monthKey = pDate.toLocaleString('en-US', { month: 'short' });
            if (monthlyStreamMap.has(monthKey)) {
              const mData = monthlyStreamMap.get(monthKey)!;
              mData.grossReporting = DecimalMath.add(
                mData.grossReporting,
                convertedGross,
              );
              mData.platformReporting = DecimalMath.add(
                mData.platformReporting,
                convertedFee,
              );
              if (mData[origCurr] !== undefined) {
                mData[origCurr] = DecimalMath.add(mData[origCurr], origAmt);
              }
            }
          }

          // Specialty Bucket
          const specialty = p.category || p.service || 'General Practice';
          const existingSpec = bySpecialtyMap.get(specialty) || 0;
          bySpecialtyMap.set(
            specialty,
            DecimalMath.add(existingSpec, convertedGross),
          );
        }

        if (refAmt > 0) {
          const convertedRefund = this.fxRateService.reproduceReportingValue(
            refAmt,
            origCurr,
            repCurr,
            p.fx_rate,
            p.reporting_currency,
          );
          totalRefundsAmount = DecimalMath.add(
            totalRefundsAmount,
            convertedRefund,
          );
        }
      });

      // Net platform revenue = total platform fees − commission portion of refunds.
      // Use stored per-payment commission rates rather than a hardcoded percentage.
      let refundedPlatformFees = 0;
      payments
        .filter((p) => p.status === 'Refunded')
        .forEach((p) => {
          const breakdown = CommissionCalculator.fromStoredPayment(p);
          const origCurr = (
            p.original_currency ||
            p.currency ||
            'INR'
          ).toUpperCase();
          refundedPlatformFees = DecimalMath.add(
            refundedPlatformFees,
            this.fxRateService.reproduceReportingValue(
              breakdown.commissionAmount,
              origCurr,
              repCurr,
              p.fx_rate,
              p.reporting_currency,
            ),
          );
        });
      // Process AI Plan Transactions (100% platform revenue)
      let aiTotalRevenue = 0;
      let aiDoctorPlansRevenue = 0;
      let aiPatientPlansRevenue = 0;
      let aiCount = 0;

      aiTxList.forEach((t) => {
        aiCount++;
        const origAmt = Number(t.final_amount || t.base_amount || 0);
        const origCurr = (t.original_currency || 'INR').toUpperCase();
        const convertedGross = this.fxRateService.reproduceReportingValue(
          origAmt,
          origCurr,
          repCurr,
          t.fx_rate_applied,
          t.reporting_currency,
        );

        totalGrossGMV = DecimalMath.add(totalGrossGMV, convertedGross);
        totalPlatformRevenue = DecimalMath.add(
          totalPlatformRevenue,
          convertedGross,
        );
        aiTotalRevenue = DecimalMath.add(aiTotalRevenue, convertedGross);

        if (t.plan_id?.startsWith('doctor')) {
          aiDoctorPlansRevenue = DecimalMath.add(
            aiDoctorPlansRevenue,
            convertedGross,
          );
        } else {
          aiPatientPlansRevenue = DecimalMath.add(
            aiPatientPlansRevenue,
            convertedGross,
          );
        }

        // Incorporate AI subscriptions into the Original Currency Distribution Map
        const existing = originalCurrencyMap.get(origCurr) || {
          currency: origCurr,
          count: 0,
          grossAmount: 0,
          platformFeeAmount: 0,
          providerPayoutAmount: 0,
          refundAmount: 0,
          netAmount: 0,
        };
        existing.count += 1;
        existing.grossAmount = DecimalMath.add(existing.grossAmount, origAmt);
        existing.platformFeeAmount = DecimalMath.add(
          existing.platformFeeAmount,
          origAmt,
        );
        existing.netAmount = DecimalMath.subtract(
          existing.grossAmount,
          existing.refundAmount,
        );
        originalCurrencyMap.set(origCurr, existing);

        // Monthly Stream Bucket for AI
        if (t.created_at) {
          const tDate = new Date(t.created_at);
          const monthKey = tDate.toLocaleString('en-US', { month: 'short' });
          if (monthlyStreamMap.has(monthKey)) {
            const mData = monthlyStreamMap.get(monthKey)!;
            mData.grossReporting = DecimalMath.add(
              mData.grossReporting,
              convertedGross,
            );
            mData.platformReporting = DecimalMath.add(
              mData.platformReporting,
              convertedGross,
            );
            if (mData[origCurr] !== undefined) {
              mData[origCurr] = DecimalMath.add(mData[origCurr], origAmt);
            }
          }
        }
      });

      // Specialty / Category Breakdown including AI
      bySpecialtyMap.set(
        'AI Subscriptions',
        DecimalMath.add(
          bySpecialtyMap.get('AI Subscriptions') || 0,
          aiTotalRevenue,
        ),
      );

      const netPlatformRevenue = DecimalMath.subtract(
        totalPlatformRevenue,
        refundedPlatformFees,
      );

      const currencyBreakdown = Array.from(originalCurrencyMap.values());
      const monthlyRevenueStream = Array.from(monthlyStreamMap.values());
      const revenueBySpecialty = Array.from(bySpecialtyMap.entries()).map(
        ([specialty, revenue]) => ({
          specialty,
          revenue,
          currency: repCurr,
        }),
      );

      // Detailed Ledger Records (Combining Consultations and AI Subscriptions)
      const aiTxFormatted = aiTxList.map((t) => {
        const origAmt = Number(t.final_amount || t.base_amount || 0);
        const origCurr = (t.original_currency || 'INR').toUpperCase();
        const repAmt = this.fxRateService.reproduceReportingValue(
          origAmt,
          origCurr,
          repCurr,
          t.fx_rate_applied,
          t.reporting_currency,
        );
        return {
          id: t.id,
          txnRef: t.gateway_txn_id || `AI-${t.id.slice(0, 8).toUpperCase()}`,
          rawDate: t.created_at,
          date: t.created_at
            ? new Date(t.created_at).toLocaleDateString('en-US', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })
            : '—',
          service: `AI Plan: ${AdminService.CANONICAL_PLAN_NAMES[t.plan_id] || t.plan_id}`,
          status: 'Paid',
          method: t.gateway || 'Cashfree',
          originalAmount: origAmt,
          originalCurrency: origCurr,
          reportingAmount: repAmt,
          reportingCurrency: repCurr,
          fxRate: t.fx_rate_applied || 1,
          fxRateSource: 'cashfree_checkout',
          fxRateTimestamp: t.created_at,
          platformFeeAmount: repAmt,
          providerPayoutAmount: 0,
          isAiSubscription: true,
          planId: t.plan_id,
        };
      });

      const paymentsFormatted = payments.map((p) => {
        const origAmt = Number(
          p.base_amount ?? p.original_amount ?? p.amount ?? 0,
        );
        const origCurr = (
          (p.base_currency ??
            p.original_currency ??
            p.currency ??
            'INR') as string
        ).toUpperCase();

        const repAmt = this.fxRateService.reproduceReportingValue(
          origAmt,
          origCurr,
          repCurr,
          p.fx_rate,
          p.reporting_currency,
        );
        const breakdown = CommissionCalculator.fromStoredPayment(p);

        return {
          id: p.id,
          txnRef: p.txn_ref || `TXN-${p.id.slice(0, 8).toUpperCase()}`,
          rawDate: p.created_at,
          date: p.created_at
            ? new Date(p.created_at).toLocaleDateString('en-US', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })
            : '—',
          service: p.service || 'Telehealth Consultation',
          status: p.status,
          method: p.method || 'Card / Stripe',
          originalAmount: origAmt,
          originalCurrency: origCurr,
          reportingAmount: repAmt,
          reportingCurrency: repCurr,
          fxRate:
            p.fx_rate ||
            (origCurr === repCurr
              ? 1
              : this.fxRateService.getRateQuote(origCurr, repCurr).rate),
          fxRateSource: p.fx_rate_source || 'live_ecb',
          fxRateTimestamp: p.fx_rate_timestamp || p.created_at,
          platformFeeAmount: this.fxRateService.reproduceReportingValue(
            breakdown.commissionAmount,
            origCurr,
            repCurr,
            p.fx_rate,
            p.reporting_currency,
          ),
          providerPayoutAmount: this.fxRateService.reproduceReportingValue(
            breakdown.providerPayoutAmount,
            origCurr,
            repCurr,
            p.fx_rate,
            p.reporting_currency,
          ),
          isAiSubscription: false,
        };
      });

      const allMergedTx = [...paymentsFormatted, ...aiTxFormatted];
      allMergedTx.sort((a, b) => {
        const timeA = new Date(a.rawDate || 0).getTime();
        const timeB = new Date(b.rawDate || 0).getTime();
        return timeB - timeA;
      });

      const transactions = allMergedTx.slice(0, 50);

      return {
        reportingCurrency: repCurr,
        normalizedTotals: {
          grossGMV: totalGrossGMV,
          platformRevenue: totalPlatformRevenue,
          providerPayouts: totalProviderPayouts,
          refundsTotal: totalRefundsAmount,
          netPlatformRevenue,
          totalTransactions: settledCount + aiCount,
          reportingCurrency: repCurr,
        },
        currentMonth: totalGrossGMV,
        completedConsultations: completedCount || settledCount,
        currencyBreakdown,
        monthlyRevenueStream,
        revenueBySpecialty,
        transactions,
        aiSubscriptionRevenue: {
          total: aiTotalRevenue,
          doctorPlansRevenue: aiDoctorPlansRevenue,
          patientPlansRevenue: aiPatientPlansRevenue,
          count: aiCount,
        },
      };
    } catch (error) {
      console.error(error);
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /** Real doctor-submitted payout requests (BillingService.requestPayout) */
  async getPayoutRequests() {
    try {
      const { data: payouts } = await this.supabase.admin
        .from('payouts')
        .select(
          'id, doctor_id, amount, method, status, reference_id, requested_at, processed_at',
        )
        .order('requested_at', { ascending: false });

      if (!payouts?.length) return [];

      const doctorIds = [...new Set(payouts.map((p) => p.doctor_id))];
      const { data: doctors } = await this.supabase.admin
        .from('profiles')
        .select('id, full_name, commission_rate, currency, country')
        .in('id', doctorIds);
      const doctorMap = new Map((doctors || []).map((d) => [d.id, d]));

      return payouts.map((p) => {
        const doc = doctorMap.get(p.doctor_id);
        return {
          id: p.id,
          displayId: `PO-${p.id.slice(0, 6).toUpperCase()}`,
          doctor: doc?.full_name || 'Unknown',
          amount: Number(p.amount),
          currency: doc?.currency || 'USD',
          country: doc?.country || 'US',
          feeCut: `${CommissionCalculator.resolveCommissionRate(doc?.commission_rate)}%`,
          date: p.requested_at
            ? new Date(p.requested_at).toLocaleDateString('en-US', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })
            : '',
          method: p.method,
          status:
            p.status === 'Paid'
              ? 'Processed'
              : p.status === 'Failed'
                ? 'Failed'
                : 'Pending',
          referenceId: p.reference_id || null,
        };
      });
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async processPayout(admin: AuthUser, id: string, referenceId: string) {
    try {
      // 1. Fetch existing payout state
      const { data: existing } = await this.supabase.admin
        .from('payouts')
        .select('id, doctor_id, amount, status, reference_id, processed_at')
        .eq('id', id)
        .maybeSingle();

      if (!existing) throw new NotFoundException('Payout record not found');

      // 2. Strict State Transition & Idempotency Rules
      if (existing.status === 'Paid') {
        if (existing.reference_id === referenceId) {
          // Idempotent retry with same settlement reference
          return {
            payoutId: existing.id,
            referenceId: existing.reference_id,
            status: 'Processed',
            processedAt: existing.processed_at,
          };
        }
        throw new BadRequestException(
          'This payout has already been processed with a different settlement reference ID.',
        );
      }

      if (existing.status === 'Failed' || existing.status === 'Cancelled') {
        throw new BadRequestException(
          `Cannot process a payout currently marked as ${existing.status}.`,
        );
      }

      // 3. Atomically update status to Paid
      const { data: updated, error } = await this.supabase.admin
        .from('payouts')
        .update({
          status: 'Paid',
          reference_id: referenceId,
          processed_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('id, doctor_id, amount')
        .maybeSingle();

      if (error || !updated) throw new NotFoundException('Payout not found');

      this.writeAudit(admin, 'payout.process', 'payouts', id, existing, {
        status: 'Paid',
        reference_id: referenceId,
      });

      // 4. In-App + Web Push notification to Doctor
      await this.notifications.create(updated.doctor_id, {
        type: 'payout_processed',
        title: 'Payout Processed',
        message: `Your payout of ₹${Number(updated.amount).toLocaleString('en-IN')} has been processed (Reference: ${referenceId}).`,
        data: {
          path: '/doctor-dashboard/revenue',
          referenceId,
          amount: updated.amount,
        },
      });

      // 5. Transactional Email to Doctor via database-managed template
      const { data: doc } = await this.supabase.admin
        .from('profiles')
        .select('email, full_name')
        .eq('id', updated.doctor_id)
        .maybeSingle();
      if (doc?.email) {
        const formattedAmount = `₹${Number(updated.amount).toLocaleString('en-IN')}`;
        const settlementDate = new Date().toLocaleDateString('en-IN');
        this.email
          .sendTemplateEmail({
            templateKey: 'doctor_payout_settlement',
            to: doc.email,
            variables: {
              doctorName: doc.full_name || 'Doctor',
              amount: formattedAmount,
              referenceId,
              settlementDate,
              dashboardUrl: this.email.getUrl('/doctor-dashboard/revenue'),
            },
            entityType: 'payout',
            entityId: updated.id,
            event: 'doctor_payout_settlement',
          })
          .catch(() => {});
      }

      return {
        payoutId: updated.id,
        referenceId,
        status: 'Processed',
        processedAt: new Date().toISOString(),
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      )
        throw error;
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * FinTech-Grade Automated Payout Reconciliation Engine
   * Cross-checks Total Doctor Earnings (payments.provider_payout_amount) against
   * Total Payout Obligations (payouts.amount) across all network doctors.
   */
  async reconcileDoctorPayouts() {
    try {
      const [{ data: payments }, { data: payouts }, { data: doctors }] =
        await Promise.all([
          this.supabase.admin
            .from('payments')
            .select('doctor_id, amount, provider_payout_amount, status')
            .in('status', ['Paid', 'Insurance Claimed']),
          this.supabase.admin
            .from('payouts')
            .select('doctor_id, amount, status, requested_at, reference_id'),
          this.supabase.admin
            .from('profiles')
            .select('id, full_name, email, specialty, currency')
            .eq('role', ProfileRole.DOCTOR),
        ]);

      const earnedByDoctor = new Map<string, number>();
      (payments || []).forEach((p) => {
        const amt = Number(p.provider_payout_amount || p.amount || 0);
        earnedByDoctor.set(
          p.doctor_id,
          DecimalMath.add(earnedByDoctor.get(p.doctor_id) || 0, amt),
        );
      });

      const paidOutByDoctor = new Map<string, number>();
      const processingByDoctor = new Map<string, number>();

      (payouts || []).forEach((po) => {
        const amt = Number(po.amount || 0);
        if (po.status === 'Paid') {
          paidOutByDoctor.set(
            po.doctor_id,
            DecimalMath.add(paidOutByDoctor.get(po.doctor_id) || 0, amt),
          );
        } else if (po.status === 'Processing') {
          processingByDoctor.set(
            po.doctor_id,
            DecimalMath.add(processingByDoctor.get(po.doctor_id) || 0, amt),
          );
        }
      });

      const doctorReconciliations = (doctors || []).map((doc) => {
        const totalEarned = earnedByDoctor.get(doc.id) || 0;
        const totalSettled = paidOutByDoctor.get(doc.id) || 0;
        const totalProcessing = processingByDoctor.get(doc.id) || 0;
        const totalCommitted = DecimalMath.add(totalSettled, totalProcessing);
        const outstandingPayable = DecimalMath.subtract(
          totalEarned,
          totalCommitted,
        );

        let reconciliationStatus: 'MATCHED' | 'DISCREPANCY' | 'OVERPAID' =
          'MATCHED';
        if (outstandingPayable < 0) {
          reconciliationStatus = 'OVERPAID';
        } else if (totalEarned > 0 && outstandingPayable > 0.01) {
          reconciliationStatus = 'DISCREPANCY';
        }

        return {
          doctorId: doc.id,
          doctorName: doc.full_name,
          email: doc.email,
          currency: doc.currency || 'INR',
          totalEarned,
          totalSettled,
          totalProcessing,
          outstandingPayable: Math.max(0, outstandingPayable),
          reconciliationStatus,
        };
      });

      const totalEarnedAll = doctorReconciliations.reduce(
        (sum, d) => DecimalMath.add(sum, d.totalEarned),
        0,
      );
      const totalSettledAll = doctorReconciliations.reduce(
        (sum, d) => DecimalMath.add(sum, d.totalSettled),
        0,
      );
      const totalProcessingAll = doctorReconciliations.reduce(
        (sum, d) => DecimalMath.add(sum, d.totalProcessing),
        0,
      );
      const totalOutstandingPayable = doctorReconciliations.reduce(
        (sum, d) => DecimalMath.add(sum, d.outstandingPayable),
        0,
      );

      return {
        timestamp: new Date().toISOString(),
        summary: {
          totalDoctorEarnings: totalEarnedAll,
          totalSettledPayouts: totalSettledAll,
          totalProcessingPayouts: totalProcessingAll,
          totalOutstandingPayable,
          discrepancyCount: doctorReconciliations.filter(
            (d) => d.reconciliationStatus !== 'MATCHED',
          ).length,
        },
        doctors: doctorReconciliations,
      };
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ─── Reports ─────────────────────────────────────────────────────
  async getPlatformReports() {
    try {
      const [
        { count: totalUsers },
        { count: totalAppointments },
        { count: completedAppointments },
        { count: cancelledAppointments },
      ] = await Promise.all([
        this.supabase.admin
          .from('profiles')
          .select('*', { count: 'exact', head: true }),
        this.supabase.admin
          .from('appointments')
          .select('*', { count: 'exact', head: true })
          .is('deleted_at', null),
        this.supabase.admin
          .from('appointments')
          .select('*', { count: 'exact', head: true })
          .is('deleted_at', null)
          .eq('status', AppointmentStatus.DONE),
        this.supabase.admin
          .from('appointments')
          .select('*', { count: 'exact', head: true })
          .is('deleted_at', null)
          .eq('status', AppointmentStatus.CANCELLED),
      ]);

      const { data: history } = await this.supabase.admin
        .from('reports_history')
        .select()
        .order('created_at', { ascending: false });

      const totalAppts = totalAppointments || 0;
      const completedAppts = completedAppointments || 0;

      return {
        summary: {
          totalRegisteredUsers: totalUsers || 0,
          totalAppointments: totalAppts,
          completedAppointments: completedAppts,
          cancelledAppointments: cancelledAppointments || 0,
          completionRate:
            totalAppts > 0
              ? `${Math.round((completedAppts / totalAppts) * 100)}%`
              : '0%',
        },
        history: history || [],
      };
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async buildPlatformReportDataset(
    type: string,
    from?: string,
    to?: string,
  ): Promise<{
    headers: string[];
    rows: unknown[][];
    summary: Record<string, any>;
  }> {
    const cleanType = (type || 'revenue').toLowerCase().trim();
    const fromIso = from ? new Date(from).toISOString() : null;
    const toDate = to ? new Date(to) : null;
    if (toDate) toDate.setHours(23, 59, 59, 999);
    const toIso = toDate ? toDate.toISOString() : null;

    const applyDate = <T>(q: T, col = 'created_at'): T => {
      let query: any = q;
      if (fromIso) query = query.gte(col, fromIso);
      if (toIso) query = query.lte(col, toIso);
      return query;
    };

    if (
      cleanType === 'revenue' ||
      cleanType === 'commission' ||
      cleanType === 'failed_payments'
    ) {
      let pq = applyDate(
        this.supabase.admin
          .from('payments')
          .select(
            'id, appointment_id, patient_id, doctor_id, amount, currency, status, category, platform_fee_amount, doctor_payout_amount, created_at',
          )
          .order('created_at', { ascending: false })
          .limit(2000),
      );
      if (cleanType === 'failed_payments') {
        pq = pq.eq('status', 'Failed');
      } else {
        pq = pq.eq('status', 'Paid');
      }
      const { data: payments } = await pq;
      const rowsList = payments || [];
      const docIds = [
        ...new Set(rowsList.map((r: any) => r.doctor_id).filter(Boolean)),
      ];
      const { data: docs } = docIds.length
        ? await this.supabase.admin
            .from('profiles')
            .select('id, full_name, specialty')
            .in('id', docIds)
        : { data: [] as any[] };
      const docMap = new Map((docs || []).map((d: any) => [d.id, d]));

      const headers = [
        'Payment ID',
        'Date',
        'Doctor',
        'Specialty',
        'Category',
        'Currency',
        'Gross Amount',
        'Platform Commission',
        'Doctor Payable',
        'Status',
      ];
      const rows = rowsList.map((p: any) => {
        const doc = docMap.get(p.doctor_id);
        const gross = Number(p.amount || 0);
        const fee = Number(p.platform_fee_amount || 0);
        const docPay = Number(
          p.doctor_payout_amount ?? Math.max(0, gross - fee),
        );
        return [
          p.id,
          p.created_at,
          doc?.full_name || p.doctor_id || 'Platform',
          doc?.specialty || '',
          p.category || 'Consultation',
          p.currency || 'INR',
          gross.toFixed(2),
          fee.toFixed(2),
          docPay.toFixed(2),
          p.status,
        ];
      });
      return {
        headers,
        rows,
        summary: {
          recordCount: rows.length,
          grossTotal: rowsList.reduce(
            (s: number, p: any) => s + Number(p.amount || 0),
            0,
          ),
          commissionTotal: rowsList.reduce(
            (s: number, p: any) => s + Number(p.platform_fee_amount || 0),
            0,
          ),
        },
      };
    }

    if (cleanType === 'doctor_earnings') {
      const [{ data: payments }, { data: docs }] = await Promise.all([
        applyDate(
          this.supabase.admin
            .from('payments')
            .select(
              'doctor_id, amount, platform_fee_amount, doctor_payout_amount, currency',
            )
            .eq('status', 'Paid')
            .limit(2000),
        ),
        this.supabase.admin
          .from('profiles')
          .select('id, full_name, email, specialty, kyc_verified')
          .eq('role', ProfileRole.DOCTOR),
      ]);
      const agg = new Map<
        string,
        { count: number; gross: number; fee: number; net: number }
      >();
      for (const p of payments || []) {
        if (!p.doctor_id) continue;
        const cur = agg.get(p.doctor_id) || {
          count: 0,
          gross: 0,
          fee: 0,
          net: 0,
        };
        const g = Number(p.amount || 0);
        const f = Number(p.platform_fee_amount || 0);
        const n = Number(p.doctor_payout_amount ?? Math.max(0, g - f));
        cur.count += 1;
        cur.gross += g;
        cur.fee += f;
        cur.net += n;
        agg.set(p.doctor_id, cur);
      }
      const headers = [
        'Doctor ID',
        'Doctor Name',
        'Email',
        'Specialty',
        'KYC Verified',
        'Paid Consultations',
        'Gross Earnings',
        'Platform Commission',
        'Net Doctor Payable',
      ];
      const rows = (docs || []).map((d: any) => {
        const s = agg.get(d.id) || { count: 0, gross: 0, fee: 0, net: 0 };
        return [
          d.id,
          d.full_name,
          d.email,
          d.specialty || '',
          d.kyc_verified ? 'Yes' : 'No',
          s.count,
          s.gross.toFixed(2),
          s.fee.toFixed(2),
          s.net.toFixed(2),
        ];
      });
      return { headers, rows, summary: { recordCount: rows.length } };
    }

    if (cleanType === 'refunds') {
      const { data: refunds } = await applyDate(
        this.supabase.admin
          .from('refund_requests')
          .select(
            'id, payment_id, appointment_id, amount, reason, status, created_at',
          )
          .order('created_at', { ascending: false })
          .limit(1000),
      );
      const list = refunds || [];
      return {
        headers: [
          'Refund ID',
          'Payment ID',
          'Appointment ID',
          'Amount',
          'Reason',
          'Status',
          'Created At',
        ],
        rows: list.map((r: any) => [
          r.id,
          r.payment_id || '',
          r.appointment_id || '',
          Number(r.amount || 0).toFixed(2),
          r.reason || '',
          r.status,
          r.created_at,
        ]),
        summary: {
          recordCount: list.length,
          totalRefundAmount: list.reduce(
            (s: number, r: any) => s + Number(r.amount || 0),
            0,
          ),
        },
      };
    }

    if (cleanType === 'settlements' || cleanType === 'payouts') {
      const { data: payouts } = await applyDate(
        this.supabase.admin
          .from('doctor_payouts')
          .select(
            'id, doctor_id, amount, currency, status, reference_id, processed_at, created_at',
          )
          .order('created_at', { ascending: false })
          .limit(1000),
      );
      const list = payouts || [];
      return {
        headers: [
          'Payout ID',
          'Doctor ID',
          'Currency',
          'Amount',
          'Status',
          'Reference ID',
          'Processed At',
          'Requested At',
        ],
        rows: list.map((p: any) => [
          p.id,
          p.doctor_id,
          p.currency || 'INR',
          Number(p.amount || 0).toFixed(2),
          p.status,
          p.reference_id || '',
          p.processed_at || '',
          p.created_at,
        ]),
        summary: { recordCount: list.length },
      };
    }

    // Default / Appointments / Operational Audit
    const { data: appts } = await applyDate(
      this.supabase.admin
        .from('appointments')
        .select(
          'id, patient_id, doctor_id, specialty, type, status, scheduled_date, scheduled_time, booking_source, created_at',
        )
        .is('deleted_at', null)
        .order('scheduled_date', { ascending: false })
        .limit(2000),
    );
    const list = appts || [];
    return {
      headers: [
        'Appointment ID',
        'Scheduled Date',
        'Scheduled Time',
        'Specialty',
        'Type',
        'Booking Source',
        'Status',
        'Patient ID',
        'Doctor ID',
      ],
      rows: list.map((a: any) => [
        a.id,
        a.scheduled_date,
        a.scheduled_time,
        a.specialty || '',
        a.type || '',
        a.booking_source || 'online',
        a.status,
        a.patient_id,
        a.doctor_id,
      ]),
      summary: { recordCount: list.length },
    };
  }

  async generateReport(
    name: string,
    type: string,
    admin?: AuthUser,
    from?: string,
    to?: string,
  ) {
    try {
      const dataset = await this.buildPlatformReportDataset(type, from, to);
      const csvLines = [
        dataset.headers.map(csvEscapeCell).join(','),
        ...dataset.rows.map((r) => r.map(csvEscapeCell).join(',')),
      ];
      const csvContent = csvLines.join('\r\n');
      const byteLength = Buffer.byteLength(csvContent, 'utf8');
      const sizeStr =
        byteLength >= 1024 * 1024
          ? `${(byteLength / (1024 * 1024)).toFixed(2)} MB`
          : `${Math.max(1, Math.ceil(byteLength / 1024))} KB`;

      const reportId = `RPT-${Date.now().toString().slice(-6)}`;
      const { data: record } = await this.supabase.admin
        .from('reports_history')
        .insert({
          report_id: reportId,
          name: name?.trim() || `${type} Report`,
          type,
          size: sizeStr,
          status: 'Generated',
        })
        .select()
        .maybeSingle();

      if (admin) {
        this.writeAudit(
          admin,
          'report.generate',
          'reports_history',
          reportId,
          null,
          { name, type, rows: dataset.rows.length, size: sizeStr, from, to },
        );
      }

      return {
        ...(record || {
          report_id: reportId,
          name,
          type,
          size: sizeStr,
          status: 'Generated',
          created_at: new Date().toISOString(),
        }),
        rowCount: dataset.rows.length,
        summary: dataset.summary,
        csvContent,
      };
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ─── CMS Articles ─────────────────────────────────────────────────
  async getCmsArticles() {
    try {
      const { data } = await this.supabase.admin
        .from('cms_articles')
        .select('*')
        .order('created_at', { ascending: false });
      return (data || []).map((a) => ({
        ...a,
        date: a.updated_at
          ? new Date(a.updated_at).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : '',
      }));
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getPublicCmsArticles() {
    try {
      const { data } = await this.supabase.admin
        .from('cms_articles')
        .select('*')
        .eq('status', 'Published')
        .order('created_at', { ascending: false });
      return (data || []).map((a) => ({
        ...a,
        date: a.updated_at
          ? new Date(a.updated_at).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : '',
      }));
    } catch {
      return [];
    }
  }

  async getPublicCmsArticleBySlugOrId(slugOrId: string) {
    try {
      let query = this.supabase.admin
        .from('cms_articles')
        .select('*')
        .eq('status', 'Published');

      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          slugOrId,
        );
      if (isUuid) {
        query = query.or(`id.eq.${slugOrId},slug.eq.${slugOrId}`);
      } else {
        query = query.eq('slug', slugOrId);
      }
      const { data } = await query.maybeSingle();
      return data;
    } catch {
      return null;
    }
  }

  async generateSitemapXml(): Promise<string> {
    try {
      const frontendUrl = process.env.FRONTEND_URL || 'https://healnari.com';

      const { data: articles } = await this.supabase.admin
        .from('cms_articles')
        .select('slug, updated_at, published_at')
        .eq('status', 'Published')
        .order('published_at', { ascending: false });

      const staticUrls = [
        '/',
        '/for-doctors',
        '/login',
        '/conditions/general-medicine-primary-care',
        '/conditions/pcos-treatment-online',
        '/conditions/gynecology-womens-health',
        '/conditions/thyroid-consultation',
        '/conditions/hormonal-dermatology-acne',
        '/conditions/hair-loss-trichology',
        '/conditions/clinical-nutrition-dietetics',
        '/conditions/yoga-movement-therapy',
        '/conditions/fertility-preconception-care',
      ];

      const now = new Date().toISOString();

      let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
      xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;

      for (const url of staticUrls) {
        xml += `  <url>\n    <loc>${frontendUrl}${url}</loc>\n    <lastmod>${now}</lastmod>\n  </url>\n`;
      }

      if (articles && articles.length > 0) {
        for (const article of articles) {
          if (!article.slug) continue;
          const lastmod = article.updated_at || article.published_at || now;
          xml += `  <url>\n    <loc>${frontendUrl}/learn/${article.slug}</loc>\n    <lastmod>${new Date(lastmod).toISOString()}</lastmod>\n  </url>\n`;
        }
      }

      xml += `</urlset>`;
      return xml;
    } catch (error) {
      this.logger.error('Error generating sitemap', error);
      return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>`;
    }
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async publishScheduledArticles() {
    try {
      const now = new Date().toISOString();
      const { data: scheduled } = await this.supabase.admin
        .from('cms_articles')
        .select('id, scheduled_at')
        .eq('status', 'Scheduled')
        .lte('scheduled_at', now);

      if (scheduled && scheduled.length > 0) {
        for (const article of scheduled) {
          await this.supabase.admin
            .from('cms_articles')
            .update({ status: 'Published', published_at: now })
            .eq('id', article.id);
          this.logger.log(`Published scheduled article: ${article.id}`);
        }
      }
    } catch (error) {
      this.logger.error('Failed to publish scheduled articles', error);
    }
  }

  async createCmsArticle(body: any) {
    try {
      const displayId = `C-${Math.floor(Math.random() * 9000) + 100}`;
      const slug =
        body.slug ||
        (body.title
          ? body.title
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/(^-|-$)/g, '')
          : `guide-${Date.now()}`);

      const payload: any = {
        title: body.title,
        author: body.author,
        category: body.category,
        status: body.status || 'Draft',
        display_id: displayId,
        summary: body.summary || '',
        content: body.content || '',
        slug,
        read_time: body.readTime || body.read_time || '5 min read',
        tags: Array.isArray(body.tags)
          ? body.tags
          : body.tags
            ? [body.tags]
            : [],
        seo_title: body.seo_title,
        meta_description: body.meta_description,
        canonical_url: body.canonical_url,
        robots: body.robots || 'INDEX, FOLLOW',
        primary_keyword: body.primary_keyword,
        search_intent: body.search_intent,
        featured_image: body.featured_image,
        image_alt: body.image_alt,
        medical_reviewer: body.medical_reviewer,
        medical_reviewer_credentials: body.medical_reviewer_credentials,
        reviewer_name: body.reviewer_name || body.medical_reviewer,
        review_status: body.review_status || 'Approved',
        seo_description: body.seo_description || body.meta_description,
        references_json: body.references_json || [],
        topic_cluster: body.topic_cluster,
        related_conditions: body.related_conditions || [],
        related_specialties: body.related_specialties || [],
      };

      if (payload.status === 'Published') {
        payload.published_at = new Date().toISOString();
      }
      if (payload.status === 'Scheduled' && body.scheduled_at) {
        payload.scheduled_at = body.scheduled_at;
      }

      let res = await this.supabase.admin
        .from('cms_articles')
        .insert(payload)
        .select()
        .maybeSingle();

      if (res.error) {
        const basicPayload = {
          title: body.title,
          author: body.author,
          category: body.category,
          status: body.status || 'Draft',
          display_id: displayId,
        };
        res = await this.supabase.admin
          .from('cms_articles')
          .insert(basicPayload)
          .select()
          .maybeSingle();
      }

      return res.data;
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async updateCmsArticleStatus(id: string, status: string) {
    try {
      const { data } = await this.supabase.admin
        .from('cms_articles')
        .update({ status })
        .eq('id', id)
        .select()
        .maybeSingle();
      return data;
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async updateCmsArticle(id: string, body: any) {
    try {
      const slug =
        body.slug ||
        (body.title
          ? body.title
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/(^-|-$)/g, '')
          : undefined);
      const payload: any = {
        title: body.title,
        author: body.author,
        category: body.category,
        summary: body.summary,
        content: body.content,
        status: body.status,
        slug,
        read_time: body.readTime || body.read_time,
        tags: Array.isArray(body.tags)
          ? body.tags
          : body.tags
            ? [body.tags]
            : undefined,
        seo_title: body.seo_title,
        meta_description: body.meta_description,
        canonical_url: body.canonical_url,
        robots: body.robots,
        primary_keyword: body.primary_keyword,
        search_intent: body.search_intent,
        featured_image: body.featured_image,
        image_alt: body.image_alt,
        medical_reviewer: body.medical_reviewer,
        medical_reviewer_credentials: body.medical_reviewer_credentials,
        reviewer_name: body.reviewer_name || body.medical_reviewer,
        review_status: body.review_status,
        seo_description: body.seo_description || body.meta_description,
        references_json: body.references_json,
        topic_cluster: body.topic_cluster,
        related_conditions: body.related_conditions,
        related_specialties: body.related_specialties,
      };

      if (body.status === 'Published' && !body.published_at) {
        payload.published_at = new Date().toISOString();
      }
      if (body.status === 'Scheduled' && body.scheduled_at) {
        payload.scheduled_at = body.scheduled_at;
      }

      Object.keys(payload).forEach(
        (k) => payload[k] === undefined && delete payload[k],
      );

      // Simple version history logging
      if (body.status && body.title && body.content) {
        // Best effort async version history creation
        this.supabase.admin
          .from('cms_content_versions')
          .insert({
            article_id: id,
            version_number: Date.now(), // Simplified version number logic
            title: body.title,
            content: body.content,
            seo_metadata: {
              seo_title: body.seo_title,
              meta_description: body.meta_description,
              canonical_url: body.canonical_url,
            },
            changed_by: 'Admin',
          })
          .then((res) => {
            if (res.error)
              this.logger.error('Failed to save version history', res.error);
          });
      }

      let res = await this.supabase.admin
        .from('cms_articles')
        .update(payload)
        .eq('id', id)
        .select()
        .maybeSingle();

      if (res.error) {
        const basicPayload = {
          title: body.title,
          author: body.author,
          category: body.category,
          status: body.status,
        };
        res = await this.supabase.admin
          .from('cms_articles')
          .update(basicPayload)
          .eq('id', id)
          .select()
          .maybeSingle();
      }

      return res.data;
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async deleteCmsArticle(id: string) {
    try {
      await this.supabase.admin.from('cms_articles').delete().eq('id', id);
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ─── Landing Page Settings (Database) ─────────────────────────────

  async getLandingSettings() {
    try {
      const { data, error } = await this.supabase.admin
        .from('landing_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      const defaultToggles = {
        showEmergencyBanner: false,
        showPromoBanner: true,
        showStats: true,
        showConditions: true,
        showPcosDiagram: true,
        showHolisticApproach: true,
        showHowItWorks: true,
        showAiShowcase: true,
        showFeaturedDoctors: true,
        showOutcomes: true,
        showTestimonials: true,
        showCycleTracker: true,
        showLabTests: true,
        showHealthTips: true,
        showPricing: true,
        showFaq: true,
        showNewsletter: true,
        showFloatingCTA: true,
        showProviderHero: true,
        showProviderBenefits: true,
        showDoctorAiShowcase: true,
        showProviderCalculator: true,
        showProviderComparison: true,
        showProviderTestimonials: true,
        showProviderSecurity: true,
        showProviderFaq: true,
      };

      if (error || !data) {
        return {
          heroTitle: 'Specialized Medical Care, Delivered with Precision.',
          heroSubtitle:
            'Consult council-verified Gynaecologists, Endocrinologists, Dermatologists, General Physicians, and Nutritionists online or in-clinic with structured digital prescriptions and clinician-guided follow-up.',
          providerHeroTitle: 'Empower Your Practice with HealNari',
          providerHeroSubtitle:
            'Launch your independent digital practice on HealNari with zero overhead. Treat high-intent patients across multiple specialties with AI-powered EMR, instant digital prescriptions, and transparent weekly payouts.',
          pricingAmount: 799,
          platformCommissionRate: 10,
          toggles: defaultToggles,
          promoText: 'Use code HEALTH20 for 20% off your first consultation!',
          faqs: { patient: [], provider: [] },
          testimonials: { patient: [], provider: [] },
          seoMetadata: { patient: {}, provider: {} },
          heroCta: { patient: {}, provider: {} },
          announcements: [],
        };
      }

      return {
        heroTitle: data.hero_title,
        heroSubtitle: data.hero_subtitle,
        providerHeroTitle: data.provider_hero_title,
        providerHeroSubtitle: data.provider_hero_subtitle,
        pricingAmount:
          data.pricing_amount !== undefined ? data.pricing_amount : 799,
        platformCommissionRate:
          data.platform_commission_rate !== undefined &&
          data.platform_commission_rate !== null
            ? Number(data.platform_commission_rate)
            : 10,
        toggles: { ...defaultToggles, ...(data.toggles || {}) },
        promoText: data.promo_text,
        faqs: data.faqs || data.toggles?._faqs || { patient: [], provider: [] },
        testimonials: data.testimonials ||
          data.toggles?._testimonials || { patient: [], provider: [] },
        seoMetadata: data.seo_metadata ||
          data.toggles?._seoMetadata || { patient: {}, provider: {} },
        heroCta: data.hero_cta ||
          data.toggles?._heroCta || { patient: {}, provider: {} },
        announcements: data.announcements || data.toggles?._announcements || [],
      };
    } catch (error) {
      console.error('Failed to fetch landing settings:', error);
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async updateLandingSettings(settings: any, admin?: AuthUser) {
    try {
      const existingSettings = await this.getLandingSettings();
      const previousRate = existingSettings.platformCommissionRate;
      const newRate =
        settings.platformCommissionRate !== undefined
          ? Number(settings.platformCommissionRate)
          : previousRate;

      const mergedToggles = {
        ...(existingSettings.toggles || {}),
        ...(settings.toggles || {}),
        _faqs:
          settings.faqs !== undefined ? settings.faqs : existingSettings.faqs,
        _testimonials:
          settings.testimonials !== undefined
            ? settings.testimonials
            : existingSettings.testimonials,
        _seoMetadata:
          settings.seoMetadata !== undefined
            ? settings.seoMetadata
            : existingSettings.seoMetadata,
        _heroCta:
          settings.heroCta !== undefined
            ? settings.heroCta
            : existingSettings.heroCta,
        _announcements:
          settings.announcements !== undefined
            ? settings.announcements
            : existingSettings.announcements,
      };

      const updatedSettings: any = {
        hero_title:
          settings.heroTitle !== undefined
            ? settings.heroTitle
            : existingSettings.heroTitle,
        hero_subtitle:
          settings.heroSubtitle !== undefined
            ? settings.heroSubtitle
            : existingSettings.heroSubtitle,
        provider_hero_title:
          settings.providerHeroTitle !== undefined
            ? settings.providerHeroTitle
            : existingSettings.providerHeroTitle,
        provider_hero_subtitle:
          settings.providerHeroSubtitle !== undefined
            ? settings.providerHeroSubtitle
            : existingSettings.providerHeroSubtitle,
        pricing_amount:
          settings.pricingAmount !== undefined
            ? settings.pricingAmount
            : existingSettings.pricingAmount,
        platform_commission_rate: newRate,
        promo_text:
          settings.promoText !== undefined
            ? settings.promoText
            : existingSettings.promoText,
        toggles: mergedToggles,
      };

      if (settings.faqs !== undefined) updatedSettings.faqs = settings.faqs;
      if (settings.testimonials !== undefined)
        updatedSettings.testimonials = settings.testimonials;
      if (settings.seoMetadata !== undefined)
        updatedSettings.seo_metadata = settings.seoMetadata;
      if (settings.heroCta !== undefined)
        updatedSettings.hero_cta = settings.heroCta;
      if (settings.announcements !== undefined)
        updatedSettings.announcements = settings.announcements;

      let res = await this.supabase.admin
        .from('landing_settings')
        .upsert({ id: 1, ...updatedSettings })
        .select()
        .maybeSingle();

      if (res.error) {
        delete updatedSettings.faqs;
        delete updatedSettings.testimonials;
        delete updatedSettings.seo_metadata;
        delete updatedSettings.hero_cta;
        delete updatedSettings.announcements;

        res = await this.supabase.admin
          .from('landing_settings')
          .upsert({ id: 1, ...updatedSettings })
          .select()
          .maybeSingle();
      }

      if (res.error) {
        console.error('Failed to update landing settings:', res.error);
        throw new InternalServerErrorException(
          ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
        );
      }

      // If commission rate changed via Landing Settings, record audit history & sync calculator
      if (
        settings.platformCommissionRate !== undefined &&
        newRate !== previousRate
      ) {
        let changedBy: string | null = null;
        if (admin?.id) {
          const { data: prof } = await this.supabase.admin
            .from('profiles')
            .select('id')
            .eq('id', admin.id)
            .maybeSingle();
          if (prof?.id) changedBy = prof.id;
        }

        await this.supabase.admin.from('platform_commission_history').insert({
          previous_rate: previousRate,
          new_rate: newRate,
          effective_from: new Date().toISOString(),
          changed_by: changedBy,
          change_reason:
            'Admin updated platform commission via Landing Page Settings',
        });

        this.commissionService.invalidateCache();
        CommissionCalculator.GLOBAL_COMMISSION_RATE = newRate;
        this.invalidateStatsCache();
      }

      return this.getLandingSettings();
    } catch (error) {
      console.error('Failed to update landing settings:', error);
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ─── Message Templates ───────────────────────────────────────────
  async getMessageTemplates() {
    try {
      const { data } = await this.supabase.admin
        .from('message_templates')
        .select()
        .order('created_at', { ascending: false });

      const rows = data || [];
      const fallbackCatalog = this.email.getFallbackTemplatesCatalog();
      const fallbackBySlug = new Map(fallbackCatalog.map((f) => [f.slug, f]));
      const merged: any[] = [];
      const seenSlugs = new Set<string>();

      for (const row of rows) {
        if (row.slug) seenSlugs.add(row.slug);
        const fb = row.slug ? fallbackBySlug.get(row.slug) : undefined;
        const hasLegacySeed =
          fb &&
          ['#6B46C1', '#2A1647', '#FAF5FF', '{{password}}'].some((m) =>
            String(row.content || '').includes(m),
          );
        merged.push(
          hasLegacySeed
            ? {
                ...row,
                name: fb.name,
                audience: fb.audience,
                category: fb.category,
                subject: fb.subject,
                preheader: fb.preheader,
                content: fb.content,
                variables_hint: fb.variables_hint,
              }
            : row,
        );
      }

      for (const fb of fallbackCatalog) {
        if (!seenSlugs.has(fb.slug)) {
          merged.push({ id: `fallback:${fb.slug}`, ...fb });
        }
      }

      return merged;
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  previewEmailTemplate(body: {
    slug?: string;
    subject?: string;
    content?: string;
    preheader?: string;
    audience?: string;
    variables?: Record<string, any>;
  }) {
    return this.email.renderTemplatePreview(body);
  }

  async getEmailLogs(status?: string, limit = 50) {
    try {
      let query = this.supabase.admin
        .from('email_logs')
        .select(
          'id, template_key, recipient, subject, event, entity_type, entity_id, status, provider_message_id, error, retry_attempts, sent_at, created_at',
        )
        .order('created_at', { ascending: false })
        .limit(Math.min(Math.max(limit || 50, 1), 200));

      if (status && status !== 'ALL') {
        query = query.eq('status', status);
      }
      const { data, error } = await query;
      if (error) return [];
      return data || [];
    } catch {
      return [];
    }
  }

  async createMessageTemplate(body: {
    name: string;
    content: string;
    subject?: string;
    slug?: string;
    description?: string;
    type?: string;
    audience?: string;
  }) {
    try {
      const { data } = await this.supabase.admin
        .from('message_templates')
        .insert({
          name: body.name,
          content: body.content,
          subject: body.subject || null,
          slug: body.slug || null,
          description: body.description || null,
          type: body.type || 'email',
          audience: body.audience || 'General',
        })
        .select()
        .maybeSingle();
      this.email.invalidateTemplateCache(body.slug);
      return data;
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async updateMessageTemplate(
    id: string,
    body: {
      name: string;
      content: string;
      subject?: string;
      slug?: string;
      description?: string;
      type?: string;
      audience?: string;
    },
  ) {
    try {
      const patch: Record<string, any> = {
        name: body.name,
        content: body.content,
      };
      if (body.type) patch.type = body.type;
      if (body.audience) patch.audience = body.audience;
      if (body.subject !== undefined) patch.subject = body.subject;
      if (body.slug !== undefined) patch.slug = body.slug;
      if (body.description !== undefined) patch.description = body.description;

      const { data } = await this.supabase.admin
        .from('message_templates')
        .update(patch)
        .eq('id', id)
        .select()
        .maybeSingle();
      this.email.invalidateTemplateCache(body.slug || data?.slug);
      return data;
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async deleteMessageTemplate(id: string) {
    try {
      const { data } = await this.supabase.admin
        .from('message_templates')
        .select('slug')
        .eq('id', id)
        .maybeSingle();
      await this.supabase.admin.from('message_templates').delete().eq('id', id);
      if (data?.slug) this.email.invalidateTemplateCache(data.slug);
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ─── Broadcasts ──────────────────────────────────────────────────
  async getBroadcastHistory() {
    try {
      const { data } = await this.supabase.admin
        .from('broadcast_history')
        .select()
        .order('created_at', { ascending: false });
      return (data || []).map((b) => ({
        ...b,
        date: b.created_at
          ? new Date(b.created_at).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : '',
      }));
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /** Resolves a Communications.jsx audience label into real recipient profile ids. */
  private async resolveAudience(audience: string): Promise<string[]> {
    let query = this.supabase.admin.from('profiles').select('id');
    switch (audience) {
      case 'All Patients':
        query = query.eq('role', ProfileRole.PATIENT);
        break;
      case 'All Doctors':
        query = query.eq('role', ProfileRole.DOCTOR);
        break;
      case 'New Patients': {
        const thirtyDaysAgo = new Date(
          Date.now() - 30 * 24 * 60 * 60 * 1000,
        ).toISOString();
        query = query
          .eq('role', ProfileRole.PATIENT)
          .gte('created_at', thirtyDaysAgo);
        break;
      }
      case 'Unverified Doctors':
        query = query.eq('role', ProfileRole.DOCTOR).eq('kyc_verified', false);
        break;
      case 'All Users':
      default:
        break;
    }
    const { data } = await query;
    return (data || []).map((p) => p.id);
  }

  /** Only "Push" is a channel we can actually deliver ourselves (no email/SMS
   * provider is wired up) — resolves the audience to real recipients and fans
   * out a real in-app + web-push notification to each of them, same pattern
   * as CommunicationsService (doctor-side broadcasts). */
  async sendBroadcast(
    admin: AuthUser,
    body: {
      subject: string;
      audience: string;
      body: string;
      scheduleAt?: string;
      channels?: string[];
      userIds?: string[];
    },
  ) {
    try {
      const displayId = `BC-${Math.floor(Math.random() * 9000) + 100}`;
      const scheduled = !!body.scheduleAt;
      const channels = body.channels || [];
      let recipientIds: string[] = [];

      if (!scheduled) {
        // A specific selection (Users.jsx / DoctorManager.jsx "message these
        // N selected rows") always wins over the audience label — resolving
        // by label here would silently widen delivery to everyone matching
        // that label instead of just the rows the admin picked.
        recipientIds = body.userIds?.length
          ? body.userIds
          : await this.resolveAudience(body.audience);
        if (channels.includes('Push') && recipientIds.length) {
          await Promise.all(
            recipientIds.map((userId) =>
              this.notifications.create(userId, {
                type: 'broadcast',
                title: body.subject,
                message: body.body,
              }),
            ),
          );
        }

        if (channels.includes('Email') && recipientIds.length) {
          const { data: recipientProfiles } = await this.supabase.admin
            .from('profiles')
            .select('id, email, full_name')
            .in('id', recipientIds);

          const validRecipients = (recipientProfiles || []).filter(
            (p) => p.email && p.email.includes('@'),
          );

          if (validRecipients.length > 0) {
            this.logger.log(
              `Dispatching broadcast email "${body.subject}" to ${validRecipients.length} recipients...`,
            );
            const batchSize = 5;
            for (let i = 0; i < validRecipients.length; i += batchSize) {
              const batch = validRecipients.slice(i, i + batchSize);
              await Promise.all(
                batch.map((p) =>
                  this.email.sendMail({
                    to: p.email,
                    subject: body.subject,
                    html: `
                      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #334155; max-width: 600px; margin: 0 auto;">
                        <h2 style="color: #6B46C1; margin-bottom: 16px; font-size: 20px;">${body.subject}</h2>
                        <p style="font-size: 15px; color: #1e293b; margin-bottom: 16px;">
                          Hello <strong>${p.full_name || 'there'}</strong>,
                        </p>
                        <div style="font-size: 14px; color: #334155; margin-bottom: 24px; white-space: pre-line; background-color: #f8fafc; padding: 16px; border-radius: 8px; border: 1px solid #e2e8f0;">
                          ${body.body}
                        </div>
                        <div style="text-align: center; margin: 28px 0;">
                          <a href="${this.email.getUrl('/')}" style="background-color: #6B46C1; color: #ffffff; padding: 12px 28px; border-radius: 8px; font-weight: 700; text-decoration: none; display: inline-block;">Open HealNari</a>
                        </div>
                      </div>
                    `,
                    event: 'admin_broadcast',
                  }),
                ),
              );
            }
          }
        }
      }

      const { data } = await this.supabase.admin
        .from('broadcast_history')
        .insert({
          display_id: displayId,
          subject: body.subject,
          audience: body.audience,
          status: scheduled ? 'Scheduled' : 'Sent',
          channels,
          recipient_count: recipientIds.length,
          opens: '-',
          clicks: '-',
        })
        .select()
        .maybeSingle();
      this.writeAudit(
        admin,
        'broadcast.send',
        'broadcast_history',
        data.id,
        null,
        {
          subject: body.subject,
          audience: body.audience,
          recipientCount: recipientIds.length,
          channels,
        },
      );
      return data;
    } catch (error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /** Direct message to a single user via Push, Email, or both. */
  async notifyUser(
    userId: string,
    title: string,
    message: string,
    channel: 'push' | 'email' | 'both' = 'push',
  ) {
    try {
      const { data: profile } = await this.supabase.admin
        .from('profiles')
        .select('id, email, full_name')
        .eq('id', userId)
        .maybeSingle();
      if (!profile) throw new NotFoundException('User not found');

      let pushResult = null;
      if (channel === 'push' || channel === 'both') {
        pushResult = await this.notifications.create(userId, {
          type: 'admin_message',
          title,
          message,
        });
      }

      let emailSent = false;
      if ((channel === 'email' || channel === 'both') && profile.email) {
        emailSent = await this.email.sendMail({
          to: profile.email,
          subject: title,
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #334155; max-width: 600px; margin: 0 auto;">
              <h2 style="color: #6B46C1; margin-bottom: 16px; font-size: 20px;">${title}</h2>
              <p style="font-size: 15px; color: #1e293b; margin-bottom: 16px;">
                Hello <strong>${profile.full_name || 'there'}</strong>,
              </p>
              <div style="font-size: 14px; color: #334155; margin-bottom: 24px; white-space: pre-line; background-color: #f8fafc; padding: 16px; border-radius: 8px; border: 1px solid #e2e8f0;">
                ${message}
              </div>
              <div style="text-align: center; margin: 28px 0;">
                <a href="${this.email.getUrl('/')}" style="background-color: #6B46C1; color: #ffffff; padding: 12px 28px; border-radius: 8px; font-weight: 700; text-decoration: none; display: inline-block;">Open HealNari</a>
              </div>
            </div>
          `,
          event: 'admin_direct_message',
        });
      }

      return { pushResult, emailSent };
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ─── Public Leads & CRM Pipeline ─────────────────────────────────
  async getLeadsOverview() {
    try {
      const [{ data: reqs }, { data: subs }, { data: providers }] =
        await Promise.all([
          this.supabase.admin
            .from('consultation_requests')
            .select(
              'id, status, source, priority, specialty_recommendation, created_at, follow_up_at, last_contacted_at',
            ),
          this.supabase.admin
            .from('newsletter_subscribers')
            .select('id, status, source, lead_magnet, created_at'),
          this.supabase.admin
            .from('provider_applications')
            .select('id, status, submitted_at'),
        ]);

      let requestRows: any[] = reqs || [];
      // Graceful fallback if extended CRM columns don't exist before 0106 runs
      if (reqs === null) {
        const { data: fallbackReqs } = await this.supabase.admin
          .from('consultation_requests')
          .select('id, status, specialty_recommendation, created_at');
        requestRows = fallbackReqs || [];
      }

      const now = Date.now();
      const slaCutoff = now - 24 * 60 * 60 * 1000;
      const statusCounts: Record<string, number> = {
        New: 0,
        Contacted: 0,
        Qualified: 0,
        'Follow Up': 0,
        Converted: 0,
        Closed: 0,
      };
      const sourceBreakdown: Record<string, number> = {};
      const specialtyBreakdown: Record<string, number> = {};
      let overdueSlaCount = 0;
      let dueFollowUpCount = 0;

      for (const r of requestRows) {
        const st = r.status || 'New';
        statusCounts[st] = (statusCounts[st] || 0) + 1;
        const src = r.source || 'website';
        sourceBreakdown[src] = (sourceBreakdown[src] || 0) + 1;
        const spec = r.specialty_recommendation || 'General / Other';
        specialtyBreakdown[spec] = (specialtyBreakdown[spec] || 0) + 1;

        if (st === 'New' && r.created_at) {
          if (new Date(r.created_at).getTime() < slaCutoff) overdueSlaCount++;
        }
        if (
          OPEN_LEAD_STATUSES.includes(st) &&
          r.follow_up_at &&
          new Date(r.follow_up_at).getTime() <= now
        ) {
          dueFollowUpCount++;
        }
      }

      const totalLeads = requestRows.length;
      const openLeads = requestRows.filter((r) =>
        OPEN_LEAD_STATUSES.includes(r.status || 'New'),
      ).length;
      const convertedCount = statusCounts.Converted || 0;
      const conversionRate =
        totalLeads > 0
          ? Number(((convertedCount / totalLeads) * 100).toFixed(1))
          : 0;

      const subRows = subs || [];
      const activeSubscribers = subRows.filter(
        (s) => (s.status || 'Subscribed') !== 'Unsubscribed',
      ).length;

      const provRows = providers || [];
      const pendingProviders = provRows.filter(
        (p) => p.status === 'pending' || p.status === 'reviewing',
      ).length;

      return {
        totalLeads,
        openLeads,
        newCount: statusCounts.New || 0,
        inFollowUpCount:
          (statusCounts.Contacted || 0) +
          (statusCounts.Qualified || 0) +
          (statusCounts['Follow Up'] || 0),
        convertedCount,
        closedCount: statusCounts.Closed || 0,
        conversionRate,
        overdueSlaCount,
        dueFollowUpCount,
        statusCounts,
        sourceBreakdown,
        specialtyBreakdown,
        totalSubscribers: subRows.length,
        activeSubscribers,
        providerApplicationsTotal: provRows.length,
        providerApplicationsPending: pendingProviders,
      };
    } catch {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getNewsletterSubscribers() {
    try {
      const { data } = await this.supabase.admin
        .from('newsletter_subscribers')
        .select()
        .order('created_at', { ascending: false });
      return (data || []).map((s: any) => ({
        ...s,
        status: s.status || 'Subscribed',
        source: s.source || 'footer_newsletter',
      }));
    } catch {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async updateSubscriberStatus(
    admin: AuthUser,
    id: string,
    status: 'Subscribed' | 'Unsubscribed',
  ) {
    try {
      const { data, error } = await this.supabase.admin
        .from('newsletter_subscribers')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .maybeSingle();
      if (error && isLeadMissingSchemaError(error)) {
        throw new BadRequestException(
          'Subscriber status column requires database migration 0106.',
        );
      }
      if (error || !data) {
        throw new NotFoundException('Subscriber not found');
      }
      this.writeAudit(
        admin,
        'lead_subscriber.status',
        'newsletter_subscribers',
        id,
        null,
        { status },
      );
      return data;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getConsultationRequests(filters?: {
    status?: string;
    source?: string;
    priority?: string;
    search?: string;
    overdueOnly?: boolean;
  }) {
    try {
      let query = this.supabase.admin
        .from('consultation_requests')
        .select()
        .order('created_at', { ascending: false });

      if (filters?.status && filters.status !== 'All') {
        query = query.eq('status', filters.status);
      }
      if (filters?.source && filters.source !== 'All') {
        query = query.eq('source', filters.source);
      }
      if (filters?.priority && filters.priority !== 'All') {
        query = query.eq('priority', filters.priority);
      }

      let { data, error } = await query;
      if (error && isLeadMissingSchemaError(error)) {
        const fallback = await this.supabase.admin
          .from('consultation_requests')
          .select()
          .order('created_at', { ascending: false });
        data = fallback.data;
        error = fallback.error;
      }
      if (error) throw error;

      const requests = data || [];
      const doctorIds = [
        ...new Set(requests.map((r) => r.doctor_id).filter(Boolean)),
      ];
      const { data: doctors } = doctorIds.length
        ? await this.supabase.admin
            .from('profiles')
            .select('id, full_name, specialty')
            .in('id', doctorIds)
        : {
            data: [] as {
              id: string;
              full_name: string;
              specialty?: string;
            }[],
          };
      const doctorById = new Map<
        string,
        { id: string; full_name: string; specialty?: string }
      >();
      (doctors || []).forEach((d: any) => doctorById.set(d.id, d));

      const now = Date.now();
      const q = (filters?.search || '').trim().toLowerCase();

      return requests
        .map((r: any) => {
          const doc = r.doctor_id ? doctorById.get(r.doctor_id) : null;
          const ageHours = r.created_at
            ? Math.max(
                0,
                Math.round(
                  (now - new Date(r.created_at).getTime()) / (60 * 60 * 1000),
                ),
              )
            : 0;
          const isOverdueSla = r.status === 'New' && ageHours >= 24;
          const isFollowUpDue =
            OPEN_LEAD_STATUSES.includes(r.status || 'New') &&
            Boolean(r.follow_up_at) &&
            new Date(r.follow_up_at).getTime() <= now;

          return {
            ...r,
            source: r.source || 'website',
            priority: r.priority || detectLeadPriority(r.concern, r.notes),
            doctor_name: doc?.full_name || null,
            doctor_specialty: doc?.specialty || null,
            age_hours: ageHours,
            is_overdue_sla: isOverdueSla,
            is_follow_up_due: isFollowUpDue,
          };
        })
        .filter((r) => {
          if (
            filters?.overdueOnly &&
            !r.is_overdue_sla &&
            !r.is_follow_up_due
          ) {
            return false;
          }
          if (!q) return true;
          return [
            r.name,
            r.email,
            r.mobile,
            r.concern,
            r.doctor_name,
            r.specialty_recommendation,
            r.source,
          ].some((v) =>
            String(v || '')
              .toLowerCase()
              .includes(q),
          );
        });
    } catch {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async createManualConsultationLead(admin: AuthUser, body: any) {
    try {
      let doctor: any = null;
      if (body.doctorId) {
        const { data } = await this.supabase.admin
          .from('profiles')
          .select(
            'id, full_name, specialty, currency, country, consultation_fee, kyc_verified, status',
          )
          .eq('id', body.doctorId)
          .eq('role', ProfileRole.DOCTOR)
          .maybeSingle();
        if (!data || !data.kyc_verified || data.status !== 'Active') {
          throw new BadRequestException(
            'Selected doctor must be verified and active.',
          );
        }
        doctor = data;
      }

      const patientResolved = resolveCountryCurrency(body.country || 'IN');
      const doctorFee = Number(doctor?.consultation_fee || 0);
      const fee =
        doctorFee > 0
          ? doctorFee
          : patientResolved.currency === 'INR'
            ? 799
            : 29;
      const priority = detectLeadPriority(
        body.concern,
        body.notes,
        body.priority,
      );
      const source = body.source || 'admin_manual';

      const baseInsert = {
        name: body.name,
        email: body.email || null,
        age: body.age || null,
        mobile: body.mobile,
        concern: body.concern,
        specialty_recommendation:
          body.specialtyRecommendation || doctor?.specialty || null,
        doctor_id: body.doctorId || null,
        patient_id: null,
        preferred_date:
          body.preferredDate ||
          new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        preferred_time: body.preferredTime || '10:00 AM',
        notes: body.notes || null,
        country: patientResolved.country,
        currency: patientResolved.currency,
        fee,
        status: 'New',
      };

      let { data: created, error } = await this.supabase.admin
        .from('consultation_requests')
        .insert({
          ...baseInsert,
          source,
          priority,
          assigned_admin_id: admin.id,
        })
        .select()
        .maybeSingle();

      if (error && isLeadMissingSchemaError(error)) {
        const fallback = await this.supabase.admin
          .from('consultation_requests')
          .insert(baseInsert)
          .select()
          .maybeSingle();
        created = fallback.data;
        error = fallback.error;
      }

      if (error || !created) {
        throw error || new Error('Failed to create manual lead');
      }

      await recordLeadActivity(this.supabase, {
        leadId: created.id,
        actorId: admin.id,
        actorName: admin.profile?.full_name || null,
        actorRole: 'admin',
        activityType: 'created',
        note: `Manual lead logged via ${source}`,
      });
      this.writeAudit(
        admin,
        'lead.create_manual',
        'consultation_requests',
        created.id,
        null,
        { name: body.name, source, doctorId: body.doctorId || null },
      );

      return created;
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getLeadActivities(leadId: string) {
    try {
      const { data, error } = await this.supabase.admin
        .from('lead_activities')
        .select()
        .eq('lead_id', leadId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error && isLeadMissingSchemaError(error)) return [];
      if (error) throw error;
      return data || [];
    } catch {
      return [];
    }
  }

  async updateConsultationRequestStatus(
    id: string,
    status: string,
    admin?: AuthUser,
    note?: string,
    closedReason?: string,
  ) {
    try {
      const { data: existing } = await this.supabase.admin
        .from('consultation_requests')
        .select()
        .eq('id', id)
        .maybeSingle();
      if (!existing)
        throw new NotFoundException('Consultation request not found');

      const nowIso = new Date().toISOString();
      const extendedPatch: Record<string, unknown> = {
        status,
        updated_at: nowIso,
      };
      if (status === 'Contacted' || status === 'Qualified') {
        extendedPatch.last_contacted_at = nowIso;
      }
      if (closedReason !== undefined) {
        extendedPatch.closed_reason = closedReason;
      }

      let { data, error } = await this.supabase.admin
        .from('consultation_requests')
        .update(extendedPatch)
        .eq('id', id)
        .select()
        .maybeSingle();

      if (error && isLeadMissingSchemaError(error)) {
        const legacyStatus =
          status === 'Qualified' || status === 'Follow Up' ? 'New' : status;
        const fallback = await this.supabase.admin
          .from('consultation_requests')
          .update({ status: legacyStatus })
          .eq('id', id)
          .select()
          .maybeSingle();
        data = fallback.data;
        error = fallback.error;
      }

      if (error || !data) {
        throw new NotFoundException('Consultation request not found');
      }

      await recordLeadActivity(this.supabase, {
        leadId: id,
        actorId: admin?.id || null,
        actorName: admin?.profile?.full_name || null,
        actorRole: 'admin',
        activityType: 'status_change',
        note:
          note ||
          `Pipeline stage updated from ${existing.status} to ${status}${closedReason ? ` (${closedReason})` : ''}`,
        metadata: { from: existing.status, to: status },
      });

      if (admin) {
        this.writeAudit(
          admin,
          'lead.status_update',
          'consultation_requests',
          id,
          { status: existing.status },
          { status, closedReason: closedReason || null },
        );
      }
      return data;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async updateConsultationRequestCrm(
    admin: AuthUser,
    id: string,
    body: {
      status?: string;
      priority?: 'High' | 'Normal' | 'Low';
      doctorId?: string;
      internalNotes?: string;
      followUpAt?: string;
      closedReason?: string;
      preferredDate?: string;
      preferredTime?: string;
    },
  ) {
    try {
      const { data: existing } = await this.supabase.admin
        .from('consultation_requests')
        .select()
        .eq('id', id)
        .maybeSingle();
      if (!existing)
        throw new NotFoundException('Consultation request not found');

      let reassignedDoctor: any = null;
      if (body.doctorId && body.doctorId !== existing.doctor_id) {
        const { data: doc } = await this.supabase.admin
          .from('profiles')
          .select('id, full_name, specialty, kyc_verified, status')
          .eq('id', body.doctorId)
          .eq('role', ProfileRole.DOCTOR)
          .maybeSingle();
        if (!doc || !doc.kyc_verified || doc.status !== 'Active') {
          throw new BadRequestException(
            'Reassigned doctor must be verified and active.',
          );
        }
        reassignedDoctor = doc;
      }

      const nowIso = new Date().toISOString();
      const extendedPatch: Record<string, unknown> = { updated_at: nowIso };
      const corePatch: Record<string, unknown> = {};

      if (body.status) {
        extendedPatch.status = body.status;
        corePatch.status = body.status;
        if (body.status === 'Contacted' || body.status === 'Qualified') {
          extendedPatch.last_contacted_at = nowIso;
        }
      }
      if (body.priority) extendedPatch.priority = body.priority;
      if (body.doctorId) {
        extendedPatch.doctor_id = body.doctorId;
        corePatch.doctor_id = body.doctorId;
      }
      if (body.internalNotes !== undefined) {
        extendedPatch.internal_notes = body.internalNotes;
      }
      if (body.followUpAt !== undefined) {
        extendedPatch.follow_up_at = body.followUpAt || null;
      }
      if (body.closedReason !== undefined) {
        extendedPatch.closed_reason = body.closedReason || null;
      }
      if (body.preferredDate) {
        extendedPatch.preferred_date = body.preferredDate;
        corePatch.preferred_date = body.preferredDate;
      }
      if (body.preferredTime) {
        extendedPatch.preferred_time = body.preferredTime;
        corePatch.preferred_time = body.preferredTime;
      }

      let { data, error } = await this.supabase.admin
        .from('consultation_requests')
        .update(extendedPatch)
        .eq('id', id)
        .select()
        .maybeSingle();

      if (
        error &&
        isLeadMissingSchemaError(error) &&
        Object.keys(corePatch).length > 0
      ) {
        const fallback = await this.supabase.admin
          .from('consultation_requests')
          .update(corePatch)
          .eq('id', id)
          .select()
          .maybeSingle();
        data = fallback.data;
        error = fallback.error;
      }
      if (error || !data) {
        throw new NotFoundException('Consultation request not found');
      }

      if (reassignedDoctor) {
        await recordLeadActivity(this.supabase, {
          leadId: id,
          actorId: admin.id,
          actorName: admin.profile?.full_name || null,
          actorRole: 'admin',
          activityType: 'doctor_reassigned',
          note: `Reassigned specialist to ${reassignedDoctor.full_name}`,
          metadata: {
            previousDoctorId: existing.doctor_id,
            newDoctorId: reassignedDoctor.id,
          },
        });
      }
      if (body.followUpAt) {
        await recordLeadActivity(this.supabase, {
          leadId: id,
          actorId: admin.id,
          actorName: admin.profile?.full_name || null,
          actorRole: 'admin',
          activityType: 'follow_up_scheduled',
          note: `Next follow-up scheduled for ${new Date(body.followUpAt).toLocaleString()}`,
        });
      }
      if (body.status && body.status !== existing.status) {
        await recordLeadActivity(this.supabase, {
          leadId: id,
          actorId: admin.id,
          actorName: admin.profile?.full_name || null,
          actorRole: 'admin',
          activityType: 'status_change',
          note: `Pipeline stage updated from ${existing.status} to ${body.status}`,
        });
      }

      this.writeAudit(
        admin,
        'lead.crm_update',
        'consultation_requests',
        id,
        { status: existing.status, doctor_id: existing.doctor_id },
        body,
      );
      return data;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async addLeadNote(
    admin: AuthUser,
    id: string,
    body: {
      note: string;
      activityType?: 'note' | 'call' | 'email' | 'follow_up_scheduled';
      followUpAt?: string;
    },
  ) {
    try {
      const { data: existing } = await this.supabase.admin
        .from('consultation_requests')
        .select('id, status')
        .eq('id', id)
        .maybeSingle();
      if (!existing)
        throw new NotFoundException('Consultation request not found');

      const activityType = body.activityType || 'note';
      const nowIso = new Date().toISOString();
      const patch: Record<string, unknown> = { updated_at: nowIso };
      if (activityType === 'call' || activityType === 'email') {
        patch.last_contacted_at = nowIso;
        if (existing.status === 'New') {
          patch.status = 'Contacted';
        }
      }
      if (body.followUpAt) {
        patch.follow_up_at = body.followUpAt;
      }

      await this.supabase.admin
        .from('consultation_requests')
        .update(patch)
        .eq('id', id);

      await recordLeadActivity(this.supabase, {
        leadId: id,
        actorId: admin.id,
        actorName: admin.profile?.full_name || null,
        actorRole: 'admin',
        activityType,
        note: body.note,
        metadata: body.followUpAt ? { followUpAt: body.followUpAt } : {},
      });

      return this.getLeadActivities(id);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async convertConsultationRequestByAdmin(
    admin: AuthUser,
    id: string,
    body?: {
      doctorId?: string;
      scheduledDate?: string;
      scheduledTime?: string;
    },
  ) {
    try {
      const { data: request } = await this.supabase.admin
        .from('consultation_requests')
        .select()
        .eq('id', id)
        .maybeSingle();
      if (!request)
        throw new NotFoundException('Consultation request not found');

      const targetDoctorId = body?.doctorId || request.doctor_id;
      const converted = await convertConsultationRequestRecord(
        {
          supabase: this.supabase,
          email: this.email,
          fxRateService: this.fxRateService,
          notifications: this.notifications,
        },
        {
          actorUser: admin,
          actorKind: 'admin',
          request,
          targetDoctorId,
          overrideDate: body?.scheduledDate,
          overrideTime: body?.scheduledTime,
        },
      );

      this.writeAudit(
        admin,
        'lead.convert',
        'consultation_requests',
        id,
        { status: request.status },
        {
          status: 'Converted',
          doctor_id: targetDoctorId,
          appointment_id: converted?.appointment?.id || null,
        },
      );
      return converted;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException ||
        error instanceof ForbiddenException ||
        error instanceof ConflictException
      ) {
        throw error;
      }
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getLeadProviderApplications() {
    try {
      const { data } = await this.supabase.admin
        .from('provider_applications')
        .select(
          'id, full_name, email, phone, country_code, specialty, experience_years, clinic_name, registration_no, status, submitted_at, reviewed_at',
        )
        .order('submitted_at', { ascending: false })
        .limit(100);
      return data || [];
    } catch {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ─── Specialties Management ─────────────────────────────────────────
  async getSpecialties() {
    let { data, error } = await this.supabase.admin
      .from('specialties')
      .select(
        'id, name, slug, description, category, icon, is_active, seo_title, seo_description, created_at',
      )
      .order('name', { ascending: true });

    if (error && this.isMissingSchemaError(error)) {
      const fallback = await this.supabase.admin
        .from('specialties')
        .select('id, name, created_at')
        .order('name', { ascending: true });
      data = fallback.data as any;
      error = fallback.error;
    }

    if (error) {
      this.logger.error(`Failed to fetch specialties: ${error.message}`, error);
      throw new InternalServerErrorException({
        message: 'Failed to retrieve specialties.',
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
      });
    }

    const { data: doctors } = await this.supabase.admin
      .from('profiles')
      .select('specialty')
      .eq('role', ProfileRole.DOCTOR)
      .eq('kyc_verified', true);

    const docCounts = new Map<string, number>();
    for (const d of doctors || []) {
      const key = String(d.specialty || '')
        .trim()
        .toLowerCase();
      if (key) docCounts.set(key, (docCounts.get(key) || 0) + 1);
    }

    return (data || []).map((s: any) => ({
      ...s,
      is_active: s.is_active !== false,
      category: s.category || "Women's Healthcare",
      doctorCount:
        docCounts.get(
          String(s.name || '')
            .trim()
            .toLowerCase(),
        ) || 0,
    }));
  }

  async createSpecialty(
    nameOrDto:
      | string
      | {
          name: string;
          description?: string;
          category?: string;
          icon?: string;
          isActive?: boolean;
          seoTitle?: string;
          seoDescription?: string;
        },
  ) {
    const dto = typeof nameOrDto === 'string' ? { name: nameOrDto } : nameOrDto;
    const cleanName = (dto.name || '').trim();
    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');

    let res = await this.supabase.admin
      .from('specialties')
      .insert({
        name: cleanName,
        slug,
        description: dto.description || '',
        category: dto.category || "Women's Healthcare",
        icon: dto.icon || 'Stethoscope',
        is_active: dto.isActive !== undefined ? Boolean(dto.isActive) : true,
        seo_title: dto.seoTitle || null,
        seo_description: dto.seoDescription || null,
      })
      .select()
      .maybeSingle();

    if (res.error && this.isMissingSchemaError(res.error)) {
      res = await this.supabase.admin
        .from('specialties')
        .insert({ name: cleanName })
        .select()
        .maybeSingle();
    }

    if (res.error) {
      if (res.error.code === '23505') {
        throw new ConflictException({
          message: ERROR_MESSAGES.SPECIALTY_ALREADY_EXISTS,
          errorCode: ERROR_CODES.SPECIALTY_ALREADY_EXISTS,
        });
      }
      this.logger.error(
        `Failed to create specialty "${cleanName}": ${res.error.message}`,
        res.error,
      );
      throw new InternalServerErrorException({
        message: 'Unable to create specialty. Please try again.',
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
      });
    }
    return res.data;
  }

  async updateSpecialty(
    id: string,
    nameOrDto:
      | string
      | {
          name?: string;
          description?: string;
          category?: string;
          icon?: string;
          isActive?: boolean;
          seoTitle?: string;
          seoDescription?: string;
        },
  ) {
    const dto = typeof nameOrDto === 'string' ? { name: nameOrDto } : nameOrDto;
    const patch: Record<string, any> = {};
    if (dto.name !== undefined) {
      patch.name = dto.name.trim();
      patch.slug = patch.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
    }
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.category !== undefined) patch.category = dto.category;
    if (dto.icon !== undefined) patch.icon = dto.icon;
    if (dto.isActive !== undefined) patch.is_active = Boolean(dto.isActive);
    if (dto.seoTitle !== undefined) patch.seo_title = dto.seoTitle;
    if (dto.seoDescription !== undefined)
      patch.seo_description = dto.seoDescription;

    let res = await this.supabase.admin
      .from('specialties')
      .update(patch)
      .eq('id', id)
      .select()
      .maybeSingle();

    if (res.error && this.isMissingSchemaError(res.error) && patch.name) {
      res = await this.supabase.admin
        .from('specialties')
        .update({ name: patch.name })
        .eq('id', id)
        .select()
        .maybeSingle();
    }

    if (res.error) {
      if (res.error.code === '23505') {
        throw new ConflictException({
          message: ERROR_MESSAGES.SPECIALTY_ALREADY_EXISTS,
          errorCode: ERROR_CODES.SPECIALTY_ALREADY_EXISTS,
        });
      }
      this.logger.error(
        `Failed to update specialty ${id}: ${res.error.message}`,
        res.error,
      );
      throw new InternalServerErrorException({
        message: 'Unable to update specialty. Please try again.',
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
      });
    }

    if (!res.data) {
      throw new NotFoundException({
        message: ERROR_MESSAGES.SPECIALTY_NOT_FOUND,
        errorCode: ERROR_CODES.SPECIALTY_NOT_FOUND,
      });
    }
    return res.data;
  }

  // ─── Centralized Non-Secret Platform Policies ────────────────────────
  async getPlatformPolicies() {
    const [{ data: landing, error }, commission] = await Promise.all([
      this.supabase.admin
        .from('landing_settings')
        .select('platform_policies, platform_commission_rate, toggles')
        .eq('id', 1)
        .maybeSingle(),
      this.getGlobalCommission().catch(() => ({ currentRate: 10 })),
    ]);

    if (error && !this.isMissingSchemaError(error)) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }

    const stored =
      landing?.platform_policies || landing?.toggles?._platformPolicies || {};
    return {
      ...DEFAULT_PLATFORM_POLICIES,
      ...stored,
      featureFlags: {
        ...DEFAULT_PLATFORM_POLICIES.featureFlags,
        ...(stored?.featureFlags || {}),
      },
      platformCommissionRate:
        landing?.platform_commission_rate !== undefined &&
        landing?.platform_commission_rate !== null
          ? Number(landing.platform_commission_rate)
          : Number((commission as any)?.currentRate ?? 10),
    };
  }

  async updatePlatformPolicies(admin: AuthUser, body: Record<string, any>) {
    // Reject accidental secret keys in policy payload
    const forbiddenKeyPattern = /key|secret|token|password|dsn|webhook/i;
    for (const k of Object.keys(body || {})) {
      if (forbiddenKeyPattern.test(k)) {
        throw new BadRequestException(
          `Policy key "${k}" is not permitted in non-secret platform settings.`,
        );
      }
    }

    const before = await this.getPlatformPolicies();
    const merged = {
      ...before,
      supportEmail:
        body.supportEmail !== undefined
          ? String(body.supportEmail).trim()
          : before.supportEmail,
      supportPhone:
        body.supportPhone !== undefined
          ? String(body.supportPhone).trim()
          : before.supportPhone,
      defaultCurrency:
        body.defaultCurrency !== undefined
          ? String(body.defaultCurrency).toUpperCase()
          : before.defaultCurrency,
      defaultTimezone:
        body.defaultTimezone !== undefined
          ? String(body.defaultTimezone).trim()
          : before.defaultTimezone,
      rescheduleCutoffHours:
        body.rescheduleCutoffHours !== undefined
          ? Math.max(0, Math.min(72, Number(body.rescheduleCutoffHours)))
          : before.rescheduleCutoffHours,
      refundWindowHours:
        body.refundWindowHours !== undefined
          ? Math.max(0, Math.min(720, Number(body.refundWindowHours)))
          : before.refundWindowHours,
      allowWalkInQueue:
        body.allowWalkInQueue !== undefined
          ? Boolean(body.allowWalkInQueue)
          : before.allowWalkInQueue,
      maintenanceMode:
        body.maintenanceMode !== undefined
          ? Boolean(body.maintenanceMode)
          : before.maintenanceMode,
      featureFlags: {
        ...before.featureFlags,
        ...(body.featureFlags || {}),
      },
    };

    const policyOnly = { ...merged };
    delete policyOnly.platformCommissionRate;

    let res = await this.supabase.admin
      .from('landing_settings')
      .upsert({ id: 1, platform_policies: policyOnly })
      .select()
      .maybeSingle();

    if (res.error && this.isMissingSchemaError(res.error)) {
      const { data: existingRow } = await this.supabase.admin
        .from('landing_settings')
        .select('toggles')
        .eq('id', 1)
        .maybeSingle();
      res = await this.supabase.admin
        .from('landing_settings')
        .upsert({
          id: 1,
          toggles: {
            ...(existingRow?.toggles || {}),
            _platformPolicies: policyOnly,
          },
        })
        .select()
        .maybeSingle();
    }

    if (res.error) {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }

    if (
      body.platformCommissionRate !== undefined &&
      Number(body.platformCommissionRate) !==
        Number(before.platformCommissionRate)
    ) {
      await this.updateGlobalCommission(
        admin,
        Number(body.platformCommissionRate),
      );
    }

    this.writeAudit(
      admin,
      'platform.policies.update',
      'landing_settings',
      '1',
      before,
      merged,
    );

    return this.getPlatformPolicies();
  }

  async deleteSpecialty(id: string) {
    const { error } = await this.supabase.admin
      .from('specialties')
      .delete()
      .eq('id', id);

    if (error) {
      this.logger.error(
        `Failed to delete specialty ${id}: ${error.message}`,
        error,
      );
      throw new InternalServerErrorException({
        message: 'Unable to delete specialty. Please try again.',
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
      });
    }
    return { success: true, id };
  }

  /** Public landing page — returns ONLY KYC-verified active doctors with display-safe fields */
  async getPublicDoctors() {
    try {
      const [{ data, error }, { data: reviews }] = await Promise.all([
        this.supabase.admin
          .from('profiles')
          .select(
            'id, full_name, avatar_url, specialty, registration_no, bio, consultation_fee, currency, clinic_name, clinic_address, medical_council, languages, location, ethos, availability, timezone, country, kyc_verified, created_at',
          )
          .eq('role', 'doctor')
          .eq('kyc_verified', true)
          .eq('status', 'Active')
          .order('created_at', { ascending: true }),
        this.supabase.admin.from('doctor_reviews').select('doctor_id, rating'),
      ]);
      if (error) {
        this.logger.error(
          `Failed to fetch public doctors from Supabase: ${error.message}`,
        );
        return [];
      }

      const ratingStats = new Map<string, { sum: number; count: number }>();
      for (const r of reviews || []) {
        const cur = ratingStats.get(r.doctor_id) || { sum: 0, count: 0 };
        cur.sum += Number(r.rating || 0);
        cur.count += 1;
        ratingStats.set(r.doctor_id, cur);
      }

      return (data ?? []).map((d: any) => {
        const stats = ratingStats.get(d.id);
        return {
          id: d.id,
          full_name: d.full_name,
          avatar_url: d.avatar_url,
          specialty: d.specialty,
          registration_no: d.registration_no,
          qualifications: null,
          bio: d.bio,
          experience_years: d.experience_years || 10,
          consultation_fee: d.consultation_fee || 799,
          currency: d.currency || 'INR',
          clinic_name: d.clinic_name || 'HealNari Clinical Care Network',
          clinic_address:
            d.clinic_address || 'Online Telemedicine & Partner Clinic',
          medical_council: d.medical_council || 'State Medical Council',
          rating:
            stats && stats.count > 0
              ? Number((stats.sum / stats.count).toFixed(1))
              : null,
          reviews_count: stats?.count || 0,
          languages: d.languages || 'English, Hindi',
          location: d.location || 'Global Telemedicine',
          ethos: d.ethos || 'Root-Cause Hormonal & Cycle Regulation',
          availability: d.availability || 'online',
          kyc_verified: true,
        };
      });
    } catch (error) {
      this.logger.error('Error fetching public doctors:', error);
      return [];
    }
  }

  /** Test transactional email delivery with diagnostics */
  async testEmail(recipient: string) {
    return this.email.testEmail(recipient);
  }

  /** Verify SMTP connection and handshake health without sending an email */
  async verifySmtp() {
    return this.email.verifyConnection();
  }
}
