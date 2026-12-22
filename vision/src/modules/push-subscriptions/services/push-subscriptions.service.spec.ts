import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { PushSubscriptionsService } from './push-subscriptions.service';

jest.mock('web-push', () => ({ sendNotification: jest.fn() }));

describe('PushSubscriptionsService', () => {
  const subscription = {
    id: 'subscription-1',
    user_id: 'old-user',
    endpoint: 'https://push.example.test/endpoint',
    p256dh: 'public-key',
    auth: 'auth-key',
  };
  let service: PushSubscriptionsService;
  let builder: any;
  let pushBuilder: any;
  let supabase: any;
  let queuedRows: any[];

  beforeEach(() => {
    jest.clearAllMocks();
    subscription.user_id = 'user-1';
    queuedRows = [];
    const createBuilder = (getData: () => unknown[]) => {
      const query: any = {
        select: jest.fn().mockReturnThis(),
        delete: jest.fn().mockReturnThis(),
        update: jest.fn().mockReturnThis(),
        upsert: jest.fn((rows: any[]) => {
          queuedRows = Array.isArray(rows) ? rows : [rows];
          return query;
        }),
        eq: jest.fn().mockReturnThis(),
        lte: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        maybeSingle: jest.fn(() =>
          Promise.resolve({ data: getData()[0] || null, error: null }),
        ),
        then: (
          resolve: (value: unknown) => unknown,
          reject: (reason: unknown) => unknown,
        ) =>
          Promise.resolve({ data: getData(), error: null }).then(
            resolve,
            reject,
          ),
      };
      return query;
    };
    pushBuilder = createBuilder(() => [subscription]);
    builder = createBuilder(() =>
      queuedRows.map((row) => ({
        ...row,
        id: 'delivery-1',
        attempt_count: 0,
        max_attempts: 5,
        subscription,
      })),
    );
    supabase = {
      admin: {
        from: jest.fn((table: string) =>
          table === 'push_subscriptions' ? pushBuilder : builder,
        ),
      },
    };
    const config = {
      get: (key: string) =>
        ({
          VAPID_PUBLIC_KEY: 'public',
          VAPID_PRIVATE_KEY: 'private',
          VAPID_SUBJECT: 'mailto:support@healnari.com',
        })[key],
    };
    service = new PushSubscriptionsService(
      supabase as SupabaseService,
      config as ConfigService,
    );
    jest.mocked(webpush.sendNotification).mockResolvedValue({} as any);
  });

  it('only sends to active subscriptions and uses a short normal-priority TTL', async () => {
    await service.sendToUser('user-1', {
      title: 'HealNari update',
      body: 'Open HealNari to review your update.',
      data: { id: 'notification-1', type: 'prescription_issued' },
    });

    expect(pushBuilder.eq).toHaveBeenCalledWith('status', 'active');
    expect(webpush.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: subscription.endpoint }),
      expect.any(String),
      expect.objectContaining({ TTL: 3600, urgency: 'normal' }),
    );
  });

  it('reassigns a shared browser endpoint to the authenticated account safely', async () => {
    subscription.user_id = 'old-user';
    await service.subscribe({ id: 'new-user' } as any, {
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.p256dh, auth: subscription.auth },
    });

    expect(builder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'expired',
        last_error_code: 'account_changed',
      }),
    );
    expect(pushBuilder.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'new-user',
        endpoint: subscription.endpoint,
      }),
      { onConflict: 'endpoint' },
    );
  });

  it('uses short high-priority delivery for incoming calls', async () => {
    await service.sendToUser('user-1', {
      title: 'Incoming call',
      body: 'A consultation is ready.',
      data: { id: 'notification-2', type: 'appointment_called' },
    });

    expect(webpush.sendNotification).toHaveBeenCalledWith(
      expect.any(Object),
      expect.any(String),
      expect.objectContaining({ TTL: 120, urgency: 'high' }),
    );
  });

  it('persists transient delivery failures for scheduled retry', async () => {
    jest
      .mocked(webpush.sendNotification)
      .mockRejectedValue({ statusCode: 503 });

    await service.sendToUser('user-1', {
      title: 'HealNari update',
      body: 'Open HealNari to review your update.',
      data: { id: 'notification-3', type: 'appointment_reminder' },
    });

    expect(builder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'queued',
        attempt_count: 1,
        last_error_code: '503',
      }),
    );
  });

  it('removes expired subscriptions and marks their delivery expired', async () => {
    jest
      .mocked(webpush.sendNotification)
      .mockRejectedValue({ statusCode: 410 });

    await service.sendToUser('user-1', {
      title: 'HealNari update',
      body: 'Open HealNari to review your update.',
      data: { id: 'notification-4', type: 'appointment_reminder' },
    });

    expect(pushBuilder.delete).toHaveBeenCalled();
    expect(builder.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'expired', last_error_code: '410' }),
    );
  });
});
