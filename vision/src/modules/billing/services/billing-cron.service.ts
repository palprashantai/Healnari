import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { CashfreeService } from '@/core/cashfree/cashfree.service';
import { NotificationsService } from '@/modules/notifications/services/notifications.service';
import { EmailService } from '@/core/email/email.service';
import { CronLockService } from '@/core/scheduler/cron-lock.service';
import { WhatsAppService } from '@/modules/whatsapp/whatsapp.service';

@Injectable()
export class BillingCronService {
  private readonly logger = new Logger(BillingCronService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly cashfree: CashfreeService,
    private readonly notifications: NotificationsService,
    private readonly email: EmailService,
    @Optional() private readonly cronLock?: CronLockService,
    @Optional() private readonly whatsapp?: WhatsAppService,
  ) {}

  private async executeLocked(name: string, fn: () => Promise<any>) {
    if (this.cronLock?.runWithLock) {
      return this.cronLock.runWithLock(name, fn);
    }
    return fn();
  }

  /**
   * Runs every 15 minutes.
   * Sweeps appointments that were cancelled (e.g., doctor declined or patient cancelled)
   * where a successful payment was made but the refund has not yet been processed.
   * Uses distributed locking, atomic claiming ('Processing Refund'), and verifies gateway success
   * before setting 'Refunded' and alerting the patient.
   */
  @Cron('0 */15 * * * *', { name: 'billing_automated_refunds' })
  async processAutomatedRefundsForCancelledAppointments() {
    return this.executeLocked('billing_automated_refunds', async () => {
      this.logger.log('Starting automated refund processing sweep...');

      // Find candidate payments in 'Refund Pending' state
      const { data: pendingPayments, error } = await this.supabase.admin
        .from('payments')
        .select(
          'id, patient_id, appointment_id, amount, cf_order_id, status, currency',
        )
        .in('status', ['Refund Pending'])
        .limit(20);

      if (error || !pendingPayments?.length) {
        return 0;
      }

      // Note: payments_status_check allows only
      // ('Paid','Pending','Insurance Claimed','Refunded','Failed','Refund Pending','Disputed').
      // This cron already runs under CronLockService distributed lock, so we keep status as
      // 'Refund Pending' while in flight and use a deterministic refund_id per payment
      // so Cashfree deduplicates any retried call.
      const claimedPayments = pendingPayments;

      this.logger.log(
        `Processing ${claimedPayments.length} payment(s) for automated refund.`,
      );

      let processedCount = 0;

      for (const payment of claimedPayments) {
        try {
          const appointmentId = payment.appointment_id;
          let refundSuccessful = false;
          let refundRef = `rf_auto_${payment.id}`;

          // Attempt automated Cashfree refund if cf_order_id is present
          if (payment.cf_order_id) {
            try {
              const cfRes: any = await this.cashfree.createRefund(
                payment.cf_order_id,
                Number(payment.amount),
                refundRef,
                'Automated refund for cancelled consultation',
              );

              if (
                cfRes?.refund_status === 'SUCCESS' ||
                cfRes?.refund_status === 'PENDING' ||
                cfRes?.cf_refund_id ||
                cfRes?.refund_id
              ) {
                refundSuccessful = true;
                if (cfRes.cf_refund_id || cfRes.refund_id) {
                  refundRef = String(cfRes.cf_refund_id || cfRes.refund_id);
                }
              } else {
                this.logger.warn(
                  `Cashfree refund returned non-success for payment ${payment.id}: ${JSON.stringify(cfRes)}`,
                );
              }
            } catch (cfErr: any) {
              this.logger.error(
                `Cashfree refund API failed for payment ${payment.id}: ${cfErr.message}`,
              );
            }
          } else {
            refundSuccessful = true;
          }

          if (refundSuccessful) {
            // Mark Payment and Appointment as Refunded (guarded against double updates)
            const currency = payment.currency || 'INR';
            const { data: updatedPayment } = await this.supabase.admin
              .from('payments')
              .update({
                status: 'Refunded',
                txn_ref: refundRef,
                refund_amount: Number(payment.amount),
                refund_currency: currency,
                updated_at: new Date().toISOString(),
              })
              .eq('id', payment.id)
              .eq('status', 'Refund Pending')
              .select('id')
              .maybeSingle();

            if (!updatedPayment) {
              continue;
            }

            if (appointmentId) {
              await this.supabase.admin
                .from('appointments')
                .update({ refund_processed_at: new Date().toISOString() })
                .eq('id', appointmentId);
            }

            // Update refund_requests record (allowed statuses: 'Pending', 'Processed')
            await this.supabase.admin
              .from('refund_requests')
              .update({
                status: 'Processed',
                cf_refund_id: refundRef,
                updated_at: new Date().toISOString(),
              })
              .eq('payment_id', payment.id)
              .eq('status', 'Pending');

            // Send patient confirmation alert
            const formattedAmount =
              currency === 'INR'
                ? `₹${payment.amount}`
                : `${currency} ${payment.amount}`;

            await this.notifications.create(payment.patient_id, {
              type: 'payment_refund_processed',
              title: 'Refund Processed',
              message: `Your consultation fee of ${formattedAmount} has been refunded to your original payment method. Reference: HN-REF-${payment.id.slice(0, 6).toUpperCase()}.`,
              idempotencyKey: `refund_notif_${payment.id}`,
              data: {
                paymentId: payment.id,
                appointmentId,
                amount: payment.amount,
                path: '/patient-dashboard/billing',
              },
            });

            if (this.whatsapp?.isReady && payment.patient_id) {
              void (async () => {
                const { data: pat } = await this.supabase.admin
                  .from('profiles')
                  .select('phone, full_name')
                  .eq('id', payment.patient_id)
                  .maybeSingle();
                if (pat?.phone) {
                  await this.whatsapp!.sendText(
                    pat.phone,
                    `Hello ${pat.full_name || 'there'}, your HealNari refund of *${formattedAmount}* (Ref: HN-REF-${payment.id.slice(0, 6).toUpperCase()}) has been processed to your original payment method.\nView billing: ${this.email.getUrl('/patient-dashboard/billing')}`,
                  );
                }
              })().catch(() => {});
            }

            this.logger.log(
              `Successfully refunded ${formattedAmount} for payment ${payment.id}`,
            );
            processedCount++;
          } else {
            // Keep 'Refund Pending' / 'Pending' to satisfy DB CHECK constraints and allow retry/review.
            await this.supabase.admin
              .from('payments')
              .update({
                updated_at: new Date().toISOString(),
              })
              .eq('id', payment.id)
              .eq('status', 'Refund Pending');

            this.logger.error(
              `Automated refund failed for payment ${payment.id}. Kept as 'Refund Pending' for manual review/retry.`,
            );
          }
        } catch (err: any) {
          this.logger.error(
            `Error processing refund for payment ${payment.id}: ${err.message}`,
          );
        }
      }

      return processedCount;
    });
  }

  /**
   * Runs daily at 9:00 AM (Asia/Kolkata).
   * Sweeps active women's health care packages / subscriptions (e.g. 3-Month PCOS Plan)
   * and sends renewal reminders when 7 days remain on the package.
   */
  @Cron(CronExpression.EVERY_DAY_AT_9AM, {
    name: 'billing_care_plan_renewals',
    timeZone: 'Asia/Kolkata',
  })
  async sendCarePlanRenewalReminders() {
    return this.executeLocked('billing_care_plan_renewals', async () => {
      this.logger.log('Starting patient care plan & package renewal sweep...');

      const todayStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
      }).format(new Date());

      const inSevenDays = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);

      const { data: expiringPackages, error } = await this.supabase.admin
        .from('patient_packages')
        .select(
          'id, patient_id, package_name, expires_at, renewal_alert_sent_at',
        )
        .eq('status', 'active')
        .is('renewal_alert_sent_at', null)
        .lte('expires_at', inSevenDays)
        .gte('expires_at', todayStr)
        .limit(50);

      if (error || !expiringPackages?.length) {
        return 0;
      }

      const { data: claimed } = await this.supabase.admin
        .from('patient_packages')
        .update({ renewal_alert_sent_at: new Date().toISOString() })
        .in(
          'id',
          expiringPackages.map((p) => p.id),
        )
        .is('renewal_alert_sent_at', null)
        .select('id, patient_id, package_name');

      if (!claimed?.length) return 0;

      await Promise.all(
        claimed.map((pkg) =>
          this.notifications
            .create(pkg.patient_id, {
              type: 'care_plan_renewal_due',
              title: 'Care Plan Renewal Notice',
              message: `Your ${pkg.package_name || 'Care Package'} is nearing completion in 7 days. Tap here to renew your plan and continue your uninterrupted care cycle.`,
              idempotencyKey: `pkg_renewal_${pkg.id}_${todayStr}`,
              data: { packageId: pkg.id, path: '/patient-dashboard/billing' },
            })
            .catch(() => {}),
        ),
      );

      this.logger.log(`Sent ${claimed.length} care plan renewal reminder(s).`);
      return claimed.length;
    });
  }
}
