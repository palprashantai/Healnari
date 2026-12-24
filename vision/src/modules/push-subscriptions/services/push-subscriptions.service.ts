import {
  Injectable,
  Logger,
  BadRequestException,
  InternalServerErrorException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as webpush from 'web-push';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { CronLockService } from '@/core/scheduler/cron-lock.service';
import { AuthUser } from '@/core/decorators/current-user.decorator';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { SubscribeDto } from '@/modules/push-subscriptions/controllers/push-subscriptions.controller';

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

interface QueuedPushDelivery {
  id: string;
  notification_id: string;
  user_id: string;
  payload: PushPayload;
  attempt_count: number;
  max_attempts: number;
  subscription:
    | {
        id: string;
        user_id: string;
        endpoint: string;
        p256dh: string;
        auth: string;
      }
    | Array<{
        id: string;
        user_id: string;
        endpoint: string;
        p256dh: string;
        auth: string;
      }>
    | null;
}

@Injectable()
export class PushSubscriptionsService {
  private readonly logger = new Logger(PushSubscriptionsService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly configService: ConfigService,
    @Optional() private readonly cronLock?: CronLockService,
  ) {}

  private getVapidDetails() {
    const publicKey =
      this.configService.get<string>('VAPID_PUBLIC_KEY') ||
      process.env.VAPID_PUBLIC_KEY;
    const privateKey =
      this.configService.get<string>('VAPID_PRIVATE_KEY') ||
      process.env.VAPID_PRIVATE_KEY;
    const subject =
      this.configService.get<string>('VAPID_SUBJECT') ||
      process.env.VAPID_SUBJECT ||
      'mailto:support@healnari.com';

    if (!publicKey || !privateKey) {
      return null;
    }

    return { subject, publicKey, privateKey };
  }

  async subscribe(user: AuthUser, dto: SubscribeDto) {
    const { data: existing, error: lookupError } = await this.supabase.admin
      .from('push_subscriptions')
      .select('id, user_id')
      .eq('endpoint', dto.endpoint)
      .maybeSingle();
    if (lookupError) throw lookupError;

    if (existing && existing.user_id !== user.id) {
      const { error: revokeError } = await this.supabase.admin
        .from('notification_push_deliveries')
        .update({
          status: 'expired',
          updated_at: new Date().toISOString(),
          last_error_code: 'account_changed',
        })
        .eq('subscription_id', existing.id)
        .eq('status', 'queued');
      if (revokeError) throw revokeError;
    }

    const { data, error } = await this.supabase.admin
      .from('push_subscriptions')
      .upsert(
        {
          user_id: user.id,
          endpoint: dto.endpoint,
          p256dh: dto.keys.p256dh,
          auth: dto.keys.auth,
          platform: dto.platform || null,
          user_agent: dto.userAgent || null,
          status: 'active',
          last_seen_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' },
      )
      .select()
      .maybeSingle();

    if (error) throw error;
    this.logger.log(`Registered push subscription (${dto.platform || 'web'}).`);
    return data;
  }

  async unsubscribe(user: AuthUser, endpoint: string) {
    const { error } = await this.supabase.admin
      .from('push_subscriptions')
      .delete()
      .eq('user_id', user.id)
      .eq('endpoint', endpoint);
    if (error) throw error;
    this.logger.log('Unregistered one push subscription.');
  }

  /**
   * Fan-out Web Push to every active device/browser for `userId`.
   * Keeps pushes short lived so appointment and call alerts do not arrive stale.
   */
  async sendToUser(userId: string, payload: PushPayload) {
    const vapid = this.getVapidDetails();
    if (!vapid) {
      this.logger.warn(
        `VAPID keys not configured. Skipping Web Push for user ${userId}.`,
      );
      return;
    }

    const { data: subscriptions, error } = await this.supabase.admin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', userId)
      .eq('status', 'active');

    if (error) {
      this.logger.error(
        `Failed to fetch push subscriptions for user ${userId}: ${error.message}`,
      );
      return;
    }

    if (!subscriptions?.length) {
      this.logger.debug(
        `No active push subscriptions found for user ${userId}.`,
      );
      return;
    }

    const notificationId = payload.data?.id;
    if (typeof notificationId !== 'string') {
      this.logger.warn(
        'Web Push was not queued because the notification ID is missing.',
      );
      return;
    }

    const deliveryRows = subscriptions.map((subscription) => ({
      notification_id: notificationId,
      user_id: userId,
      subscription_id: subscription.id,
      payload,
      status: 'queued',
      next_attempt_at: new Date().toISOString(),
    }));
    const { error: queueError } = await this.supabase.admin
      .from('notification_push_deliveries')
      .upsert(deliveryRows, {
        onConflict: 'notification_id,subscription_id',
        ignoreDuplicates: true,
      });
    if (queueError) {
      this.logger.error(
        `Could not queue Web Push delivery for notification ${notificationId}: ${queueError.message}`,
      );
      return;
    }

    const lockName = `notification_push_${notificationId}`;
    if (this.cronLock) {
      await this.cronLock.runWithLock(
        lockName,
        () => this.processNotificationDeliveries(notificationId, vapid),
        { category: 'Notifications', displayName: 'Web Push Delivery' },
      );
    } else {
      await this.processNotificationDeliveries(notificationId, vapid);
    }
  }

  @Cron(CronExpression.EVERY_MINUTE, {
    name: 'notification_push_delivery_retry',
  })
  async retryPendingDeliveries() {
    const job = () => this.processDueDeliveries();
    if (this.cronLock) {
      await this.cronLock.runWithLock('notification_push_delivery_retry', job, {
        category: 'Notifications',
        displayName: 'Web Push Retry Sweep',
      });
      return;
    }
    await job();
  }

  private async processDueDeliveries() {
    const { data, error } = await this.supabase.admin
      .from('notification_push_deliveries')
      .select('notification_id')
      .eq('status', 'queued')
      .lte('next_attempt_at', new Date().toISOString())
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) {
      this.logger.error(
        `Failed to load pending push deliveries: ${error.message}`,
      );
      return;
    }

    const notificationIds = Array.from(
      new Set((data || []).map((row) => row.notification_id).filter(Boolean)),
    );
    for (const notificationId of notificationIds) {
      const vapid = this.getVapidDetails();
      if (!vapid) return;
      const job = () =>
        this.processNotificationDeliveries(notificationId, vapid);
      if (this.cronLock) {
        await this.cronLock.runWithLock(
          `notification_push_${notificationId}`,
          job,
          {
            category: 'Notifications',
            displayName: 'Web Push Delivery',
          },
        );
      } else {
        await job();
      }
    }
  }

  private async processNotificationDeliveries(
    notificationId: string,
    vapid: ReturnType<PushSubscriptionsService['getVapidDetails']>,
  ) {
    if (!vapid) return;
    const { data, error } = await this.supabase.admin
      .from('notification_push_deliveries')
      .select(
        'id, notification_id, user_id, payload, attempt_count, max_attempts, subscription:push_subscriptions!notification_push_deliveries_subscription_id_fkey(id, user_id, endpoint, p256dh, auth)',
      )
      .eq('notification_id', notificationId)
      .eq('status', 'queued')
      .lte('next_attempt_at', new Date().toISOString());
    if (error) {
      this.logger.error(
        `Failed to load push delivery for notification ${notificationId}: ${error.message}`,
      );
      return;
    }

    const results = await Promise.all(
      ((data || []) as QueuedPushDelivery[]).map((delivery) =>
        this.deliverQueuedPush(delivery, vapid),
      ),
    );
    const summary = {
      attempted: results.length,
      delivered: results.filter((result) => result === 'delivered').length,
      expired: results.filter((result) => result === 'expired').length,
      failed: results.filter((result) => result === 'failed').length,
      queued: results.filter((result) => result === 'queued').length,
    };
    if (summary.failed > 0 || summary.expired > 0 || summary.queued > 0) {
      this.logger.warn(
        `Push fan-out for ${notificationId}: ${summary.delivered}/${summary.attempted} delivered, ${summary.queued} queued for retry, ${summary.expired} expired, ${summary.failed} failed.`,
      );
    }
  }

  private async deliverQueuedPush(
    delivery: QueuedPushDelivery,
    vapid: NonNullable<ReturnType<PushSubscriptionsService['getVapidDetails']>>,
  ): Promise<'delivered' | 'expired' | 'failed' | 'queued'> {
    const subscription = Array.isArray(delivery.subscription)
      ? delivery.subscription[0]
      : delivery.subscription;
    if (!subscription) {
      await this.updateDelivery(delivery.id, {
        status: 'expired',
        updated_at: new Date().toISOString(),
        last_error_code: 'subscription_missing',
      });
      return 'expired';
    }
    if (delivery.user_id !== subscription.user_id) {
      await this.updateDelivery(delivery.id, {
        status: 'expired',
        updated_at: new Date().toISOString(),
        last_error_code: 'account_changed',
      });
      return 'expired';
    }

    const attemptCount = Number(delivery.attempt_count || 0) + 1;
    const type = delivery.payload.data?.type;
    const isCall = type === 'appointment_called';
    const isUrgent = isCall || type === 'urgent_lab_result';
    try {
      await webpush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        JSON.stringify(delivery.payload),
        {
          TTL: isCall ? 120 : 3600,
          urgency: isUrgent ? 'high' : 'normal',
          vapidDetails: vapid,
        },
      );
      await this.updateDelivery(delivery.id, {
        status: 'delivered',
        attempt_count: attemptCount,
        delivered_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_error_code: null,
      });
      return 'delivered';
    } catch (err: any) {
      const statusCode = Number(err?.statusCode) || 0;
      if (statusCode === 404 || statusCode === 410) {
        await this.supabase.admin
          .from('push_subscriptions')
          .delete()
          .eq('id', subscription.id);
        await this.updateDelivery(delivery.id, {
          status: 'expired',
          attempt_count: attemptCount,
          updated_at: new Date().toISOString(),
          last_error_code: String(statusCode),
        });
        return 'expired';
      }

      const retryable =
        statusCode === 408 || statusCode === 429 || statusCode >= 500;
      const canRetry =
        retryable && attemptCount < Number(delivery.max_attempts || 5);
      const retryDelayMs = Math.min(
        60 * 60 * 1000,
        30_000 * 2 ** (attemptCount - 1),
      );
      await this.updateDelivery(delivery.id, {
        status: canRetry ? 'queued' : 'failed',
        attempt_count: attemptCount,
        next_attempt_at: new Date(Date.now() + retryDelayMs).toISOString(),
        updated_at: new Date().toISOString(),
        last_error_code: statusCode ? String(statusCode) : 'delivery_error',
      });
      this.logger.warn(
        `Push delivery ${delivery.id} failed (status ${statusCode || 'unknown'}; attempt ${attemptCount}/${delivery.max_attempts}).`,
      );
      return canRetry ? 'queued' : 'failed';
    }
  }

  private async updateDelivery(id: string, patch: Record<string, unknown>) {
    const { error } = await this.supabase.admin
      .from('notification_push_deliveries')
      .update(patch)
      .eq('id', id);
    if (error) {
      this.logger.error(
        `Failed to update push delivery ${id}: ${error.message}`,
      );
    }
  }

  /**
   * Dispatches a test lockscreen push notification to all active devices of the caller.
   */
  async testPush(user: AuthUser) {
    const vapid = this.getVapidDetails();
    if (!vapid) {
      throw new BadRequestException(
        'VAPID keys are not configured on the server. Please check server environment.',
      );
    }

    const { data: subscriptions, error } = await this.supabase.admin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth, platform')
      .eq('user_id', user.id)
      .eq('status', 'active');

    if (error) {
      this.logger.error(`Failed to query push subscriptions: ${error.message}`);
      throw new InternalServerErrorException(
        'Unable to check registered push devices.',
      );
    }

    if (!subscriptions?.length) {
      return {
        sent: false,
        deviceCount: 0,
        message:
          'No active push subscriptions found for your account. Please enable notifications on this device first.',
      };
    }

    let successCount = 0;
    const errors: string[] = [];

    await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            JSON.stringify({
              title: '🌸 HealNari Push Connected!',
              body: 'Real-time telemedicine, prescription, and appointment alerts are active.',
              data: {
                type: 'system_test',
                timestamp: Date.now(),
                calleeRole: user.profile.role,
                path:
                  user.profile.role === ProfileRole.DOCTOR
                    ? '/doctor-dashboard'
                    : user.profile.role === ProfileRole.ADMIN
                      ? '/admin-dashboard'
                      : user.profile.role === ProfileRole.STAFF
                        ? '/staff-dashboard'
                        : '/patient-dashboard',
              },
            }),
            {
              TTL: 300,
              urgency: 'normal',
              vapidDetails: vapid,
            },
          );
          successCount++;
        } catch (err: any) {
          const status = err?.statusCode;
          errors.push(`Device (${sub.platform || 'web'}): delivery failed`);
          if (status === 404 || status === 410) {
            await this.supabase.admin
              .from('push_subscriptions')
              .delete()
              .eq('id', sub.id);
          }
        }
      }),
    );

    return {
      sent: successCount > 0,
      deliveredTo: successCount,
      totalDevices: subscriptions.length,
      errors: errors.length ? errors : undefined,
    };
  }
}
