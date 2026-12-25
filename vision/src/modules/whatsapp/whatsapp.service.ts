import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import * as path from 'path';
import * as QRCode from 'qrcode';
import { Client, LocalAuth, MessageMedia } from 'whatsapp-web.js';

export type WhatsAppConnectionState =
  | 'disabled'
  | 'disconnected'
  | 'initializing'
  | 'qr'
  | 'authenticated'
  | 'ready'
  | 'auth_failure';

export interface WhatsAppStatus {
  enabled: boolean;
  state: WhatsAppConnectionState;
  connected: boolean;
  qrDataUrl: string | null;
  connectedNumber: string | null;
  connectedName: string | null;
  lastError: string | null;
  updatedAt: string;
}

export interface WhatsAppSendResult {
  sent: boolean;
  skipped?: boolean;
  reason?: string;
  messageId?: string;
}

/**
 * Single-number outbound WhatsApp transport powered by whatsapp-web.js + LocalAuth.
 *
 * Design rules for HealNari healthcare reliability:
 * 1. Feature-flagged via WHATSAPP_ENABLED=true (fail-open no-op when disabled or offline
 *    so Email + Web Push notifications are never blocked).
 * 2. Serialized send queue with gentle spacing to reduce race conditions & ban risk.
 * 3. Non-PHI helper templates only — link users back into the authenticated portal
 *    instead of putting diagnoses, lab values, or prescriptions in plain WhatsApp text.
 */
@Injectable()
export class WhatsAppService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WhatsAppService.name);
  private readonly authDir =
    process.env.WHATSAPP_AUTH_DIR || path.join(process.cwd(), 'wwebjs_auth');
  private readonly minSendSpacingMs = 600;

  private client: Client | null = null;
  private state: WhatsAppConnectionState = 'disconnected';
  private qrDataUrl: string | null = null;
  private connectedNumber: string | null = null;
  private connectedName: string | null = null;
  private lastError: string | null = null;
  private updatedAt = new Date().toISOString();
  private sendChain: Promise<void> = Promise.resolve();
  private lastSentAt = 0;

  get isEnabled(): boolean {
    return String(process.env.WHATSAPP_ENABLED || '').toLowerCase() === 'true';
  }

  get isReady(): boolean {
    return this.isEnabled && this.state === 'ready' && this.client !== null;
  }

  onModuleInit() {
    if (!this.isEnabled) {
      this.setState('disabled');
      this.logger.log(
        'WhatsApp transport is disabled (set WHATSAPP_ENABLED=true to enable).',
      );
      return;
    }

    // Start asynchronously so Chromium boot never delays NestJS HTTP startup / health probes.
    void this.startSession().catch((err: any) => {
      this.lastError = err?.message || 'Failed to start WhatsApp session';
      this.setState('disconnected');
      this.logger.error(`WhatsApp auto-start failed: ${this.lastError}`);
    });
  }

  async onModuleDestroy() {
    await this.destroyClient();
  }

  getStatus(): WhatsAppStatus {
    return {
      enabled: this.isEnabled,
      state: this.isEnabled ? this.state : 'disabled',
      connected: this.isReady,
      qrDataUrl: this.state === 'qr' ? this.qrDataUrl : null,
      connectedNumber: this.connectedNumber,
      connectedName: this.connectedName,
      lastError: this.lastError,
      updatedAt: this.updatedAt,
    };
  }

  /**
   * Normalizes a phone number into a WhatsApp Web chat ID (`<digits>@c.us`).
   * Defaults bare 10-digit Indian mobile numbers to country code `91`.
   */
  normalizeChatId(phone: string | null | undefined): string | null {
    if (!phone) return null;
    const digits = String(phone).replace(/\D/g, '');
    if (digits.length === 10) return `91${digits}@c.us`;
    if (digits.length === 11 && digits.startsWith('0')) {
      return `91${digits.slice(1)}@c.us`;
    }
    if (digits.length >= 11 && digits.length <= 15) return `${digits}@c.us`;
    return null;
  }

  async startSession(): Promise<WhatsAppStatus> {
    if (!this.isEnabled) {
      this.setState('disabled');
      return this.getStatus();
    }

    if (
      this.client &&
      (this.state === 'initializing' ||
        this.state === 'qr' ||
        this.state === 'authenticated' ||
        this.state === 'ready')
    ) {
      return this.getStatus();
    }

    await this.destroyClient();

    this.lastError = null;
    this.qrDataUrl = null;
    this.setState('initializing');

    const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || undefined;
    const client = new Client({
      authStrategy: new LocalAuth({
        clientId: 'healnari-primary',
        dataPath: this.authDir,
      }),
      puppeteer: {
        headless: true,
        executablePath,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--no-zygote',
        ],
      },
    });

    client.on('qr', async (qr: string) => {
      try {
        this.qrDataUrl = await QRCode.toDataURL(qr, {
          width: 300,
          margin: 2,
        });
        this.setState('qr');
        this.logger.log('WhatsApp pairing QR generated — scan in Admin panel.');
      } catch (err: any) {
        this.logger.error(`Failed to encode QR image: ${err?.message}`);
      }
    });

    client.on('authenticated', () => {
      this.qrDataUrl = null;
      this.lastError = null;
      this.setState('authenticated');
      this.logger.log('WhatsApp session authenticated.');
    });

    client.on('ready', () => {
      this.qrDataUrl = null;
      this.lastError = null;
      this.connectedNumber = client.info?.wid?.user || null;
      this.connectedName = client.info?.pushname || 'HealNari';
      this.setState('ready');
      this.logger.log(
        `WhatsApp ready (connected as ${this.connectedNumber || 'unknown'}).`,
      );
    });

    client.on('auth_failure', (msg: string) => {
      this.qrDataUrl = null;
      this.connectedNumber = null;
      this.connectedName = null;
      this.lastError = msg || 'Authentication failed';
      this.setState('auth_failure');
      this.logger.error(`WhatsApp auth failure: ${this.lastError}`);
    });

    client.on('disconnected', (reason: string) => {
      this.qrDataUrl = null;
      this.connectedNumber = null;
      this.connectedName = null;
      this.lastError = reason ? `Disconnected: ${reason}` : 'Disconnected';
      this.setState('disconnected');
      this.logger.warn(`WhatsApp disconnected: ${reason || 'unknown'}`);
    });

    this.client = client;

    void client.initialize().catch((err: any) => {
      this.lastError = err?.message || 'WhatsApp initialize error';
      this.setState('disconnected');
      this.logger.error(`WhatsApp initialize failed: ${this.lastError}`);
    });

    return this.getStatus();
  }

  async disconnectSession(logout = false): Promise<WhatsAppStatus> {
    if (logout && this.client && this.isReady) {
      try {
        await this.client.logout();
      } catch (err: any) {
        this.logger.warn(`WhatsApp logout warning: ${err?.message}`);
      }
    }
    await this.destroyClient();
    this.qrDataUrl = null;
    this.connectedNumber = null;
    this.connectedName = null;
    this.setState(this.isEnabled ? 'disconnected' : 'disabled');
    return this.getStatus();
  }

  async sendText(
    phone: string | null | undefined,
    message: string,
  ): Promise<WhatsAppSendResult> {
    if (!this.isEnabled) {
      return { sent: false, skipped: true, reason: 'WHATSAPP_ENABLED is false' };
    }
    if (!this.isReady || !this.client) {
      return { sent: false, skipped: true, reason: `WhatsApp state is ${this.state}` };
    }
    const chatId = this.normalizeChatId(phone);
    if (!chatId) {
      return { sent: false, skipped: true, reason: 'Invalid phone number' };
    }

    return this.enqueueSend(async () => {
      const res = await this.client!.sendMessage(chatId, message);
      return {
        sent: true,
        messageId: res?.id?._serialized || undefined,
      };
    });
  }

  async sendMedia(
    phone: string | null | undefined,
    base64Data: string,
    mimeType: string,
    filename: string,
    caption?: string,
  ): Promise<WhatsAppSendResult> {
    if (!this.isEnabled) {
      return { sent: false, skipped: true, reason: 'WHATSAPP_ENABLED is false' };
    }
    if (!this.isReady || !this.client) {
      return { sent: false, skipped: true, reason: `WhatsApp state is ${this.state}` };
    }
    const chatId = this.normalizeChatId(phone);
    if (!chatId) {
      return { sent: false, skipped: true, reason: 'Invalid phone number' };
    }

    return this.enqueueSend(async () => {
      const media = new MessageMedia(mimeType, base64Data, filename);
      const res = await this.client!.sendMessage(chatId, media, { caption });
      return {
        sent: true,
        messageId: res?.id?._serialized || undefined,
      };
    });
  }

  // ── Non-PHI Healthcare Notification Helpers ────────────────────────────────

  async sendBookingConfirmation(params: {
    phone: string;
    patientName: string;
    doctorName: string;
    date: string;
    time: string;
    portalUrl: string;
  }): Promise<WhatsAppSendResult> {
    const cleanDoctor = String(params.doctorName || 'Your doctor')
      .replace(/^(Dr\.?\s*)+/i, '')
      .trim();
    const message =
      `Hello ${params.patientName || 'there'},\n\n` +
      `Your consultation with Dr. ${cleanDoctor} on HealNari is confirmed for *${params.date} at ${params.time}*.\n\n` +
      `View details & join securely: ${params.portalUrl}\n\n` +
      `— HealNari Care Team`;
    return this.sendText(params.phone, message);
  }

  async sendPaymentLink(params: {
    phone: string;
    patientName: string;
    doctorName: string;
    amountLabel: string;
    paymentUrl: string;
  }): Promise<WhatsAppSendResult> {
    const cleanDoctor = String(params.doctorName || 'Your doctor')
      .replace(/^(Dr\.?\s*)+/i, '')
      .trim();
    const message =
      `Hello ${params.patientName || 'there'},\n\n` +
      `Dr. ${cleanDoctor} has accepted your consultation request. Please complete your payment of *${params.amountLabel}* to confirm your slot:\n` +
      `${params.paymentUrl}\n\n` +
      `— HealNari Care Team`;
    return this.sendText(params.phone, message);
  }

  async sendAppointmentReminder(params: {
    phone: string;
    patientName: string;
    doctorName: string;
    date: string;
    time: string;
    joinUrl: string;
  }): Promise<WhatsAppSendResult> {
    const cleanDoctor = String(params.doctorName || 'Your doctor')
      .replace(/^(Dr\.?\s*)+/i, '')
      .trim();
    const message =
      `Reminder from HealNari\n\n` +
      `Hi ${params.patientName || 'there'}, your upcoming consultation with Dr. ${cleanDoctor} is scheduled for *${params.date} at ${params.time}*.\n\n` +
      `Open your appointment: ${params.joinUrl}`;
    return this.sendText(params.phone, message);
  }

  async sendPrescriptionReady(params: {
    phone: string;
    patientName: string;
    portalUrl: string;
  }): Promise<WhatsAppSendResult> {
    // Strictly non-PHI: link back to authenticated portal, never include diagnoses or meds.
    const message =
      `Hello ${params.patientName || 'there'},\n\n` +
      `Your doctor has shared a new prescription on HealNari. For your privacy, please sign in to view and download it securely:\n` +
      `${params.portalUrl}\n\n` +
      `— HealNari Care Team`;
    return this.sendText(params.phone, message);
  }

  private async enqueueSend(
    task: () => Promise<WhatsAppSendResult>,
  ): Promise<WhatsAppSendResult> {
    let resolveResult!: (r: WhatsAppSendResult) => void;
    const resultPromise = new Promise<WhatsAppSendResult>((resolve) => {
      resolveResult = resolve;
    });

    this.sendChain = this.sendChain
      .then(async () => {
        const waitMs = this.lastSentAt + this.minSendSpacingMs - Date.now();
        if (waitMs > 0) {
          await new Promise((r) => setTimeout(r, waitMs));
        }
        try {
          const result = await task();
          this.lastSentAt = Date.now();
          resolveResult(result);
        } catch (err: any) {
          this.logger.warn(`WhatsApp send failed: ${err?.message}`);
          resolveResult({
            sent: false,
            reason: err?.message || 'WhatsApp send failed',
          });
        }
      })
      .catch(() => {});

    return resultPromise;
  }

  private async destroyClient() {
    if (!this.client) return;
    const current = this.client;
    this.client = null;
    try {
      await current.destroy();
    } catch (err: any) {
      this.logger.warn(`WhatsApp destroy warning: ${err?.message}`);
    }
  }

  private setState(state: WhatsAppConnectionState) {
    this.state = state;
    this.updatedAt = new Date().toISOString();
  }
}
