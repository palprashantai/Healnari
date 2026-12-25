import { WhatsAppService } from './whatsapp.service';

describe('WhatsAppService', () => {
  const originalEnv = process.env.WHATSAPP_ENABLED;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.WHATSAPP_ENABLED;
    } else {
      process.env.WHATSAPP_ENABLED = originalEnv;
    }
  });

  it('stays disabled and fail-open when WHATSAPP_ENABLED is not true', async () => {
    delete process.env.WHATSAPP_ENABLED;
    const service = new WhatsAppService();
    service.onModuleInit();

    expect(service.isEnabled).toBe(false);
    expect(service.isReady).toBe(false);
    expect(service.getStatus()).toMatchObject({
      enabled: false,
      state: 'disabled',
      connected: false,
      qrDataUrl: null,
    });

    const result = await service.sendText('9876543210', 'Hello');
    expect(result).toEqual({
      sent: false,
      skipped: true,
      reason: 'WHATSAPP_ENABLED is false',
    });
  });

  it('normalizes Indian and international phone numbers to WhatsApp chat IDs', () => {
    const service = new WhatsAppService();
    expect(service.normalizeChatId('9876543210')).toBe('919876543210@c.us');
    expect(service.normalizeChatId('09876543210')).toBe('919876543210@c.us');
    expect(service.normalizeChatId('+91 98765 43210')).toBe('919876543210@c.us');
    expect(service.normalizeChatId('+1 (415) 555-0199')).toBe('14155550199@c.us');
    expect(service.normalizeChatId('12345')).toBeNull();
    expect(service.normalizeChatId(null)).toBeNull();
  });

  it('formats non-PHI booking confirmation without duplicate Dr. prefix', async () => {
    const service = new WhatsAppService();
    const sendSpy = jest
      .spyOn(service, 'sendText')
      .mockResolvedValue({ sent: true, messageId: 'msg-1' });

    await service.sendBookingConfirmation({
      phone: '9876543210',
      patientName: 'Priya',
      doctorName: 'Dr. Dr. Sarah Mitchell',
      date: '2026-12-28',
      time: '10:30 AM',
      portalUrl: 'https://healnari.vercel.app/patient-dashboard/appointments',
    });

    expect(sendSpy).toHaveBeenCalledTimes(1);
    const [, body] = sendSpy.mock.calls[0];
    expect(body).toContain('Dr. Sarah Mitchell');
    expect(body).not.toContain('Dr. Dr.');
  });

  it('sends strictly non-PHI prescription ready notice with portal link only', async () => {
    const service = new WhatsAppService();
    const sendSpy = jest
      .spyOn(service, 'sendText')
      .mockResolvedValue({ sent: true, messageId: 'msg-2' });

    await service.sendPrescriptionReady({
      phone: '9876543210',
      patientName: 'Priya',
      portalUrl: 'https://healnari.vercel.app/patient-dashboard/prescriptions',
    });

    const [, body] = sendSpy.mock.calls[0];
    expect(body).toContain('new prescription on HealNari');
    expect(body).toContain('sign in to view and download it securely');
    expect(body).toContain('https://healnari.vercel.app/patient-dashboard/prescriptions');
  });
});
