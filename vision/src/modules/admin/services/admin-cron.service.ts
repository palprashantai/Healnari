import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { NotificationsService } from '@/modules/notifications/services/notifications.service';
import { EmailService } from '@/core/email/email.service';
import { CronLockService } from '@/core/scheduler/cron-lock.service';

@Injectable()
export class AdminCronService {
  private readonly logger = new Logger(AdminCronService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly notifications: NotificationsService,
    private readonly email: EmailService,
    @Optional() private readonly cronLock?: CronLockService,
  ) {}

  private async executeLocked(name: string, fn: () => Promise<any>) {
    if (this.cronLock?.runWithLock) {
      return this.cronLock.runWithLock(name, fn);
    }
    return fn();
  }

  /**
   * Runs daily at Midnight (00:00 IST).
   * Aggregates completed payments from the past 24 hours using STORED
   * per-transaction commission snapshots (platform_fee_amount /
   * provider_payout_amount).
   */
  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT, {
    name: 'admin_daily_revenue_reconciliation',
    timeZone: 'Asia/Kolkata',
  })
  async reconcileDailyPlatformRevenue() {
    await this.executeLocked('admin_daily_revenue_reconciliation', async () => {
      this.logger.log(
        'Starting daily platform revenue reconciliation sweep (IST)...',
      );

      const now = new Date();
      const todayIst = new Date(now.getTime() + 330 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
      const endExclusive = new Date(`${todayIst}T00:00:00+05:30`).toISOString();
      const startInclusive = new Date(
        new Date(endExclusive).getTime() - 24 * 60 * 60 * 1000,
      ).toISOString();
      const reportDate = new Date(
        new Date(endExclusive).getTime() - 1,
      ).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

      const { data: payments, error } = await this.supabase.admin
        .from('payments')
        .select(
          'id, amount, currency, paid_currency, platform_fee_amount, provider_payout_amount, status, created_at, doctor_id',
        )
        .eq('status', 'Paid')
        .gte('created_at', startInclusive)
        .lte(
          'created_at',
          new Date(new Date(endExclusive).getTime() - 1).toISOString(),
        );

      if (error) {
        this.logger.error(
          `Daily revenue reconciliation failed: ${error.message}`,
        );
        throw new Error('Daily revenue reconciliation query failed.');
      }

      // Group totals per currency so INR and USD are never summed together.
      const totalsByCurrency = new Map<
        string,
        { gross: number; commission: number; net: number; count: number }
      >();
      for (const p of payments || []) {
        const curr = String(
          p.paid_currency || p.currency || 'INR',
        ).toUpperCase();
        const bucket = totalsByCurrency.get(curr) || {
          gross: 0,
          commission: 0,
          net: 0,
          count: 0,
        };
        bucket.gross += Number(p.amount) || 0;
        bucket.commission += Number(p.platform_fee_amount) || 0;
        bucket.net += Number(p.provider_payout_amount) || Number(p.amount) || 0;
        bucket.count += 1;
        totalsByCurrency.set(curr, bucket);
      }

      const formatMoney = (amount: number, curr: string) =>
        curr === 'INR'
          ? `₹${amount.toLocaleString('en-IN')}`
          : `${curr} ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

      const summaryParts = [...totalsByCurrency.entries()].map(
        ([curr, b]) =>
          `Gross = ${formatMoney(b.gross, curr)}, Commission = ${formatMoney(b.commission, curr)}, Net Doctor Payouts = ${formatMoney(b.net, curr)} (${b.count} tx)`,
      );

      this.logger.log(
        `Daily Financial Settlement Reconciled: ${summaryParts.length ? summaryParts.join(' | ') : 'No transactions'} across ${payments?.length || 0} transaction(s).`,
      );

      // Notify Admins of daily settlement summary
      const { data: admins } = await this.supabase.admin
        .from('profiles')
        .select('id, email, full_name')
        .eq('role', 'admin');

      const grossSummary = [...totalsByCurrency.entries()]
        .map(([curr, b]) => formatMoney(b.gross, curr))
        .join(' + ');
      const commissionSummary = [...totalsByCurrency.entries()]
        .map(([curr, b]) => formatMoney(b.commission, curr))
        .join(' + ');
      const netPayoutSummary = [...totalsByCurrency.entries()]
        .map(([curr, b]) => formatMoney(b.net, curr))
        .join(' + ');
      const inrBucket = totalsByCurrency.get('INR');

      if (admins?.length && (payments?.length || 0) > 0) {
        await Promise.all(
          admins.map(async (admin) => {
            // 1. In-App + Web Push
            await this.notifications
              .create(admin.id, {
                type: 'admin_daily_revenue_summary',
                title: 'Daily Platform Revenue Summary',
                message: `Yesterday's Settlement: ${grossSummary} gross volume across ${payments?.length || 0} consults (Platform Net: ${commissionSummary}).`,
                idempotencyKey: `admin_rev_${reportDate}_${admin.id}`,
                data: {
                  gross: inrBucket?.gross ?? 0,
                  commission: inrBucket?.commission ?? 0,
                  date: reportDate,
                  path: '/admin-dashboard/revenue',
                },
              })
              .catch(() => {});

            // 2. Email Summary via database-managed template
            if (admin.email) {
              await this.email
                .sendTemplateEmail({
                  templateKey: 'admin_daily_revenue_reconciliation',
                  to: admin.email,
                  variables: {
                    adminName: admin.full_name || 'Admin',
                    date: reportDate,
                    totalGross: grossSummary,
                    platformCommission: commissionSummary,
                    doctorNetPayouts: netPayoutSummary,
                    paidCount: payments?.length || 0,
                    analyticsUrl: this.email.getUrl('/admin-dashboard/revenue'),
                  },
                  entityType: 'daily_revenue',
                  entityId: reportDate,
                  event: 'admin_daily_revenue_reconciliation',
                })
                .catch(() => {});
            }
          }),
        );
      }
    });
  }

  /**
   * Runs weekly on Mondays at 12:00 PM IST.
   * Checks for doctors who submitted KYC verification documents >48 hours ago
   * and are still pending admin verification, sending an escalation alert to administrators.
   */
  @Cron('0 0 12 * * 1', {
    name: 'admin_doctor_kyc_escalation',
    timeZone: 'Asia/Kolkata',
  })
  async escalatePendingDoctorKyc() {
    await this.executeLocked('admin_doctor_kyc_escalation', async () => {
      this.logger.log('Starting pending doctor KYC escalation sweep (IST)...');

      const fortyEightHoursAgo = new Date(
        Date.now() - 48 * 60 * 60 * 1000,
      ).toISOString();

      const { data: pendingDoctors, error } = await this.supabase.admin
        .from('profiles')
        .select('id, full_name, kyc_submitted_at, kyc_verified')
        .eq('role', 'doctor')
        .eq('kyc_verified', false)
        .not('kyc_submitted_at', 'is', null)
        .lte('kyc_submitted_at', fortyEightHoursAgo);

      if (error || !pendingDoctors?.length) {
        this.logger.log('No overdue pending doctor KYC reviews found.');
        return;
      }

      const { data: admins } = await this.supabase.admin
        .from('profiles')
        .select('id, email, full_name')
        .eq('role', 'admin');

      if (!admins?.length) return;

      await Promise.all(
        admins.map(async (admin) => {
          // 1. In-App + Web Push
          await this.notifications
            .create(admin.id, {
              type: 'admin_kyc_escalation',
              title: 'Doctor KYC Reviews Overdue',
              message: `${pendingDoctors.length} doctor profile(s) have been waiting for verification for over 48 hours. Please review their medical licenses.`,
              data: { pendingCount: pendingDoctors.length },
            })
            .catch(() => {});

          // 2. Email Escalation via database-managed template
          if (admin.email) {
            const doctorListHtml = pendingDoctors
              .map(
                (d) =>
                  `<li style="margin-bottom:6px;"><strong>Dr. ${d.full_name || 'Unknown'}</strong> (Submitted: ${new Date(d.kyc_submitted_at).toLocaleDateString()})</li>`,
              )
              .join('');
            await this.email
              .sendTemplateEmail({
                templateKey: 'admin_doctor_kyc_escalation',
                to: admin.email,
                variables: {
                  adminName: admin.full_name || 'Admin',
                  pendingCount: pendingDoctors.length,
                  doctorListHtml,
                  verificationsUrl: this.email.getUrl(
                    '/admin-dashboard/verification',
                  ),
                },
                entityType: 'doctor_kyc_escalation',
                entityId: new Date().toISOString().slice(0, 10),
                event: 'admin_doctor_kyc_escalation',
              })
              .catch(() => {});
          }
        }),
      );

      this.logger.log(
        `Escalated ${pendingDoctors.length} overdue KYC review(s) to ${admins.length} admin(s).`,
      );
    });
  }
}
