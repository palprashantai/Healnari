import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  CurrentUser,
  type AuthUser,
} from '@/core/decorators/current-user.decorator';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { WhatsAppService } from './whatsapp.service';

class SendTestWhatsAppDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  phone: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  message: string;
}

class DisconnectWhatsAppDto {
  @IsOptional()
  @IsBoolean()
  logout?: boolean;
}

class SharePrescriptionDto {
  @IsString()
  @IsNotEmpty()
  groupId: string;
}

class ShareInvoiceDto {
  @IsString()
  @IsNotEmpty()
  paymentId: string;
}

class ShareAppointmentDto {
  @IsString()
  @IsNotEmpty()
  appointmentId: string;
}

@ApiTags('WhatsApp')
@Controller('api/whatsapp')
export class WhatsAppController {
  constructor(
    private readonly whatsapp: WhatsAppService,
    private readonly supabase: SupabaseService,
  ) {}

  private requireAdmin(user: AuthUser) {
    if (user?.profile?.role !== ProfileRole.ADMIN) {
      throw new ForbiddenException('Admin access required.');
    }
  }

  private getFrontendBase(): string {
    return (
      process.env.FRONTEND_URL || 'https://healnari.vercel.app'
    ).replace(/\/+$/, '');
  }

  private buildFallbackUrl(
    phone: string | null | undefined,
    message: string,
  ): string {
    const chatId = this.whatsapp.normalizeChatId(phone);
    const encoded = encodeURIComponent(message);
    if (chatId) {
      const digits = chatId.replace('@c.us', '');
      return `https://wa.me/${digits}?text=${encoded}`;
    }
    return `https://api.whatsapp.com/send?text=${encoded}`;
  }

  @Get('status')
  @ApiOperation({ summary: 'Get HealNari WhatsApp session status & pairing QR' })
  getStatus(@CurrentUser() user: AuthUser) {
    this.requireAdmin(user);
    return this.whatsapp.getStatus();
  }

  @Post('start')
  @ApiOperation({ summary: 'Start WhatsApp Web session and generate QR code' })
  async start(@CurrentUser() user: AuthUser) {
    this.requireAdmin(user);
    return this.whatsapp.startSession();
  }

  @Post('disconnect')
  @ApiOperation({ summary: 'Disconnect or log out WhatsApp Web session' })
  async disconnect(
    @CurrentUser() user: AuthUser,
    @Body() body: DisconnectWhatsAppDto,
  ) {
    this.requireAdmin(user);
    return this.whatsapp.disconnectSession(Boolean(body?.logout));
  }

  @Post('send-test')
  @ApiOperation({ summary: 'Send a test outbound WhatsApp message (Admin only)' })
  async sendTest(
    @CurrentUser() user: AuthUser,
    @Body() body: SendTestWhatsAppDto,
  ) {
    this.requireAdmin(user);
    return this.whatsapp.sendText(body.phone, body.message);
  }

  @Post('share/prescription')
  @ApiOperation({
    summary:
      'Manually share a non-PHI prescription link via WhatsApp (returns wa.me fallback if bot offline)',
  })
  async sharePrescription(
    @CurrentUser() user: AuthUser,
    @Body() body: SharePrescriptionDto,
  ) {
    const { data: rows } = await this.supabase.admin
      .from('prescriptions')
      .select('id, group_id, patient_id, doctor_id')
      .eq('group_id', body.groupId)
      .is('deleted_at', null)
      .limit(1);

    const rx = rows?.[0];
    if (!rx) throw new NotFoundException('Prescription not found.');

    const isOwner =
      rx.patient_id === user.id ||
      rx.doctor_id === user.id ||
      user.profile.role === ProfileRole.ADMIN;
    if (!isOwner) throw new ForbiddenException('Not authorized to share this prescription.');

    const { data: patient } = await this.supabase.admin
      .from('profiles')
      .select('full_name, phone')
      .eq('id', rx.patient_id)
      .maybeSingle();

    const portalUrl = `${this.getFrontendBase()}/patient-dashboard/prescriptions?prescriptionId=${encodeURIComponent(body.groupId)}`;
    const message =
      `Hello ${patient?.full_name || 'there'},\n\n` +
      `Your prescription on HealNari is ready. For your privacy, please sign in to view and download it securely:\n` +
      `${portalUrl}\n\n` +
      `— HealNari Care Team`;

    const result = await this.whatsapp.sendPrescriptionReady({
      phone: patient?.phone || '',
      patientName: patient?.full_name || 'there',
      portalUrl,
    });

    return {
      ...result,
      fallbackUrl: this.buildFallbackUrl(patient?.phone, message),
    };
  }

  @Post('share/invoice')
  @ApiOperation({
    summary:
      'Manually share a non-PHI invoice/receipt link via WhatsApp (returns wa.me fallback if bot offline)',
  })
  async shareInvoice(
    @CurrentUser() user: AuthUser,
    @Body() body: ShareInvoiceDto,
  ) {
    const { data: payment } = await this.supabase.admin
      .from('payments')
      .select('id, patient_id, doctor_id, amount, paid_amount, currency, paid_currency, service, status')
      .eq('id', body.paymentId)
      .maybeSingle();

    if (!payment) throw new NotFoundException('Invoice not found.');

    const isOwner =
      payment.patient_id === user.id ||
      payment.doctor_id === user.id ||
      user.profile.role === ProfileRole.ADMIN;
    if (!isOwner) throw new ForbiddenException('Not authorized to share this invoice.');

    const { data: patient } = await this.supabase.admin
      .from('profiles')
      .select('full_name, phone')
      .eq('id', payment.patient_id)
      .maybeSingle();

    const curr = String(payment.paid_currency || payment.currency || 'INR').toUpperCase();
    const amt = Number(payment.paid_amount ?? payment.amount ?? 0);
    const amountLabel = curr === 'INR' ? `₹${amt.toLocaleString('en-IN')}` : `${curr} ${amt.toFixed(2)}`;
    const portalUrl = `${this.getFrontendBase()}/patient-dashboard/billing`;

    const message =
      `Hello ${patient?.full_name || 'there'},\n\n` +
      `Here is your HealNari invoice summary:\n` +
      `• Service: ${payment.service || 'Consultation'}\n` +
      `• Amount: *${amountLabel}*\n` +
      `• Status: ${payment.status}\n\n` +
      `Download your PDF receipt securely:\n${portalUrl}\n\n` +
      `— HealNari Billing`;

    const result = await this.whatsapp.sendText(patient?.phone, message);
    return {
      ...result,
      fallbackUrl: this.buildFallbackUrl(patient?.phone, message),
    };
  }

  @Post('share/appointment')
  @ApiOperation({
    summary:
      'Manually share an appointment reminder/link via WhatsApp (returns wa.me fallback if bot offline)',
  })
  async shareAppointment(
    @CurrentUser() user: AuthUser,
    @Body() body: ShareAppointmentDto,
  ) {
    const { data: apt } = await this.supabase.admin
      .from('appointments')
      .select('id, patient_id, doctor_id, scheduled_date, scheduled_time')
      .eq('id', body.appointmentId)
      .is('deleted_at', null)
      .maybeSingle();

    if (!apt) throw new NotFoundException('Appointment not found.');

    const isOwner =
      apt.patient_id === user.id ||
      apt.doctor_id === user.id ||
      user.profile.role === ProfileRole.ADMIN;
    if (!isOwner) throw new ForbiddenException('Not authorized to share this appointment.');

    const [{ data: patient }, { data: doctor }] = await Promise.all([
      this.supabase.admin
        .from('profiles')
        .select('full_name, phone')
        .eq('id', apt.patient_id)
        .maybeSingle(),
      this.supabase.admin
        .from('profiles')
        .select('full_name')
        .eq('id', apt.doctor_id)
        .maybeSingle(),
    ]);

    const cleanDoctor = String(doctor?.full_name || 'Your doctor')
      .replace(/^(Dr\.?\s*)+/i, '')
      .trim();
    const joinUrl = `${this.getFrontendBase()}/patient-dashboard/appointments`;
    const message =
      `Reminder from HealNari\n\n` +
      `Hi ${patient?.full_name || 'there'}, your consultation with Dr. ${cleanDoctor} is scheduled for *${apt.scheduled_date} at ${apt.scheduled_time}*.\n\n` +
      `Open your appointment: ${joinUrl}`;

    const result = await this.whatsapp.sendAppointmentReminder({
      phone: patient?.phone || '',
      patientName: patient?.full_name || 'there',
      doctorName: doctor?.full_name || 'Your doctor',
      date: apt.scheduled_date,
      time: apt.scheduled_time,
      joinUrl,
    });

    return {
      ...result,
      fallbackUrl: this.buildFallbackUrl(patient?.phone, message),
    };
  }
}
