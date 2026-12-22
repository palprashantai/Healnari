import { ConfigService } from '@nestjs/config';
import {
  EmailService,
  classifySmtpError,
  SmtpErrorCode,
} from './email.service';
import { FALLBACK_EMAIL_TEMPLATES } from './email-templates.fallback';
import { HEALNARI_EMAIL_TOKENS } from './email-design-system';

describe('EmailService & HealNari Email Design System', () => {
  const buildService = (opts?: {
    withTransporter?: boolean;
    prefsRow?: any;
    dbTemplate?: any;
  }) => {
    const emailLogsInserts: any[] = [];
    const from = jest.fn((table: string) => {
      const node: any = {
        select: jest.fn(() => node),
        eq: jest.fn(() => node),
        ilike: jest.fn(() => node),
        lte: jest.fn(() => node),
        lt: jest.fn(() => node),
        order: jest.fn(() => node),
        limit: jest.fn(() => node),
        insert: jest.fn((payload: any) => {
          if (table === 'email_logs') emailLogsInserts.push(payload);
          return Promise.resolve({ error: null });
        }),
        maybeSingle: jest.fn().mockImplementation(() => {
          if (table === 'message_templates') {
            return Promise.resolve({
              data: opts?.dbTemplate ?? null,
              error: null,
            });
          }
          if (table === 'profiles') {
            return Promise.resolve({
              data: { id: 'pat-1' },
              error: null,
            });
          }
          if (table === 'notification_preferences') {
            return Promise.resolve({
              data: opts?.prefsRow ?? null,
              error: null,
            });
          }
          return Promise.resolve({ data: null, error: null });
        }),
      };
      return node;
    });

    const configService = {
      get: jest.fn((k: string) => {
        if (k === 'FRONTEND_URL') return 'https://healnari.app';
        return undefined;
      }),
    } as unknown as ConfigService;

    const svc = new EmailService({ admin: { from } } as any, configService);
    const sendMailMock = jest.fn().mockResolvedValue({ messageId: 'msg-123' });
    if (opts?.withTransporter) {
      (svc as any).transporter = { sendMail: sendMailMock };
    }
    return { svc, sendMailMock, emailLogsInserts };
  };

  it('uses HealNari Calm & Care tokens without legacy neon purple or plaintext passwords', () => {
    const { svc } = buildService();
    const preview = svc.renderTemplatePreview({
      slug: 'patient_welcome',
      variables: {
        patientName: 'Priya',
        email: 'priya@example.com',
        loginUrl: 'https://healnari.app/?auth=login',
      },
    });

    expect(preview.html).toContain(HEALNARI_EMAIL_TOKENS.primary);
    expect(preview.html).toContain(HEALNARI_EMAIL_TOKENS.background);
    expect(preview.html).not.toContain('#6B46C1');
    expect(preview.html).not.toContain('#2A1647');
    expect(preview.html).not.toContain('#EC4899');
    expect(preview.html).not.toContain('{{password}}');
    expect(preview.text).toContain('Open Patient Portal');
    expect(preview.missingVariables).toEqual([]);
  });

  it('escapes HTML injection and blocks javascript: CTA URLs while removing empty optional rows', () => {
    const { svc } = buildService();
    const preview = svc.renderTemplatePreview({
      slug: 'appointment_confirmed',
      variables: {
        patientName: '<script>alert(1)</script>Ananya',
        doctorName: 'Sarah Mitchell',
        label: 'Clinic Visit',
        when: 'Tomorrow 10:00 AM',
        dashboardUrl: 'javascript:alert(1)',
        // queueNumber & appointmentId intentionally omitted
      },
    });

    expect(preview.html).not.toContain('<script>alert(1)</script>');
    expect(preview.html).toContain(
      '&lt;script&gt;alert(1)&lt;/script&gt;Ananya',
    );
    expect(preview.html).not.toContain('javascript:alert(1)');
    expect(preview.html).toContain('https://healnari.app');
    expect(preview.html).not.toContain('Queue Token');
    expect(preview.missingVariables).toEqual(['queueNumber', 'appointmentId']);
  });

  it('ignores stale legacy pre-redesign DB template rows and omits secrets from email_logs', async () => {
    const { svc, sendMailMock, emailLogsInserts } = buildService({
      withTransporter: true,
      dbTemplate: {
        subject: 'Legacy Subject',
        content: '<div style="color:#6B46C1">Old {{password}}</div>',
        is_active: true,
      },
    });

    const ok = await svc.sendTemplateEmail({
      templateKey: 'patient_account_setup',
      to: 'pat@example.com',
      variables: {
        patientName: 'Meera',
        setupUrl: 'https://healnari.app/reset-password?token=secret-tok',
      },
      entityType: 'patient',
      entityId: 'p-1',
    });

    expect(ok).toBe(true);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const mailArg = sendMailMock.mock.calls[0][0];
    expect(mailArg.html).not.toContain('#6B46C1');
    expect(mailArg.text).toContain('Set Your Password');
    await new Promise((r) => setTimeout(r, 10));
    expect(emailLogsInserts[0].variables.setupUrl).toBe('[REDACTED]');
    expect(emailLogsInserts[0].status).toBe('ACCEPTED_BY_PROVIDER');
  });

  it('respects user reminder opt-out without blocking essential transactional emails', async () => {
    const { svc, sendMailMock } = buildService({
      withTransporter: true,
      prefsRow: {
        appointment_reminders: false,
        medication_reminders: true,
        health_reminders: true,
        marketing_notifications: false,
      },
    });

    await svc.sendTemplateEmail({
      templateKey: 'appointment_reminder_upcoming',
      to: 'pat@example.com',
      variables: {
        patientName: 'Riya',
        doctorName: 'Sarah',
        label: 'Clinic Visit',
        when: 'Tomorrow 10:00 AM',
        timeRemaining: '30m',
        dashboardUrl: 'https://healnari.app/patient-dashboard/appointments',
      },
    });
    expect(sendMailMock).not.toHaveBeenCalled();

    await svc.sendTemplateEmail({
      templateKey: 'appointment_confirmed',
      to: 'pat@example.com',
      variables: {
        patientName: 'Riya',
        doctorName: 'Sarah',
        label: 'Clinic Visit',
        when: 'Tomorrow 10:00 AM',
        dashboardUrl: 'https://healnari.app/patient-dashboard/appointments',
      },
    });
    expect(sendMailMock).toHaveBeenCalledTimes(1);
  });

  it('suppresses duplicate emails inside dedup window and retries temporary SMTP errors', async () => {
    const { svc, sendMailMock, emailLogsInserts } = buildService({
      withTransporter: true,
    });

    await svc.sendTemplateEmail({
      templateKey: 'prescription_issued',
      to: 'pat@example.com',
      variables: {
        patientName: 'Riya',
        doctorName: 'Dr. Sarah',
        recordsUrl: 'https://healnari.app/patient-dashboard/prescriptions',
      },
      entityType: 'rx',
      entityId: 'rx-1',
      event: 'prescription_issued',
    });
    await svc.sendTemplateEmail({
      templateKey: 'prescription_issued',
      to: 'pat@example.com',
      variables: {
        patientName: 'Riya',
        doctorName: 'Dr. Sarah',
        recordsUrl: 'https://healnari.app/patient-dashboard/prescriptions',
      },
      entityType: 'rx',
      entityId: 'rx-1',
      event: 'prescription_issued',
    });
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(FALLBACK_EMAIL_TEMPLATES.prescription_issued.subject).not.toContain(
      'PCOS',
    );

    sendMailMock.mockRejectedValueOnce({
      code: 'ETIMEDOUT',
      message: 'timeout',
    });
    const failedOk = await svc.sendMail({
      to: 'fail@example.com',
      subject: 'Retry Test',
      html: '<p>Hi</p>',
    });
    expect(failedOk).toBe(false);
    await new Promise((r) => setTimeout(r, 10));
    expect(emailLogsInserts.some((l) => l.status === 'PENDING_RETRY')).toBe(
      true,
    );
    expect(classifySmtpError({ code: 'ETIMEDOUT' }).code).toBe(
      SmtpErrorCode.CONNECTION_TIMEOUT,
    );
  });
});
