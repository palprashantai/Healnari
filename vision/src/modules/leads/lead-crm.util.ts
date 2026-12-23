import { randomBytes } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { EmailService } from '@/core/email/email.service';
import { NotificationsService } from '@/modules/notifications/services/notifications.service';
import { FXRateService } from '@/core/fx/fx-rate.service';
import { AppointmentsService } from '@/modules/appointments/services/appointments.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import {
  AppointmentStatus,
  AppointmentType,
} from '@/shared/interfaces/appointment.interface';
import {
  resolveCountryCurrency,
  embedPricingLock,
  AppointmentPricingLock,
} from '@/core/utils/currency-resolver.util';
import type { AuthUser } from '@/core/decorators/current-user.decorator';

export const LEAD_STATUSES = [
  'New',
  'Contacted',
  'Qualified',
  'Follow Up',
  'Converted',
  'Closed',
] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const OPEN_LEAD_STATUSES: readonly string[] = [
  'New',
  'Contacted',
  'Qualified',
  'Follow Up',
];

export const LEAD_PRIORITIES = ['High', 'Normal', 'Low'] as const;
export type LeadPriority = (typeof LEAD_PRIORITIES)[number];

export const NEWSLETTER_STATUSES = ['Subscribed', 'Unsubscribed'] as const;

const URGENT_CLINICAL_PATTERNS = [
  'severe',
  'heavy bleeding',
  'acute pain',
  'chest pain',
  'pregnant',
  'postpartum',
  'urgent',
  'emergency',
  'miscarriage',
  'fainting',
];

export function detectLeadPriority(
  concern?: string | null,
  notes?: string | null,
  explicitPriority?: string | null,
): LeadPriority {
  if (
    explicitPriority === 'High' ||
    explicitPriority === 'Normal' ||
    explicitPriority === 'Low'
  ) {
    return explicitPriority;
  }
  const combined = `${concern || ''} ${notes || ''}`.toLowerCase();
  if (URGENT_CLINICAL_PATTERNS.some((kw) => combined.includes(kw))) {
    return 'High';
  }
  return 'Normal';
}

export function isLeadMissingSchemaError(error: any): boolean {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === '23514' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

export async function findExistingPatientByContact(
  supabase: SupabaseService,
  email?: string | null,
  mobile?: string | null,
) {
  const cleanEmail = email?.trim().toLowerCase();
  const cleanMobile = mobile?.trim();
  if (!cleanEmail && !cleanMobile) return null;

  if (cleanEmail) {
    const { data: byEmail } = await supabase.admin
      .from('profiles')
      .select('id, role')
      .eq('role', ProfileRole.PATIENT)
      .eq('email', cleanEmail)
      .limit(1)
      .maybeSingle();
    if (byEmail) return byEmail;
  }

  if (cleanMobile) {
    const { data: byPhone } = await supabase.admin
      .from('profiles')
      .select('id, role')
      .eq('role', ProfileRole.PATIENT)
      .eq('phone', cleanMobile)
      .limit(1)
      .maybeSingle();
    if (byPhone) return byPhone;
  }

  return null;
}

export async function recordLeadActivity(
  supabase: SupabaseService,
  params: {
    leadId: string;
    actorId?: string | null;
    actorName?: string | null;
    actorRole?: string | null;
    activityType:
      | 'created'
      | 'note'
      | 'status_change'
      | 'call'
      | 'email'
      | 'doctor_reassigned'
      | 'follow_up_scheduled'
      | 'converted'
      | 'declined';
    note?: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    const { error } = await supabase.admin.from('lead_activities').insert({
      lead_id: params.leadId,
      actor_id: params.actorId || null,
      actor_name: params.actorName || null,
      actor_role: params.actorRole || null,
      activity_type: params.activityType,
      note: params.note || null,
      metadata: params.metadata || {},
    });
    if (error && !isLeadMissingSchemaError(error)) {
      console.warn('recordLeadActivity warning:', error.message);
    }
  } catch {
    /* best-effort activity logging must never fail lead workflow */
  }
}

export interface ConvertLeadDeps {
  supabase: SupabaseService;
  email: EmailService;
  fxRateService: FXRateService;
  notifications: NotificationsService;
  appointmentsService?: AppointmentsService;
}

export async function convertConsultationRequestRecord(
  deps: ConvertLeadDeps,
  params: {
    actorUser: AuthUser;
    actorKind: 'doctor' | 'admin';
    request: any;
    targetDoctorId: string;
    overrideDate?: string;
    overrideTime?: string;
  },
) {
  const { supabase, email, fxRateService, notifications, appointmentsService } =
    deps;
  const {
    actorUser,
    actorKind,
    request,
    targetDoctorId,
    overrideDate,
    overrideTime,
  } = params;

  if (!targetDoctorId) {
    throw new BadRequestException(
      'A verified doctor must be assigned before converting a lead into an appointment.',
    );
  }

  if (request.status === 'Converted') return request;
  if (!OPEN_LEAD_STATUSES.includes(request.status)) {
    throw new ForbiddenException('This request has already been closed.');
  }

  const [existingProfile, { data: doctor }] = await Promise.all([
    findExistingPatientByContact(supabase, request.email, request.mobile),
    supabase.admin
      .from('profiles')
      .select(
        'id, full_name, specialty, currency, country, consultation_fee, kyc_verified, status',
      )
      .eq('id', targetDoctorId)
      .eq('role', ProfileRole.DOCTOR)
      .maybeSingle(),
  ]);

  if (!doctor || !doctor.kyc_verified || doctor.status !== 'Active') {
    throw new BadRequestException(
      'Assigned doctor must be verified and active before converting this lead.',
    );
  }

  if (!request.email) {
    throw new BadRequestException(
      'Lead must have a valid email address before creating a patient portal account.',
    );
  }

  let patientId: string;
  let generatedPassword: string | null = null;

  if (existingProfile) {
    patientId = existingProfile.id;
  } else {
    generatedPassword = randomBytes(9).toString('base64url') + 'A1!';
    const { data: created, error } = await supabase.admin.auth.admin.createUser(
      {
        email: request.email,
        password: generatedPassword,
        email_confirm: true,
        user_metadata: {
          role: ProfileRole.PATIENT,
          full_name: request.name,
        },
      },
    );
    if (error || !created?.user) {
      throw new ForbiddenException(
        error?.message || 'Failed to create patient account',
      );
    }
    patientId = created.user.id;
  }

  const profileUpdates: Record<string, string> = {};
  if (request.mobile) profileUpdates.phone = request.mobile;
  if (request.country) profileUpdates.country = request.country;
  if (request.currency) profileUpdates.currency = request.currency;
  if (Object.keys(profileUpdates).length > 0) {
    await supabase.admin
      .from('profiles')
      .update(profileUpdates)
      .eq('id', patientId);
  }

  const effectiveDate =
    overrideDate ||
    request.preferred_date ||
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const effectiveTime = overrideTime || request.preferred_time || '10:00 AM';

  let appointment: any = null;
  const { data: existingAppt } = await supabase.admin
    .from('appointments')
    .select('id, status')
    .eq('patient_id', request.patient_id || patientId)
    .eq('doctor_id', targetDoctorId)
    .eq('scheduled_date', effectiveDate)
    .in('status', [
      AppointmentStatus.REQUESTED,
      AppointmentStatus.APPROVED,
      AppointmentStatus.UPCOMING,
      'Hold',
    ])
    .maybeSingle();

  if (existingAppt) {
    if (
      existingAppt.status === AppointmentStatus.REQUESTED &&
      appointmentsService &&
      actorKind === 'doctor'
    ) {
      appointment = await appointmentsService.updateStatus(
        actorUser,
        existingAppt.id,
        AppointmentStatus.APPROVED,
      );
    } else if (existingAppt.status === AppointmentStatus.REQUESTED) {
      const { data: approvedRow } = await supabase.admin
        .from('appointments')
        .update({ status: AppointmentStatus.APPROVED })
        .eq('id', existingAppt.id)
        .select()
        .maybeSingle();
      appointment = approvedRow || existingAppt;
    } else {
      appointment = existingAppt;
    }
  } else {
    const doctorResolved = resolveCountryCurrency(
      doctor?.currency || doctor?.country,
    );
    const doctorCurrency = doctorResolved.currency;
    let doctorBaseFee = Number(doctor?.consultation_fee || 0);
    if (doctorBaseFee <= 0) {
      doctorBaseFee = doctorCurrency === 'INR' ? 799 : 29;
    }
    const patientResolved = resolveCountryCurrency(request.country || 'IN');
    const patientCurrency = patientResolved.currency;

    let exchangeRate = 1.0;
    let rateSource = 'healnari_treasury_matrix_v1';
    let rateTimestamp = new Date().toISOString();
    let patientPayableAmount = doctorBaseFee;

    if (doctorCurrency !== patientCurrency) {
      const quote = fxRateService.getExchangeRate(
        doctorCurrency,
        patientCurrency,
      );
      exchangeRate = quote.rate;
      rateSource = quote.source;
      rateTimestamp = quote.timestamp;
      patientPayableAmount = fxRateService.roundAmount(
        doctorBaseFee * exchangeRate,
        patientCurrency,
      );
    } else {
      patientPayableAmount = fxRateService.roundAmount(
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

    const notesWithLock = embedPricingLock(
      request.concern || request.notes,
      pricingLock,
    );

    const { data: createdAppt, error: insertError } = await supabase.admin
      .from('appointments')
      .insert({
        patient_id: request.patient_id || patientId,
        doctor_id: targetDoctorId,
        specialty: doctor?.specialty || request.specialty_recommendation,
        type: AppointmentType.VIDEO,
        scheduled_date: effectiveDate,
        scheduled_time: effectiveTime,
        reason: request.concern || 'Consultation request',
        notes: notesWithLock,
        status: AppointmentStatus.APPROVED,
        country: patientResolved.country,
        currency: patientCurrency,
      })
      .select()
      .maybeSingle();

    if (insertError) {
      if (insertError.code === '23505') {
        throw new ConflictException(
          'An appointment already exists for this time slot.',
        );
      }
      throw insertError;
    }
    appointment = createdAppt;
  }

  const { data: firstUpdated, error: updateErr } = await supabase.admin
    .from('consultation_requests')
    .update({
      status: 'Converted',
      doctor_id: targetDoctorId,
      patient_id: patientId,
      preferred_date: effectiveDate,
      preferred_time: effectiveTime,
      converted_appointment_id: appointment?.id || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', request.id)
    .select()
    .maybeSingle();

  let updated: any = firstUpdated;
  if (updateErr && isLeadMissingSchemaError(updateErr)) {
    const fallback = await supabase.admin
      .from('consultation_requests')
      .update({
        status: 'Converted',
        doctor_id: targetDoctorId,
        patient_id: patientId,
      })
      .eq('id', request.id)
      .select()
      .maybeSingle();
    updated = fallback.data;
  }

  await recordLeadActivity(supabase, {
    leadId: request.id,
    actorId: actorUser.id,
    actorName: actorUser.profile?.full_name || null,
    actorRole: actorKind,
    activityType: 'converted',
    note: `Converted to approved video consultation for ${effectiveDate} at ${effectiveTime} with ${doctor?.full_name || 'Specialist'}`,
    metadata: {
      appointmentId: appointment?.id || null,
      patientId,
      doctorId: targetDoctorId,
      previousStatus: request.status,
    },
  });

  if (generatedPassword && request.email) {
    let setupUrl = email.getUrl('/?auth=login');
    try {
      const { data: linkData } = await supabase.admin.auth.admin.generateLink({
        type: 'recovery',
        email: request.email,
        options: { redirectTo: email.getUrl('/reset-password') },
      });
      if (linkData?.properties?.action_link) {
        setupUrl = linkData.properties.action_link;
      }
    } catch {
      /* Fall back to sign-in portal URL */
    }

    await email
      .sendTemplateEmail({
        templateKey: 'patient_account_setup',
        to: request.email,
        variables: {
          patientName: request.name,
          email: request.email,
          setupUrl,
        },
        entityType: 'consultation_request',
        entityId: request.id,
        event: 'patient_account_provisioned',
      })
      .catch((err) => console.error('Failed to send account setup email', err));
  }

  if (request.email) {
    const isIndia = (request.country || '').toUpperCase().trim() === 'IN';
    const approvalAmount =
      Number(request.fee) > 0
        ? Number(request.fee)
        : Number(doctor?.consultation_fee) > 0
          ? Number(doctor?.consultation_fee)
          : isIndia
            ? 799
            : 29;

    await email
      .sendTemplateEmail({
        templateKey: 'consultation_request_accepted',
        to: request.email,
        variables: {
          patientName: request.name,
          doctorName: doctor?.full_name || 'Specialist',
          scheduledDate: effectiveDate,
          scheduledTime: effectiveTime,
          paymentUrl: email.getUrl(
            '/patient-dashboard/appointments?tab=action_required',
          ),
          amount: approvalAmount,
        },
        entityType: 'appointment',
        entityId: appointment?.id,
        event: 'consultation_approved',
      })
      .catch((err) => console.error('Failed to send approval email', err));
  }

  if (actorKind === 'admin' && targetDoctorId) {
    await notifications
      .create(targetDoctorId, {
        type: 'appointment_requested',
        title: 'Lead Converted by Care Team',
        message: `${request.name} was scheduled for ${effectiveDate} at ${effectiveTime} (awaiting patient payment).`,
        data: {
          entity_type: 'appointment',
          entity_id: appointment?.id,
          path: '/doctor-dashboard/appointments',
        },
      })
      .catch(() => {});
  }

  return { ...updated, appointment, emailSent: email.isConfigured };
}
