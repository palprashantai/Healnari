import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { EmailService } from '@/core/email/email.service';
import { NotificationsService } from '@/modules/notifications/services/notifications.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { AppointmentStatus } from '@/shared/interfaces/appointment.interface';
import { ERROR_MESSAGES } from '@/core/constants/errors.constant';
import { AuthUser } from '@/core/decorators/current-user.decorator';
import {
  ApproveConsultationRequestDto,
  ConsultationRequestDto,
  NewsletterSubscribeDto,
} from '@/modules/leads/controllers/leads.controller';
import { DoctorsService } from '@/modules/doctors/services/doctors.service';
import { AppointmentsService } from '@/modules/appointments/services/appointments.service';
import { FXRateService } from '@/core/fx/fx-rate.service';
import { resolveCountryCurrency } from '@/core/utils/currency-resolver.util';
import {
  OPEN_LEAD_STATUSES,
  convertConsultationRequestRecord,
  detectLeadPriority,
  findExistingPatientByContact,
  isLeadMissingSchemaError,
  recordLeadActivity,
} from '@/modules/leads/lead-crm.util';

@Injectable()
export class LeadsService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly notifications: NotificationsService,
    private readonly email: EmailService,
    private readonly doctorsService: DoctorsService,
    private readonly appointmentsService: AppointmentsService,
    private readonly fxRateService: FXRateService,
  ) {}

  private requireVerifiedDoctor(user: AuthUser) {
    if (user.profile.role !== ProfileRole.DOCTOR)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    if (!user.profile.kyc_verified)
      throw new ForbiddenException(ERROR_MESSAGES.DOCTOR_NOT_VERIFIED);
    if (user.profile.status && user.profile.status !== 'Active')
      throw new ForbiddenException('Doctor account is not active.');
  }

  async subscribeNewsletter(input: string | NewsletterSubscribeDto) {
    const email =
      typeof input === 'string'
        ? input.trim().toLowerCase()
        : input.email.trim().toLowerCase();
    const payload: Record<string, any> =
      typeof input === 'string'
        ? { email }
        : {
            email,
            source: input.source || 'footer_newsletter',
            lead_magnet: input.leadMagnet || null,
            status: 'Subscribed',
            name: input.name || null,
            concern: input.concern || null,
            updated_at: new Date().toISOString(),
          };
    try {
      let { data, error } = await this.supabase.admin
        .from('newsletter_subscribers')
        .upsert(payload, { onConflict: 'email' })
        .select()
        .maybeSingle();
      if (error && isLeadMissingSchemaError(error)) {
        const fallback = await this.supabase.admin
          .from('newsletter_subscribers')
          .upsert({ email }, { onConflict: 'email', ignoreDuplicates: true })
          .select()
          .maybeSingle();
        data = fallback.data;
        error = fallback.error;
      }
      if (error) throw error;
      return data || { email };
    } catch {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async checkExistingUser(email?: string, mobile?: string) {
    const existing = await findExistingPatientByContact(
      this.supabase,
      email,
      mobile,
    );
    return existing ? { exists: true } : null;
  }

  async createConsultationRequest(body: ConsultationRequestDto) {
    if (!body.doctorId && !body.specialtyRecommendation && !body.concern) {
      throw new BadRequestException(
        'Please select a doctor or describe your primary health concern.',
      );
    }

    try {
      let doctor: any = null;
      if (body.doctorId) {
        const { data } = await this.supabase.admin
          .from('profiles')
          .select(
            'id, full_name, email, specialty, currency, country, consultation_fee, kyc_verified, status',
          )
          .eq('id', body.doctorId)
          .eq('role', ProfileRole.DOCTOR)
          .maybeSingle();
        doctor = data;

        if (!doctor || !doctor.kyc_verified || doctor.status !== 'Active') {
          throw new NotFoundException(
            'Selected specialist is not currently accepting public bookings.',
          );
        }
      }

      const scheduledDate =
        body.preferredDate ||
        new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const scheduledTime = body.preferredTime || '10:00 AM';

      if (body.doctorId) {
        const availability = await this.doctorsService.getAvailableSlots(
          body.doctorId,
          scheduledDate,
        );
        if (!availability.availableSlots.includes(scheduledTime)) {
          throw new ForbiddenException(
            'The selected time slot is no longer available. Please choose another slot.',
          );
        }
      }

      // Idempotency guard: prevent duplicate flood when same email submits identical request within 10 minutes
      const tenMinutesAgoIso = new Date(
        Date.now() - 10 * 60 * 1000,
      ).toISOString();
      let dupQuery = this.supabase.admin
        .from('consultation_requests')
        .select('*')
        .eq('email', body.email)
        .eq('preferred_date', scheduledDate)
        .in('status', [...OPEN_LEAD_STATUSES])
        .gte('created_at', tenMinutesAgoIso)
        .limit(1);
      dupQuery = body.doctorId
        ? dupQuery.eq('doctor_id', body.doctorId)
        : dupQuery.is('doctor_id', null);
      const { data: recentDuplicate } = await dupQuery.maybeSingle();
      if (recentDuplicate) {
        return { ...recentDuplicate, deduplicated: true };
      }

      const doctorResolved = resolveCountryCurrency(
        doctor?.currency || doctor?.country,
      );
      const doctorCurrency = doctorResolved.currency;
      let doctorBaseFee = Number(doctor?.consultation_fee || 0);
      if (doctorBaseFee <= 0) {
        doctorBaseFee = doctorCurrency === 'INR' ? 799 : 29;
      }
      const patientResolved = resolveCountryCurrency(body.country || 'IN');
      const patientCurrency = patientResolved.currency;

      let patientPayableAmount = doctorBaseFee;
      if (doctorCurrency !== patientCurrency) {
        const quote = this.fxRateService.getExchangeRate(
          doctorCurrency,
          patientCurrency,
        );
        patientPayableAmount = this.fxRateService.roundAmount(
          doctorBaseFee * quote.rate,
          patientCurrency,
        );
      } else {
        patientPayableAmount = this.fxRateService.roundAmount(
          doctorBaseFee,
          patientCurrency,
        );
      }

      const priority = detectLeadPriority(
        body.concern,
        body.notes,
        body.priority,
      );
      const source = body.source || 'website';

      // QA-03 fix: Unauthenticated public lead forms MUST NOT create real
      // `appointments` on an existing patient's account or hijack identity
      // before authentication/doctor approval.
      const baseInsert = {
        name: body.name,
        email: body.email,
        age: body.age,
        mobile: body.mobile,
        concern: body.concern,
        specialty_recommendation: body.specialtyRecommendation,
        doctor_id: body.doctorId || null,
        patient_id: null,
        preferred_date: scheduledDate,
        preferred_time: scheduledTime,
        notes: body.notes,
        country: patientResolved.country,
        currency: patientCurrency,
        fee: patientPayableAmount,
        status: 'New',
      };

      const extendedInsert = {
        ...baseInsert,
        source,
        priority,
        utm_source: body.utmSource || null,
        utm_medium: body.utmMedium || null,
        utm_campaign: body.utmCampaign || null,
      };

      let { data: requestRow, error: insertErr } = await this.supabase.admin
        .from('consultation_requests')
        .insert(extendedInsert)
        .select()
        .maybeSingle();

      if (insertErr && isLeadMissingSchemaError(insertErr)) {
        const fallback = await this.supabase.admin
          .from('consultation_requests')
          .insert(baseInsert)
          .select()
          .maybeSingle();
        requestRow = fallback.data;
        insertErr = fallback.error;
      }

      if (insertErr || !requestRow) {
        throw insertErr || new Error('Failed to save consultation request');
      }

      await recordLeadActivity(this.supabase, {
        leadId: requestRow.id,
        activityType: 'created',
        note: `Lead captured via ${source}${doctor ? ` for ${doctor.full_name}` : ''}`,
        metadata: {
          source,
          priority,
          doctorId: body.doctorId || null,
        },
      });

      if (body.doctorId) {
        await this.notifications
          .create(body.doctorId, {
            type: 'appointment_requested',
            title: 'New Consultation Lead Received',
            message: `${body.name} submitted a consultation inquiry for ${scheduledDate} at ${scheduledTime}. Review in Patient Requests before confirming.`,
            data: {
              entity_type: 'consultation_request',
              entity_id: requestRow?.id,
              path: '/doctor-dashboard/requests',
            },
          })
          .catch(() => {});
      }

      if (body.email) {
        this.email
          .sendTemplateEmail({
            templateKey: 'consultation_request_received',
            to: body.email,
            variables: {
              patientName: body.name,
              doctorName: doctor?.full_name || 'HealNari Care Team',
              scheduledDate,
              scheduledTime,
              dashboardUrl: this.email.getUrl('/?auth=login'),
            },
            entityType: 'consultation_request',
            entityId: requestRow?.id,
            event: 'consultation_request_submitted',
          })
          .catch(() => {});
      }

      if (doctor?.email) {
        this.email
          .sendTemplateEmail({
            templateKey: 'consultation_request_doctor',
            to: doctor.email,
            variables: {
              doctorName: doctor.full_name || 'Doctor',
              patientName: body.name,
              scheduledDate,
              scheduledTime,
              concern: body.concern || 'General Consultation Request',
              dashboardUrl: this.email.getUrl('/doctor-dashboard/requests'),
            },
            entityType: 'consultation_request',
            entityId: requestRow?.id,
            event: 'consultation_request_received_doctor',
          })
          .catch(() => {});
      }

      return requestRow;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ForbiddenException ||
        error instanceof BadRequestException ||
        error instanceof ConflictException
      ) {
        throw error;
      }
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getMyConsultationRequests(user: AuthUser) {
    this.requireVerifiedDoctor(user);
    try {
      const { data } = await this.supabase.admin
        .from('consultation_requests')
        .select()
        .eq('doctor_id', user.id)
        .order('created_at', { ascending: false });
      return data || [];
    } catch {
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async approveConsultationRequest(
    user: AuthUser,
    id: string,
    body?: ApproveConsultationRequestDto,
  ) {
    this.requireVerifiedDoctor(user);
    try {
      const { data: request } = await this.supabase.admin
        .from('consultation_requests')
        .select()
        .eq('id', id)
        .maybeSingle();
      if (!request) {
        throw new NotFoundException('Consultation request not found');
      }
      if (request.doctor_id !== user.id) {
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
      }

      return await convertConsultationRequestRecord(
        {
          supabase: this.supabase,
          email: this.email,
          fxRateService: this.fxRateService,
          notifications: this.notifications,
          appointmentsService: this.appointmentsService,
        },
        {
          actorUser: user,
          actorKind: 'doctor',
          request,
          targetDoctorId: user.id,
          overrideDate: body?.scheduledDate,
          overrideTime: body?.scheduledTime,
        },
      );
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ForbiddenException ||
        error instanceof ConflictException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async declineConsultationRequest(
    user: AuthUser,
    id: string,
    reason?: string,
  ) {
    this.requireVerifiedDoctor(user);
    try {
      const { data: request } = await this.supabase.admin
        .from('consultation_requests')
        .select()
        .eq('id', id)
        .maybeSingle();
      if (!request) {
        throw new NotFoundException('Consultation request not found');
      }
      if (request.doctor_id !== user.id) {
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
      }

      if (!OPEN_LEAD_STATUSES.includes(request.status)) return request;

      const cleanReason = reason?.trim() || null;
      let { data: updated, error: updateErr } = await this.supabase.admin
        .from('consultation_requests')
        .update({
          status: 'Closed',
          closed_reason: cleanReason,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .in('status', [...OPEN_LEAD_STATUSES])
        .select()
        .maybeSingle();

      if (updateErr && isLeadMissingSchemaError(updateErr)) {
        const fallback = await this.supabase.admin
          .from('consultation_requests')
          .update({ status: 'Closed' })
          .eq('id', id)
          .in('status', [...OPEN_LEAD_STATUSES])
          .select()
          .maybeSingle();
        updated = fallback.data;
        updateErr = fallback.error;
      }

      if (updateErr) throw updateErr;
      if (!updated) return request;

      await recordLeadActivity(this.supabase, {
        leadId: id,
        actorId: user.id,
        actorName: user.profile?.full_name || null,
        actorRole: 'doctor',
        activityType: 'declined',
        note: cleanReason || 'Doctor declined consultation request',
        metadata: { previousStatus: request.status },
      });

      if (request.patient_id) {
        await this.supabase.admin
          .from('appointments')
          .update({
            status: AppointmentStatus.CANCELLED,
            cancelled_by: user.id,
            cancelled_at: new Date().toISOString(),
            cancellation_reason:
              cleanReason || 'Doctor declined consultation request',
          })
          .eq('patient_id', request.patient_id)
          .eq('doctor_id', user.id)
          .eq('scheduled_date', request.preferred_date)
          .eq('status', AppointmentStatus.REQUESTED);
      }

      if (request.email) {
        this.email
          .sendTemplateEmail({
            templateKey: 'consultation_request_rejected',
            to: request.email,
            variables: {
              patientName: request.name,
              doctorName: user.profile.full_name || 'Specialist',
              preferredDate: request.preferred_date || 'your requested time',
              findDoctorUrl: this.email.getUrl('/doctors'),
            },
            entityType: 'consultation_request',
            entityId: id,
            event: 'consultation_declined',
          })
          .catch((err) => console.error('Failed to send decline email', err));
      }

      return updated;
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }
      throw new InternalServerErrorException(
        ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /** Check if a specialist email is already in profiles or provider_applications. */
  async checkProviderEmail(email: string) {
    if (!email) return { exists: false };
    const cleanEmail = email.trim().toLowerCase();

    // 1. Check profiles (registered doctor or patient)
    const { data: profile } = await this.supabase.admin
      .from('profiles')
      .select('id, role, full_name')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (profile) {
      if (profile.role === ProfileRole.DOCTOR) {
        return {
          exists: true,
          reason: 'doctor_account_exists',
          message:
            'A doctor account with this email address already exists. Please sign in to access your doctor dashboard or reset your password.',
        };
      } else {
        return {
          exists: true,
          reason: 'account_exists',
          message:
            'An account with this email address is already registered on HealNari. Please sign in or use a different professional work email.',
        };
      }
    }

    // 2. Check provider_applications (pending, reviewing or approved)
    const { data: app } = await this.supabase.admin
      .from('provider_applications')
      .select('id, status, submitted_at')
      .ilike('email', cleanEmail)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (app) {
      if (app.status === 'pending' || app.status === 'reviewing') {
        return {
          exists: true,
          reason: 'application_pending',
          message:
            'An application with this email address has already been submitted and is currently under review by our medical credentialing team.',
        };
      }
      if (app.status === 'approved') {
        return {
          exists: true,
          reason: 'application_approved',
          message:
            'Your provider application with this email address has already been approved! Please check your inbox for login credentials or sign in.',
        };
      }
    }

    return { exists: false };
  }

  /** Submit a specialist provider application from the public landing page.
   *  Stores the application in provider_applications and sends admin notification. */
  async submitProviderApplication(body: {
    fullName: string;
    email: string;
    phone: string;
    countryCode?: string;
    regNo: string;
    medicalCouncil: string;
    specialty: string;
    experienceYears: string;
    consultationFee?: string;
    clinicName?: string;
    licenseFileName?: string;
    licenseFileSize?: string;
    licenseFileType?: string;
    licenseFileUrl?: string;
  }) {
    const cleanEmail = (body.email || '').trim().toLowerCase();

    // Proactively check if email already exists in profiles or applications
    const checkResult = await this.checkProviderEmail(cleanEmail);
    if (checkResult.exists) {
      throw new ConflictException(checkResult.message);
    }

    try {
      const { data, error } = await this.supabase.admin
        .from('provider_applications')
        .insert({
          full_name: body.fullName,
          email: cleanEmail,
          phone: body.phone,
          country_code: body.countryCode || 'IN',
          registration_no: body.regNo,
          medical_council: body.medicalCouncil,
          specialty: body.specialty,
          experience_years: body.experienceYears,
          consultation_fee: body.consultationFee || null,
          clinic_name: body.clinicName || null,
          license_file_name: body.licenseFileName || null,
          license_file_size: body.licenseFileSize || null,
          license_file_type: body.licenseFileType || null,
          license_file_url: body.licenseFileUrl || null,
          status: 'pending',
        })
        .select()
        .single();

      if (error) {
        if (
          error.code === '23505' ||
          error.message?.toLowerCase().includes('duplicate') ||
          error.message?.toLowerCase().includes('already exists')
        ) {
          throw new ConflictException(
            'An application or account with this email address already exists. Please sign in or use a different email.',
          );
        }
        throw new InternalServerErrorException(
          'Unable to submit application at this time. Please try again shortly.',
        );
      }

      // Best-effort: send admin notification email asynchronously in background
      this.email
        .sendTemplateEmail({
          to: process.env.ADMIN_EMAIL || 'admin@healnari.com',
          templateKey: 'admin_provider_application',
          variables: {
            doctorName: body.fullName,
            specialty: body.specialty,
            country: body.countryCode,
            email: cleanEmail,
            phone: body.phone,
            regNo: body.regNo,
            applicationId: data.id,
          },
        })
        .catch(() => {});

      return { id: data.id, status: data.status };
    } catch (error) {
      if (
        error instanceof ConflictException ||
        error instanceof BadRequestException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }
      throw new InternalServerErrorException(
        error?.message || ERROR_MESSAGES.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
