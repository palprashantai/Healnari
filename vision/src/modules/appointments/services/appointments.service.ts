import { randomBytes } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '@/core/supabase/supabase.service';
import {
  Appointment,
  AppointmentStatus,
  AppointmentType,
  CheckInStatus,
  QueueLiveOverview,
} from '@/shared/interfaces/appointment.interface';
import { ProfileRole } from '@/shared/interfaces/profile.interface';

/**
 * Deterministically parses 12h/24h time strings like '10:00 AM', '9:30 AM', '12:15 PM'
 * into total integer minutes from midnight (0 - 1439).
 * Eliminates naive string comparison bugs ('10:00 AM' < '9:00 AM').
 */
export function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const cleaned = timeStr.trim();
  const isPM = cleaned.toLowerCase().includes('pm');
  const match = cleaned.match(/(\d+):(\d+)/);
  if (!match) return 0;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  if (isPM && hours < 12) hours += 12;
  if (!isPM && hours === 12) hours = 0;
  return hours * 60 + minutes;
}
import { AuthUser } from '@/core/decorators/current-user.decorator';
import { ERROR_MESSAGES, ERROR_CODES } from '@/core/constants/errors.constant';
import {
  CreateAppointmentDto,
  DoctorCollectOfflineDto,
  DoctorWalkInDto,
} from '@/modules/appointments/controllers/appointments.controller';
import { NotificationsService } from '@/modules/notifications/services/notifications.service';
import { AiService } from '@/modules/ai/services/ai.service';
import { EmailService } from '@/core/email/email.service';
import { WhatsAppService } from '@/modules/whatsapp/whatsapp.service';
import { FXRateService } from '@/core/fx/fx-rate.service';
import { CronLockService } from '@/core/scheduler/cron-lock.service';
import {
  resolveCountryCurrency,
  embedPricingLock,
  extractPricingLock,
  stripPricingLockFromNotes,
  AppointmentPricingLock,
} from '@/core/utils/currency-resolver.util';

@Injectable()
export class AppointmentsService {
  private readonly logger = new Logger(AppointmentsService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly notifications: NotificationsService,
    private readonly ai: AiService,
    private readonly email: EmailService,
    private readonly fxRateService: FXRateService,
    @Optional() private readonly cronLock?: CronLockService,
    @Optional() private readonly whatsapp?: WhatsAppService,
  ) {}

  private async executeLocked(name: string, fn: () => Promise<any>) {
    if (this.cronLock?.runWithLock) {
      return this.cronLock.runWithLock(name, fn);
    }
    return fn();
  }

  private appointmentWhen(a: Appointment) {
    return `${a.scheduled_date} at ${a.scheduled_time}`;
  }

  public getDoctorTimezoneDate(timezone?: string): string {
    const tz = timezone || 'Asia/Kolkata';
    return new Date().toLocaleDateString('en-CA', { timeZone: tz });
  }

  public getDoctorTimezoneMinutes(timezone?: string): number {
    const tz = timezone || 'Asia/Kolkata';
    const timeStr = new Date().toLocaleTimeString('en-US', {
      timeZone: tz,
      hour12: false,
    });
    const [h, m] = timeStr.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  /** Cancelling a paid appointment must actually put the money back on the
   * radar — mark the payment `Refund Pending` (not `Refunded` outright: no
   * money has actually moved yet, only admin.processRefund() actually calls
   * Cashfree's refund API) and file a refund_requests row linked to the
   * payment so admin has what it needs to process a real refund instead of
   * just flipping a status. */
  public async initiateRefundIfPaid(
    appointment: Appointment & { patientName: string },
  ) {
    const { data: payment } = await this.supabase.admin
      .from('payments')
      .select()
      .eq('appointment_id', appointment.id)
      .eq('status', 'Paid')
      .maybeSingle();

    if (!payment) return;

    // Idempotency check: don't create duplicate refund request if one already exists
    const { data: existingRequest } = await this.supabase.admin
      .from('refund_requests')
      .select('id')
      .eq('payment_id', payment.id)
      .maybeSingle();

    if (existingRequest) return;

    await this.supabase.admin
      .from('payments')
      .update({ status: 'Refund Pending' })
      .eq('id', payment.id);
    await this.supabase.admin.from('refund_requests').insert({
      patient_id: appointment.patient_id,
      patient_name: appointment.patientName,
      payment_id: payment.id,
      amount: payment.amount,
      reason: `Appointment cancelled — ${this.appointmentWhen(appointment)}`,
    });
  }

  /** Shared "ring the other party" notify — works in both directions
   * (doctor calling patient, or patient calling doctor), used by every path
   * that puts a video appointment into `In Progress`: direct Join Call
   * (either side), instant calls, and callNext()'s queue advance (which
   * has its own, differently-worded "It's Your Turn" message but still
   * routes through this for the `calleeRole` tagging). `calleeRole` rides
   * along in `data` so a background push notification's click handler
   * (which has no app state to check) knows which dashboard to deep-link
   * into; `callerAvatarUrl` lets the ring screen (and the OS push
   * notification icon) show the actual caller instead of just initials. */
  private async notifyIncomingCall(
    calleeId: string,
    calleeRole: ProfileRole,
    callerLabel: string,
    appointmentId: string,
    callerAvatarUrl: string | null,
  ) {
    const path =
      calleeRole === ProfileRole.DOCTOR
        ? `/doctor-dashboard/telemedicine?startCall=${appointmentId}`
        : `/patient-dashboard/appointments?joinCall=${appointmentId}`;

    await this.notifications.create(calleeId, {
      type: 'appointment_called',
      title: 'Incoming Video Call',
      message: `${callerLabel} is calling you now.`,
      idempotencyKey: `call_${appointmentId}_${Date.now()}`,
      data: {
        appointmentId,
        calleeRole,
        callerAvatarUrl: callerAvatarUrl || undefined,
        path,
      },
    });
  }

  private typeLabel(type: AppointmentType | string) {
    return String(type) === String(AppointmentType.VIDEO)
      ? 'video consultation'
      : 'clinic visit';
  }

  private withNames(appointments: any[]): Promise<any[]> {
    if (!appointments.length) return Promise.resolve([]);
    return Promise.resolve(
      appointments.map((a) => {
        // If the join hasn't been applied (e.g. from an old cache or non-joined query), fallback gracefully
        const pName = a.patient?.full_name || 'Patient';
        const dName = a.doctor?.full_name || 'Doctor';
        const pAvatar = a.patient?.avatar_url || null;
        const dAvatar = a.doctor?.avatar_url || null;

        const pricingLock = extractPricingLock(a);
        const cleanNotes = stripPricingLockFromNotes(a.notes || a.reason);

        const out = {
          ...a,
          notes: cleanNotes,
          reason: cleanNotes || a.reason,
          fee:
            pricingLock?.patient_payable_amount ??
            a.patient_payable_amount ??
            a.fee ??
            ((a.currency || 'INR') === 'USD' ? 29 : 799),
          base_fee_amount:
            pricingLock?.base_fee_amount ??
            a.base_fee_amount ??
            a.fee ??
            ((a.currency || 'INR') === 'USD' ? 29 : 799),
          base_fee_currency:
            pricingLock?.base_fee_currency ??
            a.base_fee_currency ??
            a.currency ??
            'INR',
          patient_payable_amount:
            pricingLock?.patient_payable_amount ??
            a.patient_payable_amount ??
            a.fee ??
            ((a.currency || 'INR') === 'USD' ? 29 : 799),
          patient_payable_currency:
            pricingLock?.patient_payable_currency ??
            a.patient_payable_currency ??
            a.currency ??
            'INR',
          exchange_rate: pricingLock?.exchange_rate ?? a.exchange_rate ?? 1.0,
          patientName: pName,
          doctorName: dName,
          patientAvatarUrl: pAvatar,
          doctorAvatarUrl: dAvatar,
        };
        delete out.patient;
        delete out.doctor;
        return out;
      }),
    );
  }

  async list(user: AuthUser) {
    const col =
      user.profile.role === ProfileRole.DOCTOR ? 'doctor_id' : 'patient_id';

    // No pagination here (queue/history tabs across both portals expect the
    // full list in memory) — this cap is just a safety bound against an
    // unbounded full scan for very long-tenured accounts.
    const { data: appointments, error } = await this.supabase.admin
      .from('appointments')
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url)',
      )
      .eq(col, user.id)
      .is('deleted_at', null)
      .order('scheduled_date', { ascending: false })
      .limit(1000);

    if (error) {
      this.logger.error(
        `Failed to list appointments for ${user.id}: ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to load appointments. Please retry.',
      );
    }

    return this.withNames(appointments || []);
  }

  async create(user: AuthUser, body: CreateAppointmentDto) {
    if (user.profile.role !== ProfileRole.PATIENT) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
    const { data: doctor, error: doctorError } = await this.supabase.admin
      .from('profiles')
      .select(
        'specialty, kyc_verified, status, timezone, email, full_name, currency, country, consultation_fee',
      )
      .eq('id', body.doctorId)
      .eq('role', ProfileRole.DOCTOR)
      .maybeSingle();
    if (doctorError) {
      this.logger.error(
        `Failed to validate doctor ${body.doctorId} for booking: ${doctorError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to verify doctor booking eligibility. Please retry.',
      );
    }
    // DOCTOR_NOT_FOUND doubles as the message here rather than leaking which
    // doctor IDs exist but aren't verified yet.
    if (!doctor || !doctor.kyc_verified || doctor.status !== 'Active')
      throw new NotFoundException(ERROR_MESSAGES.DOCTOR_NOT_FOUND);

    // Prevent booking if the doctor is on an approved leave on this date (exclude staff leaves)
    const { data: leaves, error: leaveError } = await this.supabase.admin
      .from('leave_requests')
      .select('id')
      .eq('doctor_id', body.doctorId)
      .is('staff_id', null)
      .eq('status', 'Approved')
      .lte('from_date', body.scheduledDate)
      .gte('to_date', body.scheduledDate);
    if (leaveError) {
      this.logger.error(
        `Failed to verify doctor leave for booking: ${leaveError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to verify doctor availability. Please retry.',
      );
    }

    if (leaves && leaves.length > 0) {
      throw new ConflictException(
        'The doctor is on leave on the requested date.',
      );
    }

    // Prevent booking slots that have already expired in the doctor's timezone
    const isPM = body.scheduledTime.toLowerCase().includes('pm');
    const timeMatches = body.scheduledTime.match(/(\d+):(\d+)/);
    if (timeMatches) {
      let hour = parseInt(timeMatches[1], 10);
      const min = parseInt(timeMatches[2], 10);
      if (isPM && hour < 12) hour += 12;
      if (!isPM && hour === 12) hour = 0;

      const scheduledDateTime = new Date(
        `${body.scheduledDate}T${hour.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}:00`,
      );

      // Get the current time in the doctor's timezone, parsed back into a local Date object for direct comparison
      const doctorTz = doctor.timezone || 'Asia/Kolkata';
      const doctorNowStr = new Date().toLocaleString('en-US', {
        timeZone: doctorTz,
        hour12: false,
      });
      const doctorNow = new Date(doctorNowStr);

      // We allow a 15 minute grace period for ongoing bookings
      const fifteenMinsAgo = new Date(doctorNow.getTime() - 15 * 60000);

      if (scheduledDateTime < fifteenMinsAgo) {
        throw new BadRequestException(
          'Cannot book an appointment in the past.',
        );
      }
    }

    // Prevent patient from double-booking themselves across doctors or tabs at the same time
    const { data: patientConflict, error: conflictReadError } =
      await this.supabase.admin
        .from('appointments')
        .select('id')
        .eq('patient_id', user.id)
        .eq('scheduled_date', body.scheduledDate)
        .eq('scheduled_time', body.scheduledTime)
        .not('status', 'in', '("Cancelled","No Show")')
        .is('deleted_at', null)
        .maybeSingle();
    if (conflictReadError) {
      this.logger.error(
        `Failed to check patient booking conflict for ${user.id}: ${conflictReadError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to verify appointment availability. Please retry.',
      );
    }

    if (patientConflict) {
      throw new ConflictException(
        'You already have an appointment scheduled for this date and time.',
      );
    }

    // The unique index (appointments_no_double_booking, migration 0020) is
    // what actually prevents two patients booking the same doctor/date/time
    // under concurrency — the available-slots endpoint filtering is only a
    // UI nicety, not a guarantee, since two requests can race between
    // "fetch available slots" and "book". Postgres error 23505 is that

    // ── 1. Doctor's Base Service Fee & Operating Currency ─────────────
    const doctorCountry = (doctor.country || 'IN').toUpperCase().trim();
    const doctorResolved = resolveCountryCurrency(
      doctor.currency || doctorCountry,
    );
    const doctorCurrency = doctorResolved.currency;
    let doctorBaseFee = Number(doctor.consultation_fee || 0);
    if (doctorBaseFee <= 0) {
      doctorBaseFee = doctorCurrency === 'INR' ? 799 : 29;
    }

    // ── 2. Patient's Payment Currency (Primary rule: India -> INR, others -> USD) ──
    const patientCountry = (body.country || user.profile?.country || 'IN')
      .toUpperCase()
      .trim();
    const patientResolved = resolveCountryCurrency(patientCountry);
    const patientCurrency = patientResolved.currency;

    // ── 3. Transaction-Level FX Conversion & Rounding ─────────────
    let exchangeRate = 1.0;
    let rateSource = 'healnari_treasury_matrix_v1';
    let rateTimestamp = new Date().toISOString();
    let patientPayableAmount = doctorBaseFee;

    if (doctorCurrency !== patientCurrency) {
      const quote = this.fxRateService.getExchangeRate(
        doctorCurrency,
        patientCurrency,
      );
      exchangeRate = quote.rate;
      rateSource = quote.source;
      rateTimestamp = quote.timestamp;
      patientPayableAmount = this.fxRateService.roundAmount(
        doctorBaseFee * exchangeRate,
        patientCurrency,
      );
    } else {
      patientPayableAmount = this.fxRateService.roundAmount(
        doctorBaseFee,
        patientCurrency,
      );
    }

    const pricingLock: AppointmentPricingLock = {
      base_fee_amount: doctorBaseFee,
      base_fee_currency: doctorCurrency,
      patient_payable_amount: patientPayableAmount,
      patient_payable_currency: patientCurrency,
      exchange_rate: exchangeRate,
      exchange_rate_source: rateSource,
      exchange_rate_timestamp: rateTimestamp,
    };

    const intakeLines = [
      body.lastPeriodDate ? `LMP: ${body.lastPeriodDate}` : null,
      body.pregnancyStatus
        ? `Pregnancy/Lactation: ${body.pregnancyStatus}`
        : null,
      body.knownAllergies ? `Allergies: ${body.knownAllergies}` : null,
    ].filter(Boolean);
    const enrichedReason =
      intakeLines.length > 0
        ? [body.reason?.trim(), `[Pre-Visit Intake] ${intakeLines.join(' | ')}`]
            .filter(Boolean)
            .join('\n')
        : body.reason;

    if (body.knownAllergies?.trim()) {
      const parsedAllergies = body.knownAllergies
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parsedAllergies.length > 0) {
        try {
          const { data: rec } = await this.supabase.admin
            .from('patient_records')
            .select('id, allergies')
            .eq('patient_id', user.id)
            .is('deleted_at', null)
            .order('updated_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          if (rec?.id) {
            const existing = Array.isArray(rec.allergies) ? rec.allergies : [];
            const merged = Array.from(
              new Set([...existing, ...parsedAllergies]),
            );
            await this.supabase.admin
              .from('patient_records')
              .update({ allergies: merged })
              .eq('id', rec.id);
          }
        } catch (err: any) {
          this.logger.warn(
            `Unable to sync booking intake allergies for ${user.id}: ${err?.message || err}`,
          );
        }
      }
    }

    const notesWithLock = embedPricingLock(enrichedReason, pricingLock);

    const { data: saved, error: insertError } = await this.supabase.admin
      .from('appointments')
      .insert({
        patient_id: user.id,
        doctor_id: body.doctorId,
        specialty: body.specialty || doctor.specialty,
        type: body.type,
        scheduled_date: body.scheduledDate,
        scheduled_time: body.scheduledTime,
        reason: enrichedReason,
        notes: notesWithLock,
        status: AppointmentStatus.REQUESTED,
        country: patientResolved.country,
        currency: patientCurrency,
        fee: patientPayableAmount,
        base_fee_amount: doctorBaseFee,
        base_fee_currency: doctorCurrency,
        patient_payable_amount: patientPayableAmount,
        patient_payable_currency: patientCurrency,
        exchange_rate: exchangeRate,
        exchange_rate_source: rateSource,
        exchange_rate_timestamp: rateTimestamp,
      })
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url)',
      )
      .maybeSingle();

    if (insertError) {
      if (insertError.code === '23505')
        throw new ConflictException(ERROR_MESSAGES.APPOINTMENT_CONFLICT);
      throw insertError;
    }

    if (!saved) {
      throw new InternalServerErrorException(
        'Failed to save appointment record',
      );
    }

    const [withNames] = await this.withNames([saved]);

    await this.notifications.create(body.doctorId, {
      type: 'appointment_requested',
      title: 'New Consultation Request',
      message: `${withNames.patientName} has requested a ${this.typeLabel(withNames.type)} for ${this.appointmentWhen(withNames)}. Please review the request and respond.`,
      data: {
        appointmentId: withNames.id,
        path: '/doctor-dashboard/appointments',
      },
    });

    // Notify doctor via email
    if (doctor?.email) {
      this.email
        .sendTemplateEmail({
          templateKey: 'appointment_requested',
          to: doctor.email,
          variables: {
            patientName: withNames.patientName,
            doctorName: doctor.full_name || 'Doctor',
            when: this.appointmentWhen(withNames),
            label: this.typeLabel(withNames.type),
            reason: withNames.reason || 'None provided',
            dashboardUrl: this.email.getUrl('/doctor-dashboard/appointments'),
          },
          entityType: 'appointment',
          entityId: withNames.id,
          event: 'appointment_requested',
        })
        .catch(() => {});
    }

    const { data: patientProfile } = await this.supabase.admin
      .from('profiles')
      .select('email')
      .eq('id', user.id)
      .maybeSingle();

    if (patientProfile?.email) {
      this.email
        .sendTemplateEmail({
          templateKey: 'appointment_requested_patient',
          to: patientProfile.email,
          variables: {
            patientName: withNames.patientName,
            doctorName: withNames.doctorName,
            when: this.appointmentWhen(withNames),
            dashboardUrl: this.email.getUrl('/patient-dashboard/appointments'),
          },
          entityType: 'appointment',
          entityId: withNames.id,
          event: 'appointment_requested_patient',
        })
        .catch(() => {});
    }

    return withNames;
  }

  /** Atomically reschedules an appointment to a new date/time.
   * The DB unique index (appointments_no_double_booking) prevents two
   * appointments from landing on the same doctor/date/time — if the new
   * slot is already taken, Postgres returns 23505 and we translate that
   * to a clean conflict message, exactly like create() does. */
  async reschedule(
    user: AuthUser,
    id: string,
    body: { newDate: string; newTime: string; reason?: string },
  ) {
    const { data: appointment } = await this.supabase.admin
      .from('appointments')
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url)',
      )
      .is('deleted_at', null)
      .eq('id', id)
      .maybeSingle();

    if (!appointment)
      throw new NotFoundException(ERROR_MESSAGES.APPOINTMENT_NOT_FOUND);

    // Authorization: only the patient or doctor on this appointment
    if (
      appointment.patient_id !== user.id &&
      appointment.doctor_id !== user.id
    ) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    // Only reschedulable statuses
    const reschedulableStatuses = [
      AppointmentStatus.REQUESTED,
      AppointmentStatus.APPROVED,
      AppointmentStatus.UPCOMING,
    ];
    if (!reschedulableStatuses.includes(appointment.status)) {
      throw new BadRequestException(
        `Cannot reschedule an appointment that is ${appointment.status.toLowerCase()}. Only pending, approved, or upcoming appointments can be rescheduled.`,
      );
    }

    // Validate the new date is not in the past
    const { data: doctor } = await this.supabase.admin
      .from('profiles')
      .select('timezone')
      .eq('id', appointment.doctor_id)
      .maybeSingle();
    const doctorTz = doctor?.timezone || 'Asia/Kolkata';
    const doctorNowStr = new Date().toLocaleString('en-US', {
      timeZone: doctorTz,
      hour12: false,
    });
    const doctorNow = new Date(doctorNowStr);

    const isPM = body.newTime.toLowerCase().includes('pm');
    const timeMatches = body.newTime.match(/(\d+):(\d+)/);
    if (timeMatches) {
      let hour = parseInt(timeMatches[1], 10);
      const min = parseInt(timeMatches[2], 10);
      if (isPM && hour < 12) hour += 12;
      if (!isPM && hour === 12) hour = 0;
      const newDateTime = new Date(
        `${body.newDate}T${hour.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}:00`,
      );
      if (newDateTime < doctorNow) {
        throw new BadRequestException(
          'Cannot reschedule to a time in the past.',
        );
      }
    }

    // 8-hour cutoff validation for patients
    if (user.id === appointment.patient_id) {
      const isOldPM = appointment.scheduled_time.toLowerCase().includes('pm');
      const oldTimeMatches = appointment.scheduled_time.match(/(\d+):(\d+)/);
      if (oldTimeMatches) {
        let oldHour = parseInt(oldTimeMatches[1], 10);
        const oldMin = parseInt(oldTimeMatches[2], 10);
        if (isOldPM && oldHour < 12) oldHour += 12;
        if (!isOldPM && oldHour === 12) oldHour = 0;
        const oldDateTime = new Date(
          `${appointment.scheduled_date}T${oldHour.toString().padStart(2, '0')}:${oldMin.toString().padStart(2, '0')}:00`,
        );

        const hoursUntilAppointment =
          (oldDateTime.getTime() - doctorNow.getTime()) / (1000 * 60 * 60);
        if (hoursUntilAppointment < 8) {
          throw new BadRequestException(
            'Appointments must be rescheduled at least 8 hours in advance.',
          );
        }
      }
    }

    // Check doctor leave on new date (exclude staff leaves)
    const { data: leaves } = await this.supabase.admin
      .from('leave_requests')
      .select('id')
      .eq('doctor_id', appointment.doctor_id)
      .is('staff_id', null)
      .eq('status', 'Approved')
      .lte('from_date', body.newDate)
      .gte('to_date', body.newDate);

    if (leaves && leaves.length > 0) {
      throw new ConflictException(
        'The doctor is on leave on the requested date.',
      );
    }

    // Atomic update — old slot is released, new slot is claimed in one UPDATE.
    // The unique index prevents the new slot from conflicting.
    const { data: updated, error: updateError } = await this.supabase.admin
      .from('appointments')
      .update({
        scheduled_date: body.newDate,
        scheduled_time: body.newTime,
        rescheduled_from_date: appointment.scheduled_date,
        rescheduled_from_time: appointment.scheduled_time,
        rescheduled_at: new Date().toISOString(),
        rescheduled_by: user.id,
        reschedule_reason: body.reason || null,
      })
      .eq('id', id)
      .eq('status', appointment.status)
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url, email), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url, email)',
      )
      .maybeSingle();

    if (updateError) {
      if (updateError.code === '23505') {
        throw new ConflictException({
          message: ERROR_MESSAGES.APPOINTMENT_CONFLICT,
          errorCode: ERROR_CODES.APPOINTMENT_SLOT_UNAVAILABLE,
        });
      }
      this.logger.error(
        `Database error during appointment reschedule (${id}): ${updateError.message}`,
        updateError,
      );
      throw new InternalServerErrorException({
        message: 'Unable to reschedule appointment. Please try again later.',
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
      });
    }

    const isDoctorActing = user.id === appointment.doctor_id;
    const recipientEmail = isDoctorActing
      ? updated.patient?.email
      : updated.doctor?.email;

    const [withNames] = await this.withNames([updated]);
    const oldWhen = `${appointment.scheduled_date} at ${appointment.scheduled_time}`;
    const newWhen = this.appointmentWhen(withNames);

    // Notify the other party
    const recipientId = isDoctorActing
      ? appointment.patient_id
      : appointment.doctor_id;
    const actorLabel = isDoctorActing
      ? `Dr. ${withNames.doctorName}`
      : withNames.patientName;
    await this.notifications.create(recipientId, {
      type: 'appointment_rescheduled',
      title: 'Consultation Rescheduled',
      message: `${actorLabel} has rescheduled the ${this.typeLabel(withNames.type)} from ${oldWhen} to ${newWhen}.`,
      data: {
        appointmentId: withNames.id,
        path: isDoctorActing
          ? '/patient-dashboard/appointments'
          : '/doctor-dashboard/appointments',
      },
    });

    // Send database-driven reschedule email
    if (recipientEmail) {
      this.email
        .sendTemplateEmail({
          templateKey: 'appointment_rescheduled',
          to: recipientEmail,
          variables: {
            patientName: withNames.patientName,
            doctorName: withNames.doctorName,
            oldWhen,
            newWhen,
            label: this.typeLabel(withNames.type),
            dashboardUrl: isDoctorActing
              ? this.email.getUrl('/patient-dashboard/appointments')
              : this.email.getUrl('/doctor-dashboard/appointments'),
          },
          entityType: 'appointment',
          entityId: withNames.id,
          event: 'appointment_rescheduled',
        })
        .catch(() => {});
    }

    return withNames;
  }

  async updateStatus(
    user: AuthUser,
    id: string,
    status: AppointmentStatus,
    cancellationReason?: string,
  ) {
    const { data: appointment } = await this.supabase.admin
      .from('appointments')
      .select()
      .is('deleted_at', null)
      .eq('id', id)
      .maybeSingle();
    if (!appointment)
      throw new NotFoundException(ERROR_MESSAGES.APPOINTMENT_NOT_FOUND);

    if (
      appointment.patient_id !== user.id &&
      appointment.doctor_id !== user.id
    ) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    if (appointment.status === status) {
      return (await this.withNames([appointment]))[0];
    }

    // Terminal states cannot be changed
    if (
      appointment.status === AppointmentStatus.DONE ||
      appointment.status === AppointmentStatus.CANCELLED ||
      appointment.status === AppointmentStatus.NO_SHOW
    ) {
      throw new BadRequestException({
        message: `Cannot change status of an appointment that is already ${appointment.status.toLowerCase()}.`,
        errorCode:
          appointment.status === AppointmentStatus.DONE
            ? ERROR_CODES.APPOINTMENT_ALREADY_COMPLETED
            : ERROR_CODES.APPOINTMENT_ALREADY_CANCELLED,
      });
    }

    const isDoctor =
      user.id === appointment.doctor_id ||
      user.profile.role === ProfileRole.DOCTOR;
    const isPatient = user.id === appointment.patient_id && !isDoctor;

    // Keep the lifecycle closed: role checks below must not accidentally let
    // callers move an appointment to a state that has no valid predecessor.
    const patientTransitions: Partial<
      Record<AppointmentStatus, AppointmentStatus[]>
    > = {
      [AppointmentStatus.CANCELLED]: [
        AppointmentStatus.REQUESTED,
        AppointmentStatus.APPROVED,
        AppointmentStatus.HOLD,
        AppointmentStatus.UPCOMING,
        AppointmentStatus.WAITING,
      ],
      [AppointmentStatus.WAITING]: [AppointmentStatus.UPCOMING],
    };
    const doctorTransitions: Partial<
      Record<AppointmentStatus, AppointmentStatus[]>
    > = {
      [AppointmentStatus.APPROVED]: [
        AppointmentStatus.REQUESTED,
        AppointmentStatus.HOLD,
      ],
      [AppointmentStatus.UPCOMING]: [
        AppointmentStatus.REQUESTED,
        AppointmentStatus.APPROVED,
        AppointmentStatus.HOLD,
      ],
      [AppointmentStatus.IN_PROGRESS]: [
        AppointmentStatus.UPCOMING,
        AppointmentStatus.WAITING,
      ],
      [AppointmentStatus.DONE]: [AppointmentStatus.IN_PROGRESS],
      [AppointmentStatus.NO_SHOW]: [
        AppointmentStatus.UPCOMING,
        AppointmentStatus.WAITING,
      ],
      [AppointmentStatus.CANCELLED]: [
        AppointmentStatus.REQUESTED,
        AppointmentStatus.APPROVED,
        AppointmentStatus.HOLD,
        AppointmentStatus.UPCOMING,
        AppointmentStatus.WAITING,
      ],
    };
    const allowedFrom = isPatient
      ? patientTransitions[status]
      : isDoctor
        ? doctorTransitions[status]
        : undefined;
    if (!allowedFrom?.includes(appointment.status)) {
      if (isPatient && status === AppointmentStatus.APPROVED) {
        throw new ForbiddenException(
          'Patients cannot approve appointment requests.',
        );
      }
      if (
        isPatient &&
        (status === AppointmentStatus.DONE ||
          status === AppointmentStatus.NO_SHOW)
      ) {
        throw new ForbiddenException(
          'Only doctors can complete or mark appointments as no-show.',
        );
      }
      if (isDoctor && status === AppointmentStatus.APPROVED) {
        throw new BadRequestException(
          `Cannot approve an appointment that is already ${appointment.status.toLowerCase()}.`,
        );
      }
      throw new BadRequestException(
        `Cannot change appointment from ${appointment.status} to ${status}.`,
      );
    }

    // Build the update payload — add cancellation tracking when relevant
    const updatePayload: Record<string, any> = { status };

    // ── Strict Role-Based State Machine Validation ───────────────────
    if (isPatient) {
      if (status === AppointmentStatus.APPROVED) {
        throw new ForbiddenException(
          'Patients cannot approve appointment requests.',
        );
      }
      if (
        status === AppointmentStatus.DONE ||
        status === AppointmentStatus.NO_SHOW
      ) {
        throw new ForbiddenException(
          'Only doctors can complete or mark appointments as no-show.',
        );
      }
      if (status === AppointmentStatus.IN_PROGRESS) {
        throw new ForbiddenException(
          'Only doctors can initiate a live consultation.',
        );
      }
      if (status === AppointmentStatus.UPCOMING) {
        throw new ForbiddenException(
          'Appointments can only be confirmed via verified payment settlement.',
        );
      }
      if (status === AppointmentStatus.WAITING) {
        if (appointment.status !== AppointmentStatus.UPCOMING) {
          throw new BadRequestException(
            'Cannot enter waiting room for an appointment that is not confirmed.',
          );
        }
        if (!appointment.payment_id) {
          const { data: payment } = await this.supabase.admin
            .from('payments')
            .select('id')
            .eq('appointment_id', id)
            .eq('status', 'Paid')
            .maybeSingle();
          if (!payment) {
            throw new BadRequestException(
              'Cannot enter waiting room: consultation payment has not been confirmed.',
            );
          }
          updatePayload.payment_id = payment.id;
        }
      }
      if (status === AppointmentStatus.CANCELLED) {
        if (appointment.status === AppointmentStatus.IN_PROGRESS) {
          throw new BadRequestException(
            'Cannot cancel a consultation that has already started.',
          );
        }
        // 8-hour cutoff validation for patients canceling
        const { data: doctor } = await this.supabase.admin
          .from('profiles')
          .select('timezone')
          .eq('id', appointment.doctor_id)
          .maybeSingle();
        const doctorTz = doctor?.timezone || 'Asia/Kolkata';
        const doctorNowStr = new Date().toLocaleString('en-US', {
          timeZone: doctorTz,
          hour12: false,
        });
        const doctorNow = new Date(doctorNowStr);

        const isOldPM = appointment.scheduled_time.toLowerCase().includes('pm');
        const oldTimeMatches = appointment.scheduled_time.match(/(\d+):(\d+)/);
        if (oldTimeMatches) {
          let oldHour = parseInt(oldTimeMatches[1], 10);
          const oldMin = parseInt(oldTimeMatches[2], 10);
          if (isOldPM && oldHour < 12) oldHour += 12;
          if (!isOldPM && oldHour === 12) oldHour = 0;
          const oldDateTime = new Date(
            `${appointment.scheduled_date}T${oldHour.toString().padStart(2, '0')}:${oldMin.toString().padStart(2, '0')}:00`,
          );

          const hoursUntilAppointment =
            (oldDateTime.getTime() - doctorNow.getTime()) / (1000 * 60 * 60);
          if (hoursUntilAppointment < 8) {
            throw new BadRequestException(
              'Appointments must be cancelled at least 8 hours in advance.',
            );
          }
        }
      }
    }

    if (isDoctor) {
      if (status === AppointmentStatus.APPROVED) {
        if (
          appointment.status !== AppointmentStatus.REQUESTED &&
          appointment.status !== AppointmentStatus.HOLD
        ) {
          throw new BadRequestException(
            `Cannot approve an appointment that is already ${appointment.status.toLowerCase()}.`,
          );
        }
      }
      if (status === AppointmentStatus.UPCOMING) {
        const { data: payment } = await this.supabase.admin
          .from('payments')
          .select('id')
          .eq('appointment_id', id)
          .eq('status', 'Paid')
          .maybeSingle();

        if (!payment) {
          throw new BadRequestException(
            'Appointment cannot be confirmed without a successful payment.',
          );
        }
        updatePayload.payment_id = payment.id;
      }
      if (status === AppointmentStatus.IN_PROGRESS) {
        if (
          appointment.status !== AppointmentStatus.UPCOMING &&
          appointment.status !== AppointmentStatus.WAITING &&
          appointment.status !== AppointmentStatus.IN_PROGRESS
        ) {
          throw new BadRequestException(
            'Cannot start a call for an appointment that is not confirmed or waiting.',
          );
        }
        if (!appointment.payment_id) {
          const { data: payment } = await this.supabase.admin
            .from('payments')
            .select('id')
            .eq('appointment_id', id)
            .eq('status', 'Paid')
            .maybeSingle();
          if (!payment) {
            throw new BadRequestException(
              'Cannot start consultation: consultation payment has not been completed.',
            );
          }
          updatePayload.payment_id = payment.id;
        }
      }
      // Completion is only valid after a consultation has actually started.
    }

    if (status === AppointmentStatus.IN_PROGRESS && !appointment.started_at) {
      updatePayload.started_at = new Date().toISOString();
    }

    if (status === AppointmentStatus.DONE) {
      const now = new Date().toISOString();
      updatePayload.ended_at = now;
      if (appointment.started_at) {
        const startMs = new Date(appointment.started_at).getTime();
        const endMs = new Date(now).getTime();
        updatePayload.consultation_duration_seconds = Math.max(
          0,
          Math.floor((endMs - startMs) / 1000),
        );
      }
    }

    if (status === AppointmentStatus.CANCELLED) {
      updatePayload.cancelled_by = user.id;
      updatePayload.cancelled_at = new Date().toISOString();
      if (cancellationReason)
        updatePayload.cancellation_reason = cancellationReason;
    }

    const { data: saved, error: updateError } = await this.supabase.admin
      .from('appointments')
      .update(updatePayload)
      .eq('id', id)
      .eq('status', appointment.status)
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url)',
      )
      .is('deleted_at', null)
      .maybeSingle();

    if (updateError) {
      this.logger.error(
        `Status update DB error (${id}): ${updateError.message}`,
        updateError,
      );
      throw new InternalServerErrorException(
        'Failed to update appointment status. Please try again.',
      );
    }
    if (!saved) {
      // Row was concurrently deleted or soft-deleted between our initial select
      // and the update — treat as not-found rather than crashing withNames([null]).
      throw new NotFoundException(ERROR_MESSAGES.APPOINTMENT_NOT_FOUND);
    }
    const [withNames] = await this.withNames([saved]);

    // Synchronize consultation_requests table if one exists for this patient and doctor
    if (status === AppointmentStatus.APPROVED) {
      await this.supabase.admin
        .from('consultation_requests')
        .update({ status: 'Converted', patient_id: appointment.patient_id })
        .eq('doctor_id', appointment.doctor_id)
        .eq('patient_id', appointment.patient_id)
        .eq('status', 'New');
    } else if (status === AppointmentStatus.CANCELLED) {
      await this.supabase.admin
        .from('consultation_requests')
        .update({ status: 'Closed' })
        .eq('doctor_id', appointment.doctor_id)
        .eq('patient_id', appointment.patient_id)
        .eq('status', 'New');
    }

    await this.notifyStatusChange(user, withNames, appointment.status);

    return withNames;
  }

  /**
   * Idempotently confirms an appointment after a successful payment.
   * If the appointment is still in REQUESTED status, moves it to UPCOMING.
   */
  public async confirmPaidAppointment(id: string) {
    const { data: appointment } = await this.supabase.admin
      .from('appointments')
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url)',
      )
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!appointment) return null;

    if (
      appointment.status === AppointmentStatus.REQUESTED ||
      appointment.status === AppointmentStatus.APPROVED ||
      appointment.status === 'HOLD'
    ) {
      const { data: updated } = await this.supabase.admin
        .from('appointments')
        .update({ status: AppointmentStatus.UPCOMING })
        .in('status', [
          AppointmentStatus.REQUESTED,
          AppointmentStatus.APPROVED,
          'HOLD',
        ])
        .eq('id', id)
        .select(
          '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url, email), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url)',
        )
        .maybeSingle();

      if (!updated) return null;

      const [withNames] = await this.withNames([updated]);

      // Notify the doctor that a paid appointment was confirmed
      await this.notifications.create(appointment.doctor_id, {
        type: 'appointment_confirmed',
        title: 'Consultation Confirmed',
        message: `${withNames.patientName} has confirmed and paid for their ${this.typeLabel(withNames.type)} on ${this.appointmentWhen(withNames)}.`,
        data: {
          appointmentId: withNames.id,
          path: '/doctor-dashboard/appointments',
        },
      });

      // Notify patient
      if (updated.patient?.email) {
        this.email
          .sendTemplateEmail({
            templateKey: 'appointment_confirmed',
            to: updated.patient.email,
            variables: {
              patientName: withNames.patientName,
              doctorName: withNames.doctorName,
              when: this.appointmentWhen(withNames),
              label: this.typeLabel(withNames.type),
              dashboardUrl: this.email.getUrl(
                '/patient-dashboard/appointments',
              ),
            },
            entityType: 'appointment',
            entityId: withNames.id,
            event: 'appointment_confirmed',
          })
          .catch(() => {});
      }

      return withNames;
    }

    return (await this.withNames([appointment]))[0];
  }

  /** Declining an incoming call must end it on the caller's side too — like
   * hanging up a real phone call, not leaving them staring at a "ringing"
   * screen that never resolves. Reverts an In-Progress call back to Waiting
   * (not Cancelled/Done — declining one call attempt isn't the same as
   * cancelling the whole appointment) and notifies whoever was calling. */
  async declineCall(user: AuthUser, id: string) {
    const { data: appointment } = await this.supabase.admin
      .from('appointments')
      .select()
      .is('deleted_at', null)
      .eq('id', id)
      .maybeSingle();
    if (!appointment)
      throw new NotFoundException(ERROR_MESSAGES.APPOINTMENT_NOT_FOUND);
    if (
      appointment.patient_id !== user.id &&
      appointment.doctor_id !== user.id
    ) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    const isDoctorDeclining = user.id === appointment.doctor_id;
    const callerId = isDoctorDeclining
      ? appointment.patient_id
      : appointment.doctor_id;
    const callerRole = isDoctorDeclining
      ? ProfileRole.PATIENT
      : ProfileRole.DOCTOR;

    if (appointment.status === AppointmentStatus.IN_PROGRESS) {
      await this.supabase.admin
        .from('appointments')
        .update({ status: AppointmentStatus.WAITING })
        .eq('id', id);
    }

    await this.notifications.create(callerId, {
      type: 'call_cancelled',
      title: 'Consultation Call Declined',
      message: `${isDoctorDeclining ? 'The doctor' : 'The patient'} is unavailable to connect right now. You can retry in a moment.`,
      data: { appointmentId: id, calleeRole: callerRole },
    });

    const { data: saved } = await this.supabase.admin
      .from('appointments')
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url)',
      )
      .is('deleted_at', null)
      .eq('id', id)
      .maybeSingle();
    const [withNames] = await this.withNames([saved]);
    return withNames;
  }

  private async notifyStatusChange(
    actor: AuthUser,
    appointment: Appointment & {
      patientName: string;
      doctorName: string;
      patientAvatarUrl: string | null;
      doctorAvatarUrl: string | null;
    },
    previousStatus: AppointmentStatus,
  ) {
    const isDoctorActing = actor.id === appointment.doctor_id;
    const when = this.appointmentWhen(appointment);
    const label = this.typeLabel(appointment.type);

    if (isDoctorActing && appointment.status === AppointmentStatus.APPROVED) {
      await this.notifications.create(appointment.patient_id, {
        type: 'appointment_approved',
        title: 'Payment Required to Confirm',
        message: `Dr. ${appointment.doctorName} has accepted your ${label} for ${when}. Please complete payment to confirm your booking.`,
        data: {
          appointmentId: appointment.id,
          path: '/patient-dashboard/appointments?tab=action_required',
        },
      });

      // Send approval/payment request email (+ non-PHI WhatsApp link) to patient
      const { data: patientProfile } = await this.supabase.admin
        .from('profiles')
        .select('email, phone, full_name')
        .eq('id', appointment.patient_id)
        .maybeSingle();
      if (this.whatsapp?.isReady && patientProfile?.phone) {
        const payUrl = this.email.getUrl(
          '/patient-dashboard/appointments?tab=action_required',
        );
        const aptAny = appointment as any;
        const feeLabel =
          aptAny.fee != null
            ? `${aptAny.currency || 'INR'} ${aptAny.fee}`
            : 'your consultation fee';
        void this.whatsapp
          .sendPaymentLink({
            phone: patientProfile.phone,
            patientName: patientProfile.full_name || 'Patient',
            doctorName: appointment.doctorName || 'Your doctor',
            amountLabel: feeLabel,
            paymentUrl: payUrl,
          })
          .catch(() => {});
      }
      if (patientProfile?.email) {
        this.email
          .sendTemplateEmail({
            templateKey: 'appointment_approved',
            to: patientProfile.email,
            variables: {
              patientName: patientProfile.full_name || 'Patient',
              doctorName: appointment.doctorName,
              when,
              label,
              dashboardUrl: this.email.getUrl(
                '/patient-dashboard/appointments?tab=action_required',
              ),
              paymentUrl: this.email.getUrl(
                '/patient-dashboard/appointments?tab=action_required',
              ),
            },
            entityType: 'appointment',
            entityId: appointment.id,
            event: 'appointment_approved',
          })
          .catch(() => {});
      }
    } else if (
      isDoctorActing &&
      appointment.status === AppointmentStatus.UPCOMING
    ) {
      // Manual confirmation by doctor (without payment webhook)
      await this.notifications.create(appointment.patient_id, {
        type: 'appointment_confirmed',
        title: 'Consultation Confirmed',
        message: `Your ${label} with Dr. ${appointment.doctorName} is confirmed for ${when}.`,
        data: {
          appointmentId: appointment.id,
          path: '/patient-dashboard/appointments?tab=upcoming',
        },
      });

      const { data: patientProfile } = await this.supabase.admin
        .from('profiles')
        .select('email, full_name')
        .eq('id', appointment.patient_id)
        .maybeSingle();

      if (patientProfile?.email) {
        this.email
          .sendTemplateEmail({
            templateKey: 'appointment_confirmed',
            to: patientProfile.email,
            variables: {
              patientName: patientProfile.full_name || 'Patient',
              doctorName: appointment.doctorName,
              when,
              label,
              dashboardUrl: this.email.getUrl(
                '/patient-dashboard/appointments?tab=upcoming',
              ),
            },
            entityType: 'appointment',
            entityId: appointment.id,
            event: 'appointment_confirmed',
          })
          .catch(() => {});
      }
    } else if (
      isDoctorActing &&
      appointment.status === AppointmentStatus.CANCELLED
    ) {
      await this.notifications.create(appointment.patient_id, {
        type: 'appointment_cancelled',
        title: 'Consultation Cancelled',
        message: `Your ${label} with Dr. ${appointment.doctorName} scheduled for ${when} was cancelled by the doctor. Any advance payment will be refunded to your original payment method.`,
        data: {
          appointmentId: appointment.id,
          path: '/patient-dashboard/appointments?tab=past',
        },
      });
      await this.initiateRefundIfPaid(appointment);

      const { data: patientProfile } = await this.supabase.admin
        .from('profiles')
        .select('email, full_name')
        .eq('id', appointment.patient_id)
        .maybeSingle();
      if (patientProfile?.email) {
        this.email
          .sendTemplateEmail({
            templateKey: 'appointment_cancelled',
            to: patientProfile.email,
            variables: {
              patientName: patientProfile.full_name || 'Patient',
              doctorName: appointment.doctorName,
              when,
              label,
              cancellationReason:
                'Cancelled by specialist due to schedule adjustment.',
              dashboardUrl: this.email.getUrl(
                '/patient-dashboard/appointments?tab=past',
              ),
            },
            entityType: 'appointment',
            entityId: appointment.id,
            event: 'appointment_cancelled',
          })
          .catch(() => {});
      }
    } else if (
      !isDoctorActing &&
      appointment.status === AppointmentStatus.CANCELLED
    ) {
      await this.notifications.create(appointment.doctor_id, {
        type: 'appointment_cancelled',
        title: 'Consultation Cancelled',
        message: `${appointment.patientName} cancelled their ${label} scheduled for ${when}.`,
        data: {
          appointmentId: appointment.id,
          path: '/doctor-dashboard/appointments',
        },
      });
      await this.initiateRefundIfPaid(appointment);

      const [{ data: patientProfile }, { data: doctorProfile }] =
        await Promise.all([
          this.supabase.admin
            .from('profiles')
            .select('email, full_name')
            .eq('id', appointment.patient_id)
            .maybeSingle(),
          this.supabase.admin
            .from('profiles')
            .select('email, full_name')
            .eq('id', appointment.doctor_id)
            .maybeSingle(),
        ]);

      if (patientProfile?.email) {
        this.email
          .sendTemplateEmail({
            templateKey: 'appointment_cancelled',
            to: patientProfile.email,
            variables: {
              patientName: patientProfile.full_name || 'Patient',
              doctorName: appointment.doctorName,
              when,
              label,
              cancellationReason: 'Cancelled by patient.',
              dashboardUrl: this.email.getUrl(
                '/patient-dashboard/appointments?tab=past',
              ),
            },
            entityType: 'appointment',
            entityId: appointment.id,
            event: 'appointment_cancelled',
          })
          .catch(() => {});
      }

      if (doctorProfile?.email) {
        this.email
          .sendTemplateEmail({
            templateKey: 'appointment_cancelled_doctor',
            to: doctorProfile.email,
            variables: {
              patientName: appointment.patientName,
              doctorName: doctorProfile.full_name || 'Doctor',
              when,
              label,
              cancellationReason: 'Cancelled by patient.',
              dashboardUrl: this.email.getUrl('/doctor-dashboard/appointments'),
            },
            entityType: 'appointment',
            entityId: appointment.id,
            event: 'appointment_cancelled_doctor',
          })
          .catch(() => {});
      }
    } else if (
      isDoctorActing &&
      appointment.status === AppointmentStatus.DONE &&
      previousStatus !== AppointmentStatus.DONE
    ) {
      const { data: patientProfile } = await this.supabase.admin
        .from('profiles')
        .select('email, full_name')
        .eq('id', appointment.patient_id)
        .maybeSingle();
      if (patientProfile?.email) {
        this.email
          .sendTemplateEmail({
            templateKey: 'appointment_completed_followup',
            to: patientProfile.email,
            variables: {
              patientName: patientProfile.full_name || 'Patient',
              doctorName: appointment.doctorName,
              dashboardUrl: this.email.getUrl(
                '/patient-dashboard/appointments',
              ),
            },
            entityType: 'appointment',
            entityId: appointment.id,
            event: 'appointment_completed_followup',
          })
          .catch(() => {});
      }
    } else if (
      appointment.status === AppointmentStatus.WAITING &&
      previousStatus !== AppointmentStatus.WAITING &&
      appointment.type === AppointmentType.VIDEO
    ) {
      // Patient entered the waiting room lobby — alert the doctor
      await this.notifications.create(appointment.doctor_id, {
        type: 'patient_waiting',
        title: 'Patient Ready in Lobby',
        message: `${appointment.patientName} is ready in the video consultation lobby.`,
        idempotencyKey: `patient_waiting_${appointment.id}`,
        data: {
          appointmentId: appointment.id,
          calleeRole: ProfileRole.DOCTOR,
          callerAvatarUrl: appointment.patientAvatarUrl || undefined,
          path: `/doctor-dashboard/telemedicine?startCall=${appointment.id}`,
        },
      });
    } else if (
      appointment.status === AppointmentStatus.IN_PROGRESS &&
      previousStatus !== AppointmentStatus.IN_PROGRESS &&
      appointment.type === AppointmentType.VIDEO
    ) {
      // A video consult just started (direct "Join Call" from either side,
      // or an instant call) — ring whichever party didn't start it.
      // Guarded on the actual transition (not just "status happens to be
      // In Progress") so joining a call the other side already started
      // doesn't re-ring them a second time.
      if (isDoctorActing) {
        await this.notifyIncomingCall(
          appointment.patient_id,
          ProfileRole.PATIENT,
          `Dr. ${appointment.doctorName}`,
          appointment.id,
          appointment.doctorAvatarUrl,
        );
      } else {
        await this.notifyIncomingCall(
          appointment.doctor_id,
          ProfileRole.DOCTOR,
          appointment.patientName,
          appointment.id,
          appointment.patientAvatarUrl,
        );
      }
    } else if (
      isDoctorActing &&
      previousStatus === AppointmentStatus.IN_PROGRESS &&
      appointment.type === AppointmentType.VIDEO &&
      (appointment.status === AppointmentStatus.DONE ||
        appointment.status === AppointmentStatus.CANCELLED)
    ) {
      // Doctor ended/cancelled a call that was ringing or in progress — let
      // the patient's ring screen (if still showing) dismiss itself.
      await this.notifications.create(appointment.patient_id, {
        type: 'call_cancelled',
        title: 'Consultation Concluded',
        message: 'The consultation call with your doctor has ended.',
        data: {
          appointmentId: appointment.id,
          calleeRole: ProfileRole.PATIENT,
          path: '/patient-dashboard/appointments',
        },
      });
    }
  }

  /** Doctor starts an ad-hoc video call with one of their patients right
   * now — no pre-booked slot. Creates the appointment already `In Progress`
   * and rings the patient exactly like a direct "Join Call" would. */
  async startInstantCall(user: AuthUser, patientId: string) {
    if (user.profile.role !== ProfileRole.DOCTOR)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data: patient } = await this.supabase.admin
      .from('profiles')
      .select()
      .eq('id', patientId)
      .eq('role', ProfileRole.PATIENT)
      .maybeSingle();
    if (!patient) throw new NotFoundException(ERROR_MESSAGES.PATIENT_NOT_FOUND);

    // BUG-008 fix: instant calls must only be initiated for patients the doctor
    // already has a care relationship with (any past/present appointment).
    // Without this, instant calls bypass the entire booking/payment flow and
    // can be placed to arbitrary patients by any verified doctor.
    const { count: relCount } = await this.supabase.admin
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .eq('doctor_id', user.id)
      .eq('patient_id', patientId)
      .is('deleted_at', null);
    if ((relCount || 0) === 0) {
      throw new ForbiddenException(
        'Instant calls can only be initiated for patients you have previously consulted.',
      );
    }

    const doctorTz = user.profile.timezone || 'Asia/Kolkata';
    const localDate = this.getDoctorTimezoneDate(doctorTz);
    const localTime = new Date().toLocaleTimeString('en-US', {
      timeZone: doctorTz,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    const { data: saved } = await this.supabase.admin
      .from('appointments')
      .insert({
        patient_id: patientId,
        doctor_id: user.id,
        specialty: user.profile.specialty,
        type: AppointmentType.VIDEO,
        scheduled_date: localDate,
        scheduled_time: localTime,
        reason: 'Instant video consultation',
        status: AppointmentStatus.IN_PROGRESS,
      })
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url)',
      )
      .maybeSingle();

    const [withNames] = await this.withNames([saved]);
    await this.notifyIncomingCall(
      patientId,
      ProfileRole.PATIENT,
      `Dr. ${withNames.doctorName}`,
      withNames.id,
      user.profile.avatar_url,
    );

    return withNames;
  }

  /**
   * Retrieves authoritative Live OPD / Telemedicine Queue for the doctor today.
   * Strictly separates:
   * 1. Active Consultation (In Progress)
   * 2. Next Patient (Top waiting & checked-in)
   * 3. Live Waiting Queue (Checked-in / Waiting in lobby)
   * 4. Upcoming Today (Confirmed appointments for later today, not yet checked in)
   * 5. Completed Today (Finished consultations)
   * 6. Operational metrics (delay, wait estimates, counts)
   */
  async getDoctorLiveQueue(user: AuthUser): Promise<QueueLiveOverview> {
    if (user.profile.role !== ProfileRole.DOCTOR) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    const doctorTz = user.profile.timezone || 'Asia/Kolkata';
    const today = this.getDoctorTimezoneDate(doctorTz);
    const nowMinutes = this.getDoctorTimezoneMinutes(doctorTz);

    // Query all today's appointments for this doctor
    const { data: rawAppointments } = await this.supabase.admin
      .from('appointments')
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url, phone), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url)',
      )
      .eq('doctor_id', user.id)
      .eq('scheduled_date', today)
      .is('deleted_at', null);

    const appointments = await this.withNames(rawAppointments || []);

    // 1. Sort all today's appointments by chronological slot time (24-hour minutes)
    appointments.sort(
      (a, b) =>
        parseTimeToMinutes(a.scheduled_time) -
        parseTimeToMinutes(b.scheduled_time),
    );

    // 2. Assign stable, deterministic daily tokens (T-01, T-02, ...)
    appointments.forEach((apt, idx) => {
      apt.queue_token = `T-${String(idx + 1).padStart(2, '0')}`;
    });

    // 3. Partition into operational queue segments
    const activeConsultation =
      appointments.find((a) => a.status === AppointmentStatus.IN_PROGRESS) ||
      null;

    // Live waiting queue: status is WAITING (checked-in and ready)
    const waitingQueue = appointments
      .filter((a) => a.status === AppointmentStatus.WAITING)
      .sort((a, b) => {
        const pDiff = (b.queue_priority || 0) - (a.queue_priority || 0);
        if (pDiff !== 0) return pDiff;
        const tDiff =
          parseTimeToMinutes(a.scheduled_time) -
          parseTimeToMinutes(b.scheduled_time);
        if (tDiff !== 0) return tDiff;
        const aChecked = a.checked_in_at
          ? new Date(a.checked_in_at).getTime()
          : 0;
        const bChecked = b.checked_in_at
          ? new Date(b.checked_in_at).getTime()
          : 0;
        return aChecked - bChecked;
      });

    // Upcoming appointments today: confirmed/approved but not yet checked in
    const upcomingAppointments = appointments.filter((a) =>
      [AppointmentStatus.UPCOMING, AppointmentStatus.APPROVED].includes(
        a.status,
      ),
    );

    // Completed consultations today: Done
    const completedAppointments = appointments.filter(
      (a) => a.status === AppointmentStatus.DONE,
    );

    // Requests: pending approval
    const requests = appointments.filter((a) =>
      [AppointmentStatus.REQUESTED, AppointmentStatus.HOLD].includes(a.status),
    );

    const noShowOrCancelled = appointments.filter((a) =>
      [AppointmentStatus.NO_SHOW, AppointmentStatus.CANCELLED].includes(
        a.status,
      ),
    );

    // 4. Calculate dynamic wait times & schedule delay
    const AVG_MINUTES = 15;
    let activeElapsedMins = 0;
    let activeRemainingMins = 0;

    if (activeConsultation) {
      if (activeConsultation.started_at) {
        activeElapsedMins = Math.max(
          0,
          Math.floor(
            (Date.now() - new Date(activeConsultation.started_at).getTime()) /
              60000,
          ),
        );
      }
      activeRemainingMins = Math.max(2, AVG_MINUTES - activeElapsedMins);
    }

    // Assign dynamic est. wait minutes to each waiting patient
    waitingQueue.forEach((p, idx) => {
      p.estimated_wait_minutes = activeRemainingMins + idx * AVG_MINUTES;
    });

    // Calculate current doctor schedule delay
    let scheduleDelayMinutes = 0;
    if (activeConsultation) {
      const activeSlotMinutes = parseTimeToMinutes(
        activeConsultation.scheduled_time,
      );
      if (nowMinutes > activeSlotMinutes + AVG_MINUTES) {
        scheduleDelayMinutes = nowMinutes - (activeSlotMinutes + AVG_MINUTES);
      }
    } else if (waitingQueue.length > 0) {
      const firstSlot = parseTimeToMinutes(waitingQueue[0].scheduled_time);
      if (nowMinutes > firstSlot + 5) {
        scheduleDelayMinutes = nowMinutes - firstSlot;
      }
    }

    const nextPatient = waitingQueue.length > 0 ? waitingQueue[0] : null;

    return {
      activeConsultation,
      nextPatient,
      waitingQueue,
      upcomingAppointments,
      completedAppointments,
      metrics: {
        waitingCount: waitingQueue.length,
        inConsultationCount: activeConsultation ? 1 : 0,
        nextPatientDisplay: nextPatient
          ? `${nextPatient.patientName} (${nextPatient.queue_token})`
          : 'None waiting',
        completedCount: completedAppointments.length,
        scheduleDelayMinutes,
        requestsCount: requests.length,
        noShowCount: noShowOrCancelled.length,
      },
    };
  }

  /**
   * Concurrency-safe, authoritative Next Patient call.
   * Strictly validates doctor eligibility, active consultation state,
   * and advances the highest priority checked-in waiting patient.
   */
  async callNext(user: AuthUser) {
    if (user.profile.role !== ProfileRole.DOCTOR) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    const now = new Date();
    const doctorTz = user.profile.timezone || 'Asia/Kolkata';
    const today = this.getDoctorTimezoneDate(doctorTz);

    // 1. Query today's waiting list for this doctor
    const { data: waitingRows } = await this.supabase.admin
      .from('appointments')
      .select(
        'id, patient_id, type, scheduled_time, queue_priority, checked_in_at',
      )
      .eq('doctor_id', user.id)
      .eq('scheduled_date', today)
      .eq('status', AppointmentStatus.WAITING)
      .is('deleted_at', null);

    if (!waitingRows || waitingRows.length === 0) {
      throw new BadRequestException(
        'No checked-in patients are currently waiting in your queue to be called.',
      );
    }

    // 2. Select next patient using our deterministic algorithm
    waitingRows.sort((a, b) => {
      const pDiff = (b.queue_priority || 0) - (a.queue_priority || 0);
      if (pDiff !== 0) return pDiff;
      const tDiff =
        parseTimeToMinutes(a.scheduled_time) -
        parseTimeToMinutes(b.scheduled_time);
      if (tDiff !== 0) return tDiff;
      const aChecked = a.checked_in_at
        ? new Date(a.checked_in_at).getTime()
        : 0;
      const bChecked = b.checked_in_at
        ? new Date(b.checked_in_at).getTime()
        : 0;
      return aChecked - bChecked;
    });

    const candidate = waitingRows[0];

    // 3. Claim the candidate first. A stale queue must never end the active
    // consultation if another request already claimed this patient.
    const { data: advancedRows } = await this.supabase.admin
      .from('appointments')
      .update({
        status: AppointmentStatus.IN_PROGRESS,
        started_at: now.toISOString(),
        called_at: now.toISOString(),
      })
      .eq('id', candidate.id)
      .eq('status', AppointmentStatus.WAITING) // Atomic guard: ensures candidate wasn't already claimed
      .select('id, patient_id');

    if (!advancedRows?.length) {
      throw new ConflictException(
        'Queue state changed concurrently. Please refresh the queue.',
      );
    }

    // 4. Close the previous consultation only after the new candidate was
    // successfully claimed. The row update is guarded so completed history is
    // not overwritten by a stale concurrent request.
    const { data: closedRows, error: closeError } = await this.supabase.admin
      .from('appointments')
      .update({ status: AppointmentStatus.DONE, ended_at: now.toISOString() })
      .eq('doctor_id', user.id)
      .eq('scheduled_date', today)
      .eq('status', AppointmentStatus.IN_PROGRESS)
      .neq('id', candidate.id)
      .select('id, patient_id, type, started_at');
    if (closeError) {
      this.logger.error(
        `Failed to close previous consultation for doctor ${user.id}: ${closeError.message}`,
      );
      throw new InternalServerErrorException(
        'The next patient was called, but the previous consultation could not be closed. Please contact support.',
      );
    }
    if (closedRows?.length) {
      const closed = closedRows[0];
      if (closed.type === AppointmentType.VIDEO) {
        await this.notifications.create(closed.patient_id, {
          type: 'call_cancelled',
          title: 'Consultation Concluded',
          message: 'Your consultation with the doctor has concluded.',
          data: {
            appointmentId: closed.id,
            calleeRole: ProfileRole.PATIENT,
            path: '/patient-dashboard/appointments',
          },
        });
      }
    }

    // 5. Notify patient that they are being called
    const calledDoctorName =
      String(user.profile.full_name || 'Your doctor')
        .replace(/^(Dr\.?\s*)+/i, '')
        .trim() || 'Your doctor';
    await this.notifications.create(candidate.patient_id, {
      type: 'appointment_called',
      title: 'Doctor Ready: Join Consultation Now',
      message: `Dr. ${calledDoctorName} is ready for your consultation. Please tap to join your room immediately.`,
      data: {
        appointmentId: candidate.id,
        calleeRole: ProfileRole.PATIENT,
        callerAvatarUrl: user.profile.avatar_url || undefined,
        path: '/patient-dashboard/appointments',
      },
    });

    if (this.whatsapp?.isReady) {
      void (async () => {
        const { data: pat } = await this.supabase.admin
          .from('profiles')
          .select('phone, full_name')
          .eq('id', candidate.patient_id)
          .maybeSingle();
        if (pat?.phone) {
          await this.whatsapp!.sendText(
            pat.phone,
            `Hi ${pat.full_name || 'there'}, Dr. ${calledDoctorName} is ready for your consultation on HealNari. Please join now:\n${this.email.getUrl('/patient-dashboard/appointments')}`,
          );
        }
      })().catch(() => {});
    }

    return this.list(user);
  }

  private async allocateDoctorDailyToken(
    doctorId: string,
    scheduledDate: string,
  ): Promise<string> {
    const { data } = await this.supabase.admin
      .from('appointments')
      .select('queue_token')
      .eq('doctor_id', doctorId)
      .eq('scheduled_date', scheduledDate)
      .is('deleted_at', null);

    const used = new Set(
      (data || [])
        .map((r: any) => String(r.queue_token || '').trim())
        .filter(Boolean),
    );
    let seq = 1;
    while (used.has(`T-${String(seq).padStart(2, '0')}`)) {
      seq += 1;
    }
    return `T-${String(seq).padStart(2, '0')}`;
  }

  async doctorCreateOfflineOrWalkIn(user: AuthUser, body: DoctorWalkInDto) {
    if (user.profile.role !== ProfileRole.DOCTOR) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
    if (!user.profile.kyc_verified) {
      throw new ForbiddenException(ERROR_MESSAGES.DOCTOR_NOT_VERIFIED);
    }

    let targetPatientId = body.patientId;
    let patientProfile: {
      id: string;
      full_name: string;
      phone?: string | null;
      email?: string | null;
    } | null = null;

    if (targetPatientId) {
      const { data: existing } = await this.supabase.admin
        .from('profiles')
        .select('id, full_name, phone, email, role')
        .eq('id', targetPatientId)
        .eq('role', ProfileRole.PATIENT)
        .maybeSingle();
      if (!existing) {
        throw new NotFoundException('Selected patient not found.');
      }
      patientProfile = existing;
    } else {
      const cleanName = body.patientName?.trim();
      const cleanPhone = body.patientPhone?.trim();
      const cleanEmail = body.patientEmail
        ? body.patientEmail.trim().toLowerCase()
        : null;
      if (!cleanName || !cleanPhone) {
        throw new BadRequestException(
          'Select an existing patient or provide patient name and phone number.',
        );
      }

      if (cleanEmail) {
        const { data: byEmail } = await this.supabase.admin
          .from('profiles')
          .select('id, full_name, phone, email, role')
          .ilike('email', cleanEmail)
          .maybeSingle();
        if (byEmail) {
          if (byEmail.role !== ProfileRole.PATIENT) {
            throw new ConflictException(
              'This email belongs to a doctor, staff, or admin account.',
            );
          }
          patientProfile = byEmail;
          targetPatientId = byEmail.id;
        }
      }

      if (!patientProfile) {
        const { data: byPhone } = await this.supabase.admin
          .from('profiles')
          .select('id, full_name, phone, email, role')
          .eq('phone', cleanPhone)
          .eq('role', ProfileRole.PATIENT)
          .maybeSingle();
        if (byPhone) {
          patientProfile = byPhone;
          targetPatientId = byPhone.id;
        }
      }

      if (!patientProfile) {
        const authEmail =
          cleanEmail ||
          `walkin.${randomBytes(6).toString('hex')}@patient.healnari.local`;
        const { data: authRes, error: authErr } =
          await this.supabase.admin.auth.admin.createUser({
            email: authEmail,
            password: randomBytes(16).toString('base64url') + 'A1!',
            email_confirm: true,
            user_metadata: {
              role: ProfileRole.PATIENT,
              full_name: cleanName,
              phone: cleanPhone,
            },
          });
        if (authErr || !authRes?.user) {
          throw new InternalServerErrorException(
            'Unable to register offline patient profile. Please retry.',
          );
        }
        await this.supabase.admin
          .from('profiles')
          .update({ full_name: cleanName, phone: cleanPhone })
          .eq('id', authRes.user.id);
        await this.supabase.admin
          .from('patient_records')
          .update({ created_by_doctor_id: user.id })
          .eq('patient_id', authRes.user.id);

        targetPatientId = authRes.user.id;
        patientProfile = {
          id: authRes.user.id,
          full_name: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
        };
      }
    }

    const doctorTz = user.profile.timezone || 'Asia/Kolkata';
    const today = this.getDoctorTimezoneDate(doctorTz);
    const isWalkIn = body.isWalkIn !== false;
    const scheduledDate = isWalkIn ? today : body.scheduledDate || today;
    const nowTimeFormatted = new Date().toLocaleTimeString('en-US', {
      timeZone: doctorTz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const scheduledTime = isWalkIn
      ? nowTimeFormatted
      : body.scheduledTime || '10:00 AM';

    const { data: docProfile } = await this.supabase.admin
      .from('profiles')
      .select('consultation_fee, specialty')
      .eq('id', user.id)
      .maybeSingle();
    const fee = Number(docProfile?.consultation_fee || 0);
    const paymentCompleted = fee <= 0 || Boolean(body.paymentMethod);

    const token =
      isWalkIn && paymentCompleted
        ? await this.allocateDoctorDailyToken(user.id, scheduledDate)
        : null;
    const normalizedType = String(body.type || '')
      .toLowerCase()
      .includes('video')
      ? AppointmentType.VIDEO
      : AppointmentType.CLINIC;

    const notePrefix = isWalkIn ? '[Walk-In]' : `[${body.type || 'Clinic'}]`;
    const reasonText =
      `${notePrefix} ${body.reason?.trim() || 'Offline clinic consultation'}`.trim();

    const targetStatus = isWalkIn
      ? paymentCompleted
        ? AppointmentStatus.WAITING
        : AppointmentStatus.APPROVED
      : paymentCompleted
        ? AppointmentStatus.UPCOMING
        : AppointmentStatus.APPROVED;

    const { data: apt, error } = await this.supabase.admin
      .from('appointments')
      .insert({
        doctor_id: user.id,
        patient_id: targetPatientId,
        specialty: docProfile?.specialty || null,
        type: normalizedType,
        scheduled_date: scheduledDate,
        scheduled_time: scheduledTime,
        reason: reasonText,
        notes: reasonText,
        status: targetStatus,
        check_in_status:
          targetStatus === AppointmentStatus.WAITING
            ? CheckInStatus.CHECKED_IN
            : CheckInStatus.PENDING,
        checked_in_at:
          targetStatus === AppointmentStatus.WAITING
            ? new Date().toISOString()
            : null,
        queue_token: token,
        fee,
      })
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url, phone), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url)',
      )
      .single();

    if (error || !apt) {
      throw new InternalServerErrorException(
        'Unable to create clinic appointment.',
      );
    }

    let payment: any = null;
    if (fee > 0) {
      const { data: payRow } = await this.supabase.admin
        .from('payments')
        .insert({
          patient_id: targetPatientId,
          doctor_id: user.id,
          appointment_id: apt.id,
          service: isWalkIn
            ? 'Walk-In Clinic Consultation'
            : 'Clinic Consultation',
          category: 'Consultation',
          amount: fee,
          status: body.paymentMethod ? 'Paid' : 'Pending',
          method: body.paymentMethod || null,
          txn_ref: body.txnRef?.trim() || null,
        })
        .select('*')
        .maybeSingle();
      payment = payRow || null;
      if (payment?.id && body.paymentMethod) {
        await this.supabase.admin
          .from('appointments')
          .update({ payment_id: payment.id })
          .eq('id', apt.id);
        apt.payment_id = payment.id;
      }
    }

    const [enriched] = await this.withNames([apt]);
    return {
      appointment: enriched,
      payment,
      token,
      patient: patientProfile,
    };
  }

  async doctorCollectOfflinePayment(
    user: AuthUser,
    appointmentId: string,
    body: DoctorCollectOfflineDto,
  ) {
    if (user.profile.role !== ProfileRole.DOCTOR) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
    const { data: existing } = await this.supabase.admin
      .from('appointments')
      .select('*')
      .eq('id', appointmentId)
      .eq('doctor_id', user.id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!existing) {
      throw new NotFoundException(ERROR_MESSAGES.APPOINTMENT_NOT_FOUND);
    }
    if (
      [
        AppointmentStatus.DONE,
        AppointmentStatus.CANCELLED,
        AppointmentStatus.NO_SHOW,
      ].includes(existing.status)
    ) {
      throw new BadRequestException(
        `Cannot collect payment for an appointment that is ${existing.status}.`,
      );
    }

    const { data: pendingPay } = await this.supabase.admin
      .from('payments')
      .select('*')
      .eq('appointment_id', existing.id)
      .eq('doctor_id', user.id)
      .eq('status', 'Pending')
      .maybeSingle();

    let paymentId = existing.payment_id;
    let paymentRow: any = null;
    if (pendingPay) {
      const { data: updatedPay, error: payErr } = await this.supabase.admin
        .from('payments')
        .update({
          status: 'Paid',
          method: body.method,
          txn_ref: body.txnRef?.trim() || null,
        })
        .eq('id', pendingPay.id)
        .select('*')
        .single();
      if (payErr || !updatedPay) {
        throw new InternalServerErrorException('Unable to update payment.');
      }
      paymentId = updatedPay.id;
      paymentRow = updatedPay;
    } else if (!paymentId && Number(existing.fee || 0) > 0) {
      const { data: createdPay, error: payErr } = await this.supabase.admin
        .from('payments')
        .insert({
          patient_id: existing.patient_id,
          doctor_id: user.id,
          appointment_id: existing.id,
          service: 'Clinic Consultation',
          category: 'Consultation',
          amount: Number(existing.fee),
          status: 'Paid',
          method: body.method,
          txn_ref: body.txnRef?.trim() || null,
        })
        .select('*')
        .single();
      if (payErr || !createdPay) {
        throw new InternalServerErrorException('Unable to record payment.');
      }
      paymentId = createdPay.id;
      paymentRow = createdPay;
    }

    const shouldCheckIn = Boolean(body.checkIn);
    const token =
      existing.queue_token ||
      (shouldCheckIn
        ? await this.allocateDoctorDailyToken(user.id, existing.scheduled_date)
        : null);

    const nextStatus = shouldCheckIn
      ? AppointmentStatus.WAITING
      : [
            AppointmentStatus.REQUESTED,
            AppointmentStatus.APPROVED,
            AppointmentStatus.HOLD,
          ].includes(existing.status)
        ? AppointmentStatus.UPCOMING
        : existing.status;

    const { data: updatedApt, error: aptErr } = await this.supabase.admin
      .from('appointments')
      .update({
        payment_id: paymentId,
        status: nextStatus,
        ...(token ? { queue_token: token } : {}),
        ...(shouldCheckIn
          ? {
              check_in_status: CheckInStatus.CHECKED_IN,
              checked_in_at: existing.checked_in_at || new Date().toISOString(),
            }
          : {}),
      })
      .eq('id', existing.id)
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url, phone), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url)',
      )
      .single();

    if (aptErr || !updatedApt) {
      throw new InternalServerErrorException(
        'Unable to confirm appointment after payment.',
      );
    }

    const [enriched] = await this.withNames([updatedApt]);
    return { appointment: enriched, payment: paymentRow, token };
  }

  /**
   * Authoritative patient or clinic check-in.
   * Moves a confirmed/upcoming appointment into WAITING status with checked_in_at timestamp.
   */
  async checkInAppointment(user: AuthUser, id: string) {
    const { data: appointment } = await this.supabase.admin
      .from('appointments')
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name), doctor:profiles!appointments_doctor_id_fkey(full_name)',
      )
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();

    if (!appointment)
      throw new NotFoundException(ERROR_MESSAGES.APPOINTMENT_NOT_FOUND);

    if (
      appointment.patient_id !== user.id &&
      appointment.doctor_id !== user.id
    ) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    if (
      appointment.status === AppointmentStatus.WAITING ||
      appointment.status === AppointmentStatus.IN_PROGRESS
    ) {
      return (await this.withNames([appointment]))[0];
    }

    if (appointment.status !== AppointmentStatus.UPCOMING) {
      throw new BadRequestException(
        `Cannot check in for an appointment in status '${appointment.status}'. Only confirmed upcoming appointments can check in.`,
      );
    }

    const { data: doctorProfile } = await this.supabase.admin
      .from('profiles')
      .select('timezone')
      .eq('id', appointment.doctor_id)
      .maybeSingle();
    const doctorTz = doctorProfile?.timezone || 'Asia/Kolkata';
    const now = new Date();
    const today = this.getDoctorTimezoneDate(doctorTz);

    if (appointment.scheduled_date !== today) {
      throw new BadRequestException(
        'Check-in is only permitted on the day of your scheduled consultation.',
      );
    }

    // Verify payment requirement
    if (!appointment.payment_id) {
      const { data: payment } = await this.supabase.admin
        .from('payments')
        .select('id')
        .eq('appointment_id', id)
        .eq('status', 'Paid')
        .maybeSingle();

      if (!payment && appointment.fee > 0) {
        throw new BadRequestException(
          'Payment must be completed before checking into the waiting room.',
        );
      }
    }

    const { data: updated, error } = await this.supabase.admin
      .from('appointments')
      .update({
        status: AppointmentStatus.WAITING,
        checked_in_at: now.toISOString(),
        check_in_status: CheckInStatus.CHECKED_IN,
      })
      .eq('id', id)
      .eq('status', AppointmentStatus.UPCOMING)
      .select(
        '*, patient:profiles!appointments_patient_id_fkey(full_name, avatar_url), doctor:profiles!appointments_doctor_id_fkey(full_name, avatar_url)',
      )
      .maybeSingle();

    if (error || !updated) {
      throw new InternalServerErrorException(
        'Failed to complete check-in. Please try again.',
      );
    }

    const [withNames] = await this.withNames([updated]);

    // Notify doctor that patient has arrived/checked in
    await this.notifications.create(appointment.doctor_id, {
      type: 'patient_waiting',
      title: 'Patient Checked In',
      message: `${withNames.patientName} has checked in and is waiting in your queue.`,
      idempotencyKey: `checkin_${appointment.id}`,
      data: {
        appointmentId: appointment.id,
        calleeRole: ProfileRole.DOCTOR,
        callerAvatarUrl: withNames.patientAvatarUrl || undefined,
        path: '/doctor-dashboard/appointments',
      },
    });

    return withNames;
  }

  /**
   * Contextual delay broadcast to waiting patients.
   * Validates that waiting patients exist, then sends push/email alert and logs the action.
   */
  async broadcastDelayAlert(user: AuthUser, delayMinutes: number) {
    if (user.profile.role !== ProfileRole.DOCTOR) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    const doctorTz = user.profile.timezone || 'Asia/Kolkata';
    const today = this.getDoctorTimezoneDate(doctorTz);

    const { data: waitingList } = await this.supabase.admin
      .from('appointments')
      .select('id, patient_id')
      .eq('doctor_id', user.id)
      .eq('scheduled_date', today)
      .eq('status', AppointmentStatus.WAITING)
      .is('deleted_at', null);

    if (!waitingList || waitingList.length === 0) {
      throw new BadRequestException(
        'No patients are currently waiting in your queue to notify.',
      );
    }

    const patientIds = [...new Set(waitingList.map((p) => p.patient_id))];
    const docName =
      String(user.profile.full_name || 'Specialist')
        .replace(/^(Dr\.?\s*)+/i, '')
        .trim() || 'Specialist';
    const message = `Dear Patient, Dr. ${docName} is running approximately ${delayMinutes} minutes behind schedule. We apologize for the wait and appreciate your patience. Your token will be called as soon as possible.`;

    await Promise.all(
      patientIds.map((pid) =>
        this.notifications
          .create(pid, {
            type: 'appointment_delayed',
            title: `Doctor Running ${delayMinutes}m Behind`,
            message,
            data: {
              delayMinutes,
              path: '/patient-dashboard/appointments',
            },
          })
          .catch(() => {}),
      ),
    );

    try {
      const { data: patEmails } = await this.supabase.admin
        .from('profiles')
        .select('id, email, full_name')
        .in('id', patientIds);
      const timeByPatient = new Map(
        waitingList.map((w: any) => [w.patient_id, w.scheduled_time]),
      );
      for (const pe of patEmails || []) {
        if (!pe.email || pe.email.endsWith('@patient.healnari.local')) continue;
        this.email
          .sendTemplateEmail({
            templateKey: 'appointment_delay_notice',
            to: pe.email,
            variables: {
              patientName: pe.full_name || 'Patient',
              doctorName: docName,
              delayMinutes,
              scheduledTime: timeByPatient.get(pe.id) || 'Today',
              dashboardUrl: this.email.getUrl(
                '/patient-dashboard/appointments',
              ),
            },
            entityType: 'appointment_delay',
            entityId: `${user.id}_${today}_${pe.id}`,
            event: 'appointment_delay_notice',
          })
          .catch(() => {});
      }
    } catch {
      // non-fatal
    }

    return {
      success: true,
      recipientsCount: patientIds.length,
      delayMinutes,
    };
  }

  private static readonly AVG_CONSULT_MINUTES: Record<AppointmentType, number> =
    {
      [AppointmentType.VIDEO]: 15,
      [AppointmentType.CLINIC]: 20,
    };

  /** Real position in today's actual queue (the same order callNext()
   * advances through), using numerical minute sorting instead of string order. */
  async getQueueStatus(user: AuthUser, id: string) {
    const { data: appointment } = await this.supabase.admin
      .from('appointments')
      .select()
      .is('deleted_at', null)
      .eq('id', id)
      .maybeSingle();
    if (!appointment)
      throw new NotFoundException(ERROR_MESSAGES.APPOINTMENT_NOT_FOUND);
    if (
      appointment.patient_id !== user.id &&
      appointment.doctor_id !== user.id
    ) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    if (appointment.status === AppointmentStatus.DONE) {
      return {
        status: appointment.status,
        position: null,
        totalInQueue: 0,
        peopleAhead: 0,
        estimatedWaitMinutes: 0,
      };
    }
    if (
      appointment.status === AppointmentStatus.CANCELLED ||
      appointment.status === AppointmentStatus.NO_SHOW
    ) {
      return {
        status: appointment.status,
        position: null,
        totalInQueue: 0,
        peopleAhead: 0,
        estimatedWaitMinutes: 0,
      };
    }
    if (!appointment.payment_id) {
      return {
        status: appointment.status,
        position: null,
        totalInQueue: 0,
        peopleAhead: 0,
        estimatedWaitMinutes: 0,
      };
    }

    const { data: todays } = await this.supabase.admin
      .from('appointments')
      .select('id, status, scheduled_time, type, queue_priority, checked_in_at')
      .eq('doctor_id', appointment.doctor_id)
      .eq('scheduled_date', appointment.scheduled_date)
      .in('status', [
        AppointmentStatus.UPCOMING,
        AppointmentStatus.WAITING,
        AppointmentStatus.IN_PROGRESS,
      ])
      .not('payment_id', 'is', null);

    const activeQueue = (todays || []).sort((a, b) => {
      const pDiff = (b.queue_priority || 0) - (a.queue_priority || 0);
      if (pDiff !== 0) return pDiff;
      return (
        parseTimeToMinutes(a.scheduled_time) -
        parseTimeToMinutes(b.scheduled_time)
      );
    });

    const index = activeQueue.findIndex((a) => a.id === id);
    if (index === -1) {
      return {
        status: appointment.status,
        position: null,
        totalInQueue: activeQueue.length,
        peopleAhead: 0,
        estimatedWaitMinutes: 0,
      };
    }

    const peopleAhead = index;
    const avgMinutes =
      AppointmentsService.AVG_CONSULT_MINUTES[
        appointment.type as AppointmentType
      ] ?? 15;

    return {
      status: appointment.status,
      position: index + 1,
      totalInQueue: activeQueue.length,
      peopleAhead,
      estimatedWaitMinutes: peopleAhead * avgMinutes,
    };
  }

  /** Structured facts (reason for visit, chronic conditions, allergies,
   * current medications, recent lab reports) plus an optional AI-written
   * plain-language summary of exactly those facts — so a doctor about to
   * start a consultation isn't spending the first few minutes asking
   * questions the patient has already answered elsewhere in the app. The
   * AI summary is best-effort (null when Gemini isn't configured); the
   * structured facts always come through regardless. */
  async getConsultBrief(user: AuthUser, id: string) {
    const { data: appointment } = await this.supabase.admin
      .from('appointments')
      .select()
      .is('deleted_at', null)
      .eq('id', id)
      .maybeSingle();
    if (!appointment)
      throw new NotFoundException(ERROR_MESSAGES.APPOINTMENT_NOT_FOUND);
    if (
      appointment.patient_id !== user.id &&
      appointment.doctor_id !== user.id
    ) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    const [
      { data: profile },
      { data: record },
      { data: meds },
      { data: labs },
    ] = await Promise.all([
      this.supabase.admin
        .from('profiles')
        .select('full_name')
        .eq('id', appointment.patient_id)
        .maybeSingle(),
      this.supabase.admin
        .from('patient_records')
        .select('chronic_conditions, allergies')
        .is('deleted_at', null)
        .eq('patient_id', appointment.patient_id)
        .maybeSingle(),
      this.supabase.admin
        .from('prescriptions')
        .select('med_name')
        .is('deleted_at', null)
        .eq('patient_id', appointment.patient_id)
        .eq('status', 'Active'),
      this.supabase.admin
        .from('lab_reports')
        .select('test_name, status')
        .is('deleted_at', null)
        .eq('patient_id', appointment.patient_id)
        .order('created_at', { ascending: false })
        .limit(5),
    ]);

    const facts = {
      patientName: profile?.full_name || 'Patient',
      reason: appointment.reason || null,
      chronicConditions: record?.chronic_conditions || [],
      allergies: record?.allergies || [],
      currentMedications: [...new Set((meds || []).map((m) => m.med_name))],
      recentLabReports: (labs || []).map((l) => ({
        name: l.test_name,
        status: l.status,
      })),
    };

    const aiSummary = await this.ai.summarizeForConsult(facts);

    return { ...facts, aiSummary, aiConfigured: aiSummary !== null };
  }

  @Cron(CronExpression.EVERY_HOUR, { name: 'appointments_reminder_24h' })
  async send24HourReminders() {
    await this.executeLocked('appointments_reminder_24h', async () => {
      const now = new Date();
      const windowStart = new Date(now.getTime() + 23 * 60 * 60 * 1000); // 23h from now
      const windowEnd = new Date(now.getTime() + 25 * 60 * 60 * 1000); // 25h from now

      const { data: due, error } = await this.supabase.admin
        .from('appointments')
        .select(
          'id, patient_id, doctor_id, scheduled_date, scheduled_time, type',
        )
        .in('status', [AppointmentStatus.UPCOMING])
        .not('payment_id', 'is', null)
        .is('reminder_24h_sent_at', null)
        .gte('scheduled_at', windowStart.toISOString())
        .lte('scheduled_at', windowEnd.toISOString());

      // BUG-011: Uses atomic claim-then-notify pattern (same as sendUpcomingReminders):
      // 1) SELECT candidates with reminder_24h_sent_at IS NULL (identifies due rows)
      // 2) UPDATE ... IS NULL to atomically claim them before sending (prevents duplicate reminders
      //    if two NestJS instances or cron invocations fire at the same moment).
      if (error) {
        this.logger.warn(`24h reminder sweep query failed: ${error.message}`);
        return;
      }
      if (!due?.length) return;

      const { data: claimed } = await this.supabase.admin
        .from('appointments')
        .update({ reminder_24h_sent_at: new Date().toISOString() })
        .in(
          'id',
          due.map((a) => a.id),
        )
        .is('reminder_24h_sent_at', null)
        .select('id, patient_id, doctor_id, scheduled_time, type');

      if (!claimed?.length) return;

      for (const apt of claimed) {
        this.notifications
          .create(apt.patient_id, {
            type: 'appointment_reminder',
            title: 'Upcoming Appointment (24h)',
            message: `You have a ${apt.type} appointment tomorrow at ${apt.scheduled_time}.`,
            data: { appointmentId: apt.id },
          })
          .catch(() => {});
      }
    });
  }

  @Cron('0,30 * * * *', { name: 'appointments_no_show_processor' }) // Every 30 minutes
  async processNoShows() {
    await this.executeLocked('appointments_no_show_processor', async () => {
      const cutoff = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago

      // BUG-010 fix: explicitly exclude rows with null scheduled_at (pre-migration
      // appointments) so the intent is clear and the log count is accurate.
      const { data: noShows, error } = await this.supabase.admin
        .from('appointments')
        .select('id, patient_id, doctor_id')
        .in('status', [AppointmentStatus.UPCOMING, AppointmentStatus.WAITING])
        .not('scheduled_at', 'is', null)
        .lte('scheduled_at', cutoff.toISOString());

      if (error || !noShows?.length) return;

      const ids = noShows.map((a) => a.id);
      const { error: updateError } = await this.supabase.admin
        .from('appointments')
        .update({ status: AppointmentStatus.NO_SHOW })
        .in('id', ids);

      if (updateError) {
        this.logger.error(
          `Failed to mark appointments as NO_SHOW: ${updateError.message}`,
        );
      } else {
        this.logger.log(
          `Marked ${ids.length} overdue appointment(s) as NO_SHOW.`,
        );
      }
    });
  }

  @Cron('0,30 * * * *', { name: 'appointments_unpaid_cancellation_sweep' })
  async processUnpaidApprovals() {
    await this.executeLocked(
      'appointments_unpaid_cancellation_sweep',
      async () => {
        const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000); // 24 hours ago

        // BUG-006 fix: fetch candidate IDs first, then exclude any that have a
        // Pending or Paid payment row — an in-flight gateway payment must not be
        // cancelled by the sweep firing between payment creation and webhook receipt.
        const { data: candidates, error } = await this.supabase.admin
          .from('appointments')
          .select('id')
          .eq('status', AppointmentStatus.APPROVED)
          .lte('updated_at', cutoff.toISOString());

        if (error || !candidates?.length) return;

        const candidateIds = candidates.map((a) => a.id);

        // Exclude any appointment that already has an active payment attempt
        const { data: activePayments } = await this.supabase.admin
          .from('payments')
          .select('appointment_id')
          .in('appointment_id', candidateIds)
          .in('status', ['Pending', 'Paid']);

        const blockedIds = new Set(
          (activePayments || []).map((p) => p.appointment_id),
        );
        const safeToCancel = candidateIds.filter((id) => !blockedIds.has(id));

        if (!safeToCancel.length) return;

        const { data: unpaid, error: fetchError } = await this.supabase.admin
          .from('appointments')
          .select(
            'id, patient_id, doctor_id, scheduled_date, scheduled_time, patient:profiles!appointments_patient_id_fkey(full_name, email), doctor:profiles!appointments_doctor_id_fkey(full_name)',
          )
          .in('id', safeToCancel);

        if (fetchError || !unpaid?.length) return;

        const ids = unpaid.map((a) => a.id);
        const { error: updateError } = await this.supabase.admin
          .from('appointments')
          .update({
            status: AppointmentStatus.CANCELLED,
            cancellation_reason:
              'Automated cancellation: payment window expired.',
          })
          .in('id', ids);

        if (updateError) {
          this.logger.error(
            `Failed to cancel unpaid appointments: ${updateError.message}`,
          );
        } else {
          this.logger.log(
            `Cancelled ${ids.length} unpaid approved appointment(s) (${blockedIds.size} skipped — active payment in flight).`,
          );

          await Promise.all(
            unpaid.map(async (a: any) => {
              await this.notifications
                .create(a.patient_id, {
                  type: 'appointment_cancelled',
                  title: 'Consultation Request Expired',
                  message: `Your consultation request with Dr. ${a.doctor?.full_name || 'your doctor'} has expired because payment was not completed within the time window. You can rebook whenever you are ready.`,
                  data: { appointmentId: a.id, path: '/doctors' },
                })
                .catch((e: any) =>
                  this.logger.warn(
                    `Failed to send unpaid cancellation notification to ${a.patient_id}: ${e?.message || e}`,
                  ),
                );

              if (this.email.isConfigured && a.patient?.email) {
                const when = a.scheduled_date
                  ? `${a.scheduled_date} at ${a.scheduled_time}`
                  : 'your requested time';
                await this.email
                  .sendTemplateEmail({
                    templateKey: 'appointment_unpaid_cancelled',
                    to: a.patient.email,
                    variables: {
                      patientName: a.patient.full_name || 'Patient',
                      doctorName: a.doctor?.full_name || 'Specialist',
                      when,
                      dashboardUrl: this.email.getUrl('/doctors'),
                    },
                    entityType: 'appointment',
                    entityId: a.id,
                    event: 'appointment_unpaid_cancelled',
                  })
                  .catch((e) =>
                    this.logger.error(
                      `Failed to send unpaid cancellation email to ${a.patient.email}`,
                      e.stack,
                    ),
                  );
              }
            }),
          );
        }
      },
    );
  }

  /** Runs every 5 minutes, pushes a reminder to any patient whose upcoming
   * appointment starts in the next ~30 minutes and hasn't been reminded yet
   * (reminder_sent_at is the idempotency guard — without it every run would
   * re-notify the same patient). Reminders only, no attendance prediction —
   * there's no historical no-show dataset in this schema to train on. */
  @Cron(CronExpression.EVERY_5_MINUTES, { name: 'appointments_reminder_30min' })
  async sendUpcomingReminders() {
    await this.executeLocked('appointments_reminder_30min', async () => {
      const now = new Date();
      const windowEnd = new Date(now.getTime() + 30 * 60 * 1000);

      const { data: due, error } = await this.supabase.admin
        .from('appointments')
        .select(
          'id, patient_id, doctor_id, scheduled_date, scheduled_time, type',
        )
        .in('status', [AppointmentStatus.UPCOMING, AppointmentStatus.WAITING])
        .not('payment_id', 'is', null)
        .is('reminder_sent_at', null)
        .gte('scheduled_at', now.toISOString())
        .lte('scheduled_at', windowEnd.toISOString());

      if (error) {
        this.logger.warn(`Reminder sweep query failed: ${error.message}`);
        return;
      }
      if (!due?.length) return;

      // AUDIT_REPORT.md OPS-4 — claim first, notify second.
      const { data: claimed, error: claimError } = await this.supabase.admin
        .from('appointments')
        .update({ reminder_sent_at: new Date().toISOString() })
        .in(
          'id',
          due.map((a) => a.id),
        )
        .is('reminder_sent_at', null)
        .select(
          'id, patient_id, doctor_id, scheduled_time, type, patient:profiles!appointments_patient_id_fkey(full_name, email, phone)',
        );

      if (claimError || !claimed?.length) return;

      const doctorIds = [...new Set(claimed.map((a) => a.doctor_id))];
      const { data: doctors } = await this.supabase.admin
        .from('profiles')
        .select('id, full_name')
        .in('id', doctorIds);
      const doctorNameById = new Map(
        (doctors || []).map((d) => [d.id, d.full_name]),
      );

      const todayTag = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
      }).format(new Date());

      await Promise.all(
        claimed.map(async (apt: any) => {
          await this.notifications
            .create(apt.patient_id, {
              type: 'appointment_reminder',
              title: 'Upcoming Consultation',
              message: `Your ${apt.type === AppointmentType.VIDEO ? 'video consultation' : 'clinic visit'} with Dr. ${doctorNameById.get(apt.doctor_id) || 'your doctor'} starts at ${apt.scheduled_time} today. Tap to prepare and view your consultation details.`,
              idempotencyKey: `apt_reminder_${apt.id}_${todayTag}`,
              data: {
                appointmentId: apt.id,
                path: '/patient-dashboard/appointments',
              },
            })
            .catch(() => {});

          if (this.whatsapp?.isReady && apt.patient?.phone) {
            void this.whatsapp
              .sendAppointmentReminder({
                phone: apt.patient.phone,
                patientName: apt.patient.full_name || 'Patient',
                doctorName: doctorNameById.get(apt.doctor_id) || 'Your doctor',
                date: 'today',
                time: apt.scheduled_time,
                joinUrl: this.email.getUrl('/patient-dashboard/appointments'),
              })
              .catch(() => {});
          }

          if (apt.patient?.email) {
            this.email
              .sendTemplateEmail({
                templateKey: 'appointment_reminder_upcoming',
                to: apt.patient.email,
                variables: {
                  patientName: apt.patient.full_name || 'Patient',
                  doctorName: doctorNameById.get(apt.doctor_id) || 'Doctor',
                  when: `${apt.scheduled_time} today`,
                  label:
                    apt.type === AppointmentType.VIDEO
                      ? 'Video Consultation'
                      : 'Clinic Visit',
                  timeRemaining: '30 minutes',
                  dashboardUrl: this.email.getUrl(
                    '/patient-dashboard/appointments',
                  ),
                },
                entityType: 'appointment',
                entityId: apt.id,
                event: 'appointment_reminder_upcoming',
              })
              .catch(() => {});
          }
        }),
      );

      this.logger.log(`Sent ${claimed.length} appointment reminder(s).`);
    });
  }

  /** Runs every 5 minutes alongside the reminder sweep. Projects each
   * waiting patient's real start time from today's actual queue (same
   * position/ETA math as getQueueStatus) and, the first time that drifts
   * more than 15 minutes past their originally booked slot, pushes a
   * "running behind" notice — instead of the patient only finding out by
   * checking the app themselves. delay_notified_at is a one-shot guard, not
   * a repeating alarm: it fires once per appointment, not every 5 minutes
   * for as long as the delay persists. */
  @Cron(CronExpression.EVERY_5_MINUTES, { name: 'appointments_queue_delay' })
  async sendDelayNotifications() {
    await this.executeLocked('appointments_queue_delay', async () => {
      const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
      }).format(new Date());

      const { data: todaysActive, error } = await this.supabase.admin
        .from('appointments')
        .select(
          'id, doctor_id, patient_id, scheduled_time, scheduled_at, status, type, delay_notified_at',
        )
        .eq('scheduled_date', today)
        .in('status', [
          AppointmentStatus.UPCOMING,
          AppointmentStatus.WAITING,
          AppointmentStatus.IN_PROGRESS,
        ])
        .not('payment_id', 'is', null)
        .order('scheduled_time', { ascending: true });

      if (error || !todaysActive?.length) return;

      const byDoctor = new Map<string, typeof todaysActive>();
      for (const apt of todaysActive) {
        if (!byDoctor.has(apt.doctor_id)) byDoctor.set(apt.doctor_id, []);
        byDoctor.get(apt.doctor_id)!.push(apt);
      }

      const doctorIds = [...byDoctor.keys()];
      const { data: doctors } = await this.supabase.admin
        .from('profiles')
        .select('id, full_name')
        .in('id', doctorIds);
      const doctorNameById = new Map(
        (doctors || []).map((d) => [d.id, d.full_name]),
      );

      const now = Date.now();
      const toMark: string[] = [];
      const candidates = new Map<
        string,
        {
          patientId: string;
          doctorId: string;
          scheduledTime: string;
          delayMinutes: number;
        }
      >();

      for (const [doctorId, queue] of byDoctor) {
        queue.forEach((apt, index) => {
          if (
            apt.status === AppointmentStatus.IN_PROGRESS ||
            apt.delay_notified_at
          )
            return;

          const avgMinutes =
            AppointmentsService.AVG_CONSULT_MINUTES[
              apt.type as AppointmentType
            ] ?? 15;
          const projectedStartMs = now + index * avgMinutes * 60 * 1000;
          const delayMinutes =
            (projectedStartMs - new Date(apt.scheduled_at).getTime()) / 60000;

          if (delayMinutes > 15) {
            toMark.push(apt.id);
            candidates.set(apt.id, {
              patientId: apt.patient_id,
              doctorId,
              scheduledTime: apt.scheduled_time,
              delayMinutes,
            });
          }
        });
      }

      if (!toMark.length) return;

      // AUDIT_REPORT.md OPS-4 — claim first (one atomic batch UPDATE guarded
      // by delay_notified_at IS NULL), notify only what this instance actually
      // won. Same race as sendUpcomingReminders otherwise: two instances could
      // both compute the same candidate list and both notify before either
      // one's mark-as-sent UPDATE lands.
      const { data: claimed } = await this.supabase.admin
        .from('appointments')
        .update({ delay_notified_at: new Date().toISOString() })
        .in('id', toMark)
        .is('delay_notified_at', null)
        .select('id');

      for (const row of claimed || []) {
        const c = candidates.get(row.id);
        if (!c) continue;
        const delayDocName =
          String(doctorNameById.get(c.doctorId) || 'Your doctor')
            .replace(/^(Dr\.?\s*)+/i, '')
            .trim() || 'Your doctor';
        this.notifications
          .create(c.patientId, {
            type: 'appointment_delayed',
            title: 'Consultation Schedule Update',
            message: `Dr. ${delayDocName} is running approximately ${Math.round(c.delayMinutes)} minutes behind schedule for your ${c.scheduledTime} appointment. Thank you for your patience; we will notify you when your consultation begins.`,
            idempotencyKey: `apt_delay_${row.id}_${today}`,
            data: {
              appointmentId: row.id,
              path: '/patient-dashboard/appointments',
            },
          })
          .catch(() => {});
      }

      if (claimed?.length)
        this.logger.log(`Sent ${claimed.length} delay notification(s).`);
    });
  }

  @Cron(CronExpression.EVERY_5_MINUTES, { name: 'appointments_unpaid_release' })
  async releaseUnpaidSlots() {
    await this.executeLocked('appointments_unpaid_release', async () => {
      // Free explicitly HELD slots that have expired (10 minutes)
      const nowStr = new Date().toISOString();
      const { data: expiredHolds, error: holdError } = await this.supabase.admin
        .from('appointments')
        .update({
          status: AppointmentStatus.CANCELLED,
          cancellation_reason: 'Hold slot expired without checkout.',
        })
        .eq('status', 'HOLD')
        .lt('hold_expires_at', nowStr)
        .select('id');

      if (holdError) {
        this.logger.error('Failed to release expired hold slots:', holdError);
      } else if (expiredHolds?.length) {
        this.logger.log(`Released ${expiredHolds.length} expired hold slots.`);
      }
    });
  }
}
