import { randomBytes } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PatientRecord } from '@/shared/interfaces/patient-record.interface';
import { VitalKey } from '@/shared/interfaces/vitals-log.interface';
import { Profile, ProfileRole } from '@/shared/interfaces/profile.interface';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { EmailService } from '@/core/email/email.service';
import { AuthUser } from '@/core/decorators/current-user.decorator';
import { ERROR_MESSAGES, ERROR_CODES } from '@/core/constants/errors.constant';
import {
  computeFertilityPrediction,
  computeQuickEstimate,
} from '@/modules/patients/services/fertility-prediction.util';
import {
  CreatePatientDto,
  InviteConnectionDto,
  JoinWaitlistDto,
  LogCycleDto,
  LogLifestyleDto,
  LogVitalDto,
  QuickFertilityEstimateDto,
  UpdateConnectionPermissionsDto,
  UpdatePatientDto,
} from '@/modules/patients/controllers/patients.controller';

const VITAL_KEYS: VitalKey[] = [
  'weight',
  'bp',
  'sugar',
  'sleep',
  'hirsutism',
  'bbt',
  'lh',
  'hotflashes',
  'mfg_score',
  'systolic',
  'diastolic',
  'fasting_glucose',
  'postprandial_glucose',
];

import { AnalyticsService } from '@/modules/admin/services/analytics.service';

@Injectable()
export class PatientsService {
  private readonly logger = new Logger(PatientsService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly analyticsService: AnalyticsService,
    private readonly email: EmailService,
  ) {}

  private requireDatabaseResult(error: any, operation: string) {
    if (!error) return;
    this.logger.error(`${operation}: ${error.message || 'database error'}`);
    throw new InternalServerErrorException(
      'Unable to complete this patient operation. Please retry.',
    );
  }

  async getMyAnalytics(user: AuthUser) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    return this.analyticsService.getPatientActivityAnalytics(user.id);
  }

  private requireDoctor(user: AuthUser) {
    if (user.profile.role !== ProfileRole.DOCTOR)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
  }

  /** Doctor role alone isn't enough to read/write other people's PHI — the
   * account must also be admin-verified (see DoctorsService.verifyKyc). */
  private requireVerifiedDoctor(user: AuthUser) {
    this.requireDoctor(user);
    if (!user.profile.kyc_verified)
      throw new ForbiddenException(ERROR_MESSAGES.DOCTOR_NOT_VERIFIED);
    if (user.profile.status && user.profile.status !== 'Active')
      throw new ForbiddenException('Doctor account is not active.');
  }

  /** Verified-doctor role alone used to be treated as "may reach any
   * patient" — fixed per AUDIT_REPORT.md SEC-1. Mirrors
   * RecordsService.hasCareRelationship() — kept as a separate copy rather
   * than a shared base class, matching how requireVerifiedDoctor is already
   * duplicated between these two services in this codebase. */
  private async hasCareRelationship(
    doctorId: string,
    patientId: string,
  ): Promise<boolean> {
    const [appointmentResult, recordResult] = await Promise.all([
      this.supabase.admin
        .from('appointments')
        .select('id', { count: 'exact', head: true })
        .is('deleted_at', null)
        .eq('doctor_id', doctorId)
        .eq('patient_id', patientId),
      this.supabase.admin
        .from('patient_records')
        .select('created_by_doctor_id')
        .is('deleted_at', null)
        .eq('patient_id', patientId)
        .maybeSingle(),
    ]);
    if (appointmentResult.error || recordResult.error) {
      this.logger.error(
        `Failed to verify doctor-patient relationship: ${appointmentResult.error?.message || recordResult.error?.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to verify patient access. Please retry.',
      );
    }
    const apptCount = appointmentResult.count;
    const record = recordResult.data;
    if ((apptCount || 0) > 0) return true;
    return record?.created_by_doctor_id === doctorId;
  }

  private async assemble(profile: Profile, record: PatientRecord | null) {
    const [medsRes, reportsRes, notesRes, paymentsRes, vitalsRes] =
      await Promise.all([
        this.supabase.admin
          .from('prescriptions')
          .select()
          .is('deleted_at', null)
          .eq('patient_id', profile.id)
          .order('created_at', { ascending: false }),
        this.supabase.admin
          .from('lab_reports')
          .select()
          .is('deleted_at', null)
          .eq('patient_id', profile.id)
          .order('created_at', { ascending: false }),
        this.supabase.admin
          .from('clinical_notes')
          .select()
          .is('deleted_at', null)
          .eq('patient_id', profile.id)
          .order('created_at', { ascending: false }),
        this.supabase.admin
          .from('payments')
          .select()
          .eq('patient_id', profile.id)
          .order('created_at', { ascending: false }),
        this.supabase.admin
          .from('vitals_logs')
          .select()
          .eq('patient_id', profile.id)
          .order('logged_at', { ascending: false }),
      ]);
    const recordError =
      medsRes.error ||
      reportsRes.error ||
      notesRes.error ||
      paymentsRes.error ||
      vitalsRes.error;
    if (recordError) {
      this.logger.error(
        `Failed to assemble patient chart for ${profile.id}: ${recordError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to load the complete patient chart. Please retry.',
      );
    }
    const prescriptions = medsRes.data || [];
    const notes = notesRes.data || [];
    const latestVitals: Record<string, string> = {};
    (vitalsRes.data || []).forEach((v: any) => {
      if (v.vital_key && !latestVitals[v.vital_key]) {
        latestVitals[v.vital_key] = v.value;
      }
    });

    // Attach the real prescribing/authoring doctor's name (+ specialty/reg no,
    // for a proper prescription letterhead) — some legacy rows have no
    // doctor_id (see records.service.ts), so those fall back to a generic label.
    const doctorIds = [
      ...new Set(
        [
          ...prescriptions.map((p) => p.doctor_id),
          ...notes.map((n) => n.doctor_id),
        ].filter(Boolean),
      ),
    ];
    let doctorById = new Map<
      string,
      {
        full_name: string;
        specialty: string | null;
        registration_no: string | null;
      }
    >();
    if (doctorIds.length) {
      const { data: doctors, error: doctorError } = await this.supabase.admin
        .from('profiles')
        .select('id, full_name, specialty, registration_no')
        .in('id', doctorIds);
      this.requireDatabaseResult(
        doctorError,
        'Failed to load chart clinician profiles',
      );
      doctorById = new Map((doctors || []).map((d) => [d.id, d]));
    }

    return {
      profile,
      record,
      prescriptions: prescriptions.map((p) => ({
        ...p,
        doctor_name:
          (p.doctor_id && doctorById.get(p.doctor_id)?.full_name) ||
          'Your Doctor',
        doctor_specialty:
          (p.doctor_id && doctorById.get(p.doctor_id)?.specialty) || null,
        doctor_registration_no:
          (p.doctor_id && doctorById.get(p.doctor_id)?.registration_no) || null,
      })),
      lab_reports: reportsRes.data || [],
      clinical_notes: notes.map((n) => ({
        ...n,
        doctor_name:
          (n.doctor_id && doctorById.get(n.doctor_id)?.full_name) ||
          'Your Doctor',
      })),
      payments: paymentsRes.data || [],
      vitals: latestVitals,
    };
  }

  async list(user: AuthUser) {
    this.requireVerifiedDoctor(user);

    const { data, error } = await this.supabase.admin.rpc(
      'get_doctor_patients',
      { p_doctor_id: user.id },
    );
    if (error) {
      this.logger.error(
        `Failed to load patient list for doctor ${user.id}: ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to load your patient list. Please retry.',
      );
    }
    if (!data || !data.length) return [];

    // Collect all unique doctor IDs to fetch doctor profiles once
    const allDoctorIds = new Set<string>();
    data.forEach((row) => {
      (row.prescriptions || []).forEach((p: any) => {
        if (p.doctor_id) allDoctorIds.add(p.doctor_id);
      });
      (row.clinical_notes || []).forEach((n: any) => {
        if (n.doctor_id) allDoctorIds.add(n.doctor_id);
      });
    });

    let doctorById = new Map<string, any>();
    if (allDoctorIds.size > 0) {
      const { data: doctors, error: doctorError } = await this.supabase.admin
        .from('profiles')
        .select('id, full_name, specialty, registration_no')
        .in('id', Array.from(allDoctorIds));
      this.requireDatabaseResult(
        doctorError,
        'Failed to load patient-list clinician profiles',
      );
      doctorById = new Map((doctors || []).map((d) => [d.id, d]));
    }

    return data.map((row) => ({
      profile: row.profile,
      record: row.record,
      prescriptions: (row.prescriptions || []).map((p: any) => ({
        ...p,
        doctor_name:
          (p.doctor_id && doctorById.get(p.doctor_id)?.full_name) ||
          'Your Doctor',
        doctor_specialty:
          (p.doctor_id && doctorById.get(p.doctor_id)?.specialty) || null,
        doctor_registration_no:
          (p.doctor_id && doctorById.get(p.doctor_id)?.registration_no) || null,
      })),
      lab_reports: row.lab_reports || [],
      clinical_notes: (row.clinical_notes || []).map((n: any) => ({
        ...n,
        doctor_name:
          (n.doctor_id && doctorById.get(n.doctor_id)?.full_name) ||
          'Your Doctor',
      })),
      payments: row.payments || [],
    }));
  }

  async create(user: AuthUser, body: CreatePatientDto) {
    this.requireVerifiedDoctor(user);

    const rawEmail = body.email ? body.email.trim().toLowerCase() : null;
    const rawPhone = body.phone ? body.phone.trim() : null;
    if (!rawEmail && !rawPhone) {
      throw new BadRequestException(
        'Provide either a phone number or an email address to add an offline patient.',
      );
    }

    // Reuse an existing patient profile instead of failing for returning walk-ins,
    // while strictly enforcing cross-doctor PHI isolation (never expose another doctor's notes/Rx/labs).
    if (rawEmail) {
      const { data: existingByEmail } = await this.supabase.admin
        .from('profiles')
        .select('*')
        .ilike('email', rawEmail)
        .maybeSingle();
      if (existingByEmail) {
        if (existingByEmail.role !== ProfileRole.PATIENT) {
          throw new ConflictException({
            message:
              'This email address belongs to a doctor, staff, or admin account.',
            errorCode: ERROR_CODES.CONFLICT_DUPLICATE_EMAIL,
          });
        }
        const hasRel = await this.hasCareRelationship(
          user.id,
          existingByEmail.id,
        );
        if (hasRel) {
          const { data: rec } = await this.supabase.admin
            .from('patient_records')
            .select()
            .eq('patient_id', existingByEmail.id)
            .is('deleted_at', null)
            .maybeSingle();
          return this.assemble(existingByEmail as Profile, rec || null);
        }
        return {
          profile: {
            id: existingByEmail.id,
            role: existingByEmail.role,
            full_name: existingByEmail.full_name,
            phone: existingByEmail.phone || null,
            email: existingByEmail.email || null,
            avatar_url: existingByEmail.avatar_url || null,
          },
          record: null,
          prescriptions: [],
          lab_reports: [],
          clinical_notes: [],
          payments: [],
          vitals: {},
          existingExternalPatient: true,
        };
      }
    }

    if (rawPhone) {
      const { data: existingByPhone } = await this.supabase.admin
        .from('profiles')
        .select('*')
        .eq('phone', rawPhone)
        .eq('role', ProfileRole.PATIENT)
        .maybeSingle();
      if (existingByPhone) {
        const hasRel = await this.hasCareRelationship(
          user.id,
          existingByPhone.id,
        );
        if (hasRel) {
          const { data: rec } = await this.supabase.admin
            .from('patient_records')
            .select()
            .eq('patient_id', existingByPhone.id)
            .is('deleted_at', null)
            .maybeSingle();
          return this.assemble(existingByPhone as Profile, rec || null);
        }
        return {
          profile: {
            id: existingByPhone.id,
            role: existingByPhone.role,
            full_name: existingByPhone.full_name,
            phone: existingByPhone.phone || null,
            avatar_url: existingByPhone.avatar_url || null,
          },
          record: null,
          prescriptions: [],
          lab_reports: [],
          clinical_notes: [],
          payments: [],
          vitals: {},
          existingExternalPatient: true,
        };
      }
    }

    const email =
      rawEmail ||
      `walkin.${randomBytes(6).toString('hex')}@patient.healnari.local`;
    const password = randomBytes(12).toString('base64url') + 'A1!';
    const { data, error } = await this.supabase.admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { role: ProfileRole.PATIENT, full_name: body.name },
    });
    if (!error && !data?.user) {
      throw new InternalServerErrorException(
        'Patient account creation did not return an account. Please retry.',
      );
    }
    if (error) {
      const errMsg = (error.message || '').toLowerCase();
      if (
        errMsg.includes('already') ||
        errMsg.includes('registered') ||
        errMsg.includes('exists') ||
        errMsg.includes('duplicate')
      ) {
        throw new ConflictException({
          message:
            'A patient with this email address already exists in the system.',
          errorCode: ERROR_CODES.CONFLICT_DUPLICATE_EMAIL,
        });
      }
      this.logger.error(
        `Failed to create patient user: ${error.message}`,
        error,
      );
      throw new BadRequestException({
        message:
          'Failed to create patient account. Please verify patient information and try again.',
        errorCode: ERROR_CODES.BAD_REQUEST,
      });
    }

    let createdProfile: Profile | null = null;
    let setupEmailDelivered = false;
    try {
      if (rawPhone || body.bloodGroup) {
        const { error: updateProfileError } = await this.supabase.admin
          .from('profiles')
          .update({ phone: rawPhone })
          .eq('id', data.user.id);
        this.requireDatabaseResult(
          updateProfileError,
          'Failed to update new patient profile',
        );
      }
      // Registering this patient is what establishes the care relationship —
      // there's no appointment yet, so without this the doctor who just
      // created the patient couldn't open the record they were just filling
      // in (see AUDIT_REPORT.md SEC-1 / hasCareRelationship()).
      const { data: linkedRecord, error: updateRecordError } =
        await this.supabase.admin
          .from('patient_records')
          .update({
            ...(body.bloodGroup ? { blood_group: body.bloodGroup } : {}),
            created_by_doctor_id: user.id,
          })
          .eq('patient_id', data.user.id)
          .select('patient_id')
          .maybeSingle();
      this.requireDatabaseResult(
        updateRecordError,
        'Failed to establish patient care relationship',
      );
      if (!linkedRecord)
        throw new InternalServerErrorException(
          'Patient record was not available to establish care. Please retry.',
        );

      if (rawEmail) {
        const { data: setupLink, error: setupLinkError } =
          await this.supabase.admin.auth.admin.generateLink({
            type: 'recovery',
            email: rawEmail,
            options: { redirectTo: this.email.getUrl('/reset-password') },
          });
        if (setupLinkError || !setupLink?.properties?.action_link) {
          this.logger.error(
            `Patient account created but password setup link failed for ${data.user.id}: ${setupLinkError?.message || 'missing action link'}`,
          );
          throw new InternalServerErrorException(
            'Patient account was created but password setup could not be sent. Use password recovery to activate it.',
          );
        }
        const setupEmailSent = await this.email.sendTemplateEmail({
          templateKey: 'patient_account_setup',
          to: rawEmail,
          variables: {
            patientName: body.name,
            setupUrl: setupLink.properties.action_link,
          },
          entityType: 'patient',
          entityId: data.user.id,
          event: 'patient_account_created',
        });
        if (!setupEmailSent) {
          this.logger.error(
            `Patient account created but setup email failed for ${data.user.id}`,
          );
          throw new InternalServerErrorException(
            'Patient account was created but password setup email could not be sent. Use password recovery to activate it.',
          );
        }
        setupEmailDelivered = true;
      }

      const { data: profile, error: profileReadError } =
        await this.supabase.admin
          .from('profiles')
          .select()
          .eq('id', data.user.id)
          .maybeSingle();
      const { data: record, error: recordReadError } = await this.supabase.admin
        .from('patient_records')
        .select()
        .eq('patient_id', data.user.id)
        .is('deleted_at', null)
        .maybeSingle();
      if (profileReadError || !profile || recordReadError) {
        this.requireDatabaseResult(
          profileReadError,
          'Failed to load newly created patient profile',
        );
        this.requireDatabaseResult(
          recordReadError,
          'Failed to load newly created patient record',
        );
        throw new InternalServerErrorException(
          'The patient profile was not created correctly. Please retry.',
        );
      }
      createdProfile = profile;

      return this.assemble(profile, record || null);
    } catch (err: any) {
      if (!createdProfile && !setupEmailDelivered) {
        const { error: cleanupError } =
          await this.supabase.admin.auth.admin.deleteUser(data.user.id);
        if (cleanupError)
          this.logger.error(
            `Failed to remove partial patient account ${data.user.id}: ${cleanupError.message}`,
          );
      }
      throw err;
    }
  }

  async getOwn(user: AuthUser) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    const { data: record, error } = await this.supabase.admin
      .from('patient_records')
      .select()
      .eq('patient_id', user.id)
      .is('deleted_at', null)
      .maybeSingle();
    this.requireDatabaseResult(error, 'Failed to load patient record');
    return this.assemble(user.profile, record || null);
  }

  async getOwnAuditLogs(user: AuthUser) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data, error } = await this.supabase.admin
      .from('phi_audit_logs')
      .select(
        `
        id, actor_id, actor_role, action, resource, status, ip_address, created_at,
        actor:profiles!phi_audit_logs_actor_id_fkey(full_name)
      `,
      )
      .eq('target_patient_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      this.logger.error(
        `Failed to fetch audit logs for patient ${user.id}: ${error.message}`,
        error,
      );
      throw new InternalServerErrorException(
        'Unable to load your access history. Please retry.',
      );
    }
    return data || [];
  }

  async update(user: AuthUser, patientId: string, body: UpdatePatientDto) {
    if (user.id !== patientId) {
      this.requireVerifiedDoctor(user);
      if (!(await this.hasCareRelationship(user.id, patientId)))
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    const { data: profile, error: profileError } = await this.supabase.admin
      .from('profiles')
      .select()
      .eq('id', patientId)
      .eq('role', ProfileRole.PATIENT)
      .maybeSingle();
    this.requireDatabaseResult(
      profileError,
      'Failed to load patient profile for update',
    );
    if (!profile) throw new NotFoundException(ERROR_MESSAGES.PATIENT_NOT_FOUND);

    if (body.name !== undefined) {
      const { error } = await this.supabase.admin
        .from('profiles')
        .update({ full_name: body.name })
        .eq('id', patientId);
      this.requireDatabaseResult(error, 'Failed to update patient name');
    }
    if (body.phone !== undefined) {
      const { error } = await this.supabase.admin
        .from('profiles')
        .update({ phone: body.phone })
        .eq('id', patientId);
      this.requireDatabaseResult(error, 'Failed to update patient phone');
    }

    const recordPatch: any = {};
    if (body.dob !== undefined) recordPatch.dob = body.dob;
    if (body.bloodGroup !== undefined)
      recordPatch.blood_group = body.bloodGroup;
    if (body.heightCm !== undefined)
      recordPatch.height_cm = String(body.heightCm);
    if (body.weightKg !== undefined)
      recordPatch.weight_kg = String(body.weightKg);
    if (body.city !== undefined) recordPatch.city = body.city;
    if (body.allergies !== undefined) recordPatch.allergies = body.allergies;
    if (body.chronicConditions !== undefined)
      recordPatch.chronic_conditions = body.chronicConditions;
    if (body.lifeStageMode !== undefined)
      recordPatch.life_stage_mode = body.lifeStageMode;
    if (body.currencyPreference !== undefined)
      recordPatch.currency_preference = body.currencyPreference;
    if (body.lutealPhaseDays !== undefined)
      recordPatch.luteal_phase_days = body.lutealPhaseDays;
    if (Object.keys(recordPatch).length > 0) {
      const { error } = await this.supabase.admin
        .from('patient_records')
        .update(recordPatch)
        .eq('patient_id', patientId);
      this.requireDatabaseResult(error, 'Failed to update patient record');
    }

    if (body.bp) {
      const { error } = await this.supabase.admin.from('vitals_logs').insert({
        patient_id: patientId,
        vital_key: 'bp',
        value: body.bp,
        unit: 'mmHg',
      });
      this.requireDatabaseResult(
        error,
        'Failed to store patient blood pressure',
      );
    }
    if (body.pulse) {
      const { error } = await this.supabase.admin.from('vitals_logs').insert({
        patient_id: patientId,
        vital_key: 'pulse',
        value: body.pulse,
        unit: 'bpm',
      });
      this.requireDatabaseResult(error, 'Failed to store patient pulse');
    }
    if (body.spo2) {
      const { error } = await this.supabase.admin.from('vitals_logs').insert({
        patient_id: patientId,
        vital_key: 'spo2',
        value: body.spo2,
        unit: '%',
      });
      this.requireDatabaseResult(
        error,
        'Failed to store patient oxygen saturation',
      );
    }
    if (body.bloodSugar) {
      const { error } = await this.supabase.admin.from('vitals_logs').insert({
        patient_id: patientId,
        vital_key: 'sugar',
        value: body.bloodSugar,
        unit: 'mg/dL',
      });
      this.requireDatabaseResult(error, 'Failed to store patient blood sugar');
    }

    const { data: updatedProfile, error: updatedProfileError } =
      await this.supabase.admin
        .from('profiles')
        .select()
        .eq('id', patientId)
        .maybeSingle();
    const { data: record, error: recordError } = await this.supabase.admin
      .from('patient_records')
      .select()
      .eq('patient_id', patientId)
      .is('deleted_at', null)
      .maybeSingle();
    this.requireDatabaseResult(
      updatedProfileError,
      'Failed to reload updated patient profile',
    );
    this.requireDatabaseResult(
      recordError,
      'Failed to reload updated patient record',
    );
    if (!updatedProfile)
      throw new NotFoundException(ERROR_MESSAGES.PATIENT_NOT_FOUND);

    return this.assemble(updatedProfile, record || null);
  }

  async getCycleLogs(user: AuthUser) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    const { data: logs, error } = await this.supabase.admin
      .from('cycle_logs')
      .select()
      .eq('patient_id', user.id)
      .is('deleted_at', null)
      .order('log_date', { ascending: false });
    this.requireDatabaseResult(error, 'Failed to load cycle logs');
    return logs || [];
  }

  async getFertilityPrediction(user: AuthUser) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const [logsResult, recordResult, baselineResult] = await Promise.all([
      this.supabase.admin
        .from('cycle_logs')
        .select('log_date, flow, bbt, lh_ratio, cervical_mucus')
        .eq('patient_id', user.id)
        .is('deleted_at', null)
        .order('log_date', { ascending: true }),
      this.supabase.admin
        .from('patient_records')
        .select('chronic_conditions, luteal_phase_days')
        .eq('patient_id', user.id)
        .is('deleted_at', null)
        .maybeSingle(),
      this.supabase.admin
        .from('cycle_prediction_baselines')
        .select('last_period_start, cycle_length_days, period_duration_days')
        .eq('patient_id', user.id)
        .maybeSingle(),
    ]);
    this.requireDatabaseResult(
      logsResult.error,
      'Failed to load cycle logs for prediction',
    );
    this.requireDatabaseResult(
      recordResult.error,
      'Failed to load patient history for prediction',
    );
    this.requireDatabaseResult(
      baselineResult.error,
      'Failed to load cycle baseline',
    );
    const logs = logsResult.data;
    const record = recordResult.data;

    const pcosFlag = (record?.chronic_conditions || []).some((c: string) =>
      /pcos|pcod/i.test(c),
    );
    const biomarkerLogs = (logs || [])
      .filter(
        (l: any) =>
          l.bbt != null || l.lh_ratio != null || l.cervical_mucus != null,
      )
      .map((l: any) => ({
        date: l.log_date,
        bbt: l.bbt != null ? Number(l.bbt) : undefined,
        lhRatio: l.lh_ratio != null ? Number(l.lh_ratio) : undefined,
        cervicalMucus: l.cervical_mucus,
      }));

    const prediction = computeFertilityPrediction(
      logs || [],
      pcosFlag,
      biomarkerLogs,
      record?.luteal_phase_days || 14,
    );
    if (
      prediction.classification === 'insufficient_data' &&
      baselineResult.data?.last_period_start &&
      baselineResult.data?.cycle_length_days &&
      baselineResult.data?.period_duration_days
    ) {
      return computeQuickEstimate(
        baselineResult.data.last_period_start,
        baselineResult.data.period_duration_days,
        baselineResult.data.cycle_length_days,
        pcosFlag,
        record?.luteal_phase_days || 14,
      );
    }
    return prediction;
  }

  /** Stores patient-reported baseline inputs separately from observed daily flow. */
  async quickFertilityEstimate(
    user: AuthUser,
    body: QuickFertilityEstimateDto,
  ) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data: record, error: recordError } = await this.supabase.admin
      .from('patient_records')
      .select('chronic_conditions, luteal_phase_days')
      .eq('patient_id', user.id)
      .is('deleted_at', null)
      .maybeSingle();
    this.requireDatabaseResult(
      recordError,
      'Failed to load patient history for estimate',
    );
    const { error: baselineError } = await this.supabase.admin
      .from('cycle_prediction_baselines')
      .upsert(
        {
          patient_id: user.id,
          last_period_start: body.lastPeriodStart,
          cycle_length_days: body.cycleLengthDays,
          period_duration_days: body.periodDurationDays,
        },
        { onConflict: 'patient_id' },
      );
    this.requireDatabaseResult(
      baselineError,
      'Failed to save cycle estimate inputs',
    );
    const pcosFlag = (record?.chronic_conditions || []).some((c: string) =>
      /pcos|pcod/i.test(c),
    );

    return computeQuickEstimate(
      body.lastPeriodStart,
      body.periodDurationDays,
      body.cycleLengthDays,
      pcosFlag,
      body.customLutealPhaseDays || record?.luteal_phase_days || 14,
    );
  }

  async logCycle(user: AuthUser, date: string, body: LogCycleDto) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data: log, error: logError } = await this.supabase.admin
      .from('cycle_logs')
      .select()
      .is('deleted_at', null)
      .eq('patient_id', user.id)
      .eq('log_date', date)
      .maybeSingle();
    this.requireDatabaseResult(logError, 'Failed to check existing cycle log');
    if (!log) {
      const { data: newLog, error: insertError } = await this.supabase.admin
        .from('cycle_logs')
        .insert({ patient_id: user.id, log_date: date, symptoms: [], ...body })
        .select()
        .is('deleted_at', null)
        .maybeSingle();
      this.requireDatabaseResult(insertError, 'Failed to save cycle log');
      if (!newLog)
        throw new InternalServerErrorException(
          'Cycle log was not saved. Please retry.',
        );
      return newLog;
    } else {
      const { data: updatedLog, error: updateError } = await this.supabase.admin
        .from('cycle_logs')
        .update(body)
        .eq('id', log.id)
        .select()
        .is('deleted_at', null)
        .maybeSingle();
      this.requireDatabaseResult(updateError, 'Failed to update cycle log');
      if (!updatedLog)
        throw new InternalServerErrorException(
          'Cycle log was not updated. Please retry.',
        );
      return updatedLog;
    }
  }

  async getVitals(user: AuthUser) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    const { data: logs, error } = await this.supabase.admin
      .from('vitals_logs')
      .select()
      .eq('patient_id', user.id)
      .order('logged_at', { ascending: false });
    this.requireDatabaseResult(error, 'Failed to load patient vitals');

    const out: Record<
      string,
      {
        value: string;
        unit: string;
        loggedAt: Date;
        previousValue: string | null;
      }
    > = {};
    (logs || []).forEach((l) => {
      if (!out[l.vital_key]) {
        out[l.vital_key] = {
          value: l.value,
          unit: l.unit,
          loggedAt: l.logged_at,
          previousValue: null,
        };
      } else if (out[l.vital_key].previousValue === null) {
        out[l.vital_key].previousValue = l.value;
      }
    });
    return out;
  }

  async logVital(user: AuthUser, key: string, body: LogVitalDto) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    if (!VITAL_KEYS.includes(key as VitalKey))
      throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST);

    const { data: previous, error: previousError } = await this.supabase.admin
      .from('vitals_logs')
      .select()
      .eq('patient_id', user.id)
      .eq('vital_key', key)
      .order('logged_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    this.requireDatabaseResult(
      previousError,
      'Failed to load previous patient vital',
    );

    const { data: created, error: insertError } = await this.supabase.admin
      .from('vitals_logs')
      .insert({
        patient_id: user.id,
        vital_key: key,
        value: body.value,
        unit: body.unit || '',
      })
      .select()
      .maybeSingle();
    this.requireDatabaseResult(insertError, 'Failed to save patient vital');
    if (!created)
      throw new InternalServerErrorException(
        'Patient vital was not saved. Please retry.',
      );

    return {
      value: created.value,
      unit: created.unit,
      loggedAt: created.logged_at,
      previousValue: previous?.value ?? null,
    };
  }

  async getLifestyleLogs(user: AuthUser) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    const { data: logs, error } = await this.supabase.admin
      .from('lifestyle_logs')
      .select()
      .eq('patient_id', user.id)
      .order('log_date', { ascending: false });
    this.requireDatabaseResult(error, 'Failed to load lifestyle logs');
    return logs || [];
  }

  async logLifestyle(user: AuthUser, date: string, body: LogLifestyleDto) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    const completedCount = Object.values(body.items).filter(Boolean).length;

    const { data: log, error: readError } = await this.supabase.admin
      .from('lifestyle_logs')
      .select()
      .eq('patient_id', user.id)
      .eq('log_date', date)
      .maybeSingle();
    this.requireDatabaseResult(
      readError,
      'Failed to check existing lifestyle log',
    );
    if (!log) {
      const { data: newLog, error: insertError } = await this.supabase.admin
        .from('lifestyle_logs')
        .insert({
          patient_id: user.id,
          log_date: date,
          items: body.items,
          completed_count: completedCount,
        })
        .select()
        .maybeSingle();
      this.requireDatabaseResult(insertError, 'Failed to save lifestyle log');
      if (!newLog)
        throw new InternalServerErrorException(
          'Lifestyle log was not saved. Please retry.',
        );
      return newLog;
    } else {
      const { data: updatedLog, error: updateError } = await this.supabase.admin
        .from('lifestyle_logs')
        .update({ items: body.items, completed_count: completedCount })
        .eq('id', log.id)
        .select()
        .maybeSingle();
      this.requireDatabaseResult(updateError, 'Failed to update lifestyle log');
      if (!updatedLog)
        throw new InternalServerErrorException(
          'Lifestyle log was not updated. Please retry.',
        );
      return updatedLog;
    }
  }

  async getCareConnections(user: AuthUser) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    const { data: connections, error } = await this.supabase.admin
      .from('care_connections')
      .select()
      .eq('patient_id', user.id)
      .order('created_at', { ascending: false });
    this.requireDatabaseResult(error, 'Failed to load care connections');
    return connections || [];
  }

  async inviteConnection(user: AuthUser, body: InviteConnectionDto) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data: existing, error: existingError } = await this.supabase.admin
      .from('care_connections')
      .select()
      .eq('patient_id', user.id)
      .eq('invitee_email', body.email)
      .maybeSingle();
    this.requireDatabaseResult(
      existingError,
      'Failed to check existing care invitation',
    );
    if (existing)
      throw new BadRequestException(ERROR_MESSAGES.CONNECTION_ALREADY_INVITED);

    const inviteeName = body.email
      .split('@')[0]
      .replace(/[._]/g, ' ')
      .replace(/\b\w/g, (l) => l.toUpperCase());

    const { data: created, error: insertError } = await this.supabase.admin
      .from('care_connections')
      .insert({
        patient_id: user.id,
        invitee_email: body.email,
        invitee_name: inviteeName,
        relation: body.relation,
        permissions: {
          cycleWindow: true,
          appointments: false,
          detailedRx: false,
        },
      })
      .select()
      .maybeSingle();
    this.requireDatabaseResult(insertError, 'Failed to create care invitation');
    if (!created)
      throw new InternalServerErrorException(
        'Care invitation was not created. Please retry.',
      );

    return created;
  }

  private async findOwnConnection(user: AuthUser, id: string) {
    const { data: connection, error } = await this.supabase.admin
      .from('care_connections')
      .select()
      .eq('id', id)
      .eq('patient_id', user.id)
      .maybeSingle();
    this.requireDatabaseResult(error, 'Failed to load care connection');
    if (!connection)
      throw new NotFoundException(ERROR_MESSAGES.CONNECTION_NOT_FOUND);
    return connection;
  }

  async updateConnectionPermissions(
    user: AuthUser,
    id: string,
    body: UpdateConnectionPermissionsDto,
  ) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    await this.findOwnConnection(user, id);

    const { data: updated, error } = await this.supabase.admin
      .from('care_connections')
      .update({ permissions: body.permissions })
      .eq('id', id)
      .select()
      .maybeSingle();
    this.requireDatabaseResult(
      error,
      'Failed to update care connection permissions',
    );
    if (!updated)
      throw new InternalServerErrorException(
        'Care connection was not updated. Please retry.',
      );
    return updated;
  }

  async removeConnection(user: AuthUser, id: string) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    const connection = await this.findOwnConnection(user, id);

    const { error } = await this.supabase.admin
      .from('care_connections')
      .delete()
      .eq('id', id);
    this.requireDatabaseResult(error, 'Failed to remove care connection');
    return connection;
  }

  async getFavorites(user: AuthUser) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    const { data: favorites, error } = await this.supabase.admin
      .from('doctor_favorites')
      .select()
      .eq('patient_id', user.id)
      .order('created_at', { ascending: false });
    this.requireDatabaseResult(error, 'Failed to load doctor favorites');
    return favorites || [];
  }

  async addFavorite(user: AuthUser, doctorId: string) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data: existing, error: existingError } = await this.supabase.admin
      .from('doctor_favorites')
      .select()
      .eq('patient_id', user.id)
      .eq('doctor_id', doctorId)
      .maybeSingle();
    this.requireDatabaseResult(
      existingError,
      'Failed to check doctor favorite',
    );
    if (existing)
      throw new BadRequestException(ERROR_MESSAGES.FAVORITE_ALREADY_EXISTS);

    const { data: doctor, error: doctorError } = await this.supabase.admin
      .from('profiles')
      .select()
      .eq('id', doctorId)
      .eq('role', ProfileRole.DOCTOR)
      .maybeSingle();
    this.requireDatabaseResult(
      doctorError,
      'Failed to verify doctor for favorite',
    );
    if (!doctor) throw new NotFoundException(ERROR_MESSAGES.DOCTOR_NOT_FOUND);

    const { data: created, error: insertError } = await this.supabase.admin
      .from('doctor_favorites')
      .insert({ patient_id: user.id, doctor_id: doctorId })
      .select()
      .maybeSingle();
    this.requireDatabaseResult(insertError, 'Failed to save doctor favorite');
    if (!created)
      throw new InternalServerErrorException(
        'Doctor favorite was not saved. Please retry.',
      );
    return created;
  }

  async removeFavorite(user: AuthUser, doctorId: string) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    const { data: existing, error: readError } = await this.supabase.admin
      .from('doctor_favorites')
      .select()
      .eq('patient_id', user.id)
      .eq('doctor_id', doctorId)
      .maybeSingle();
    this.requireDatabaseResult(readError, 'Failed to load doctor favorite');
    if (!existing)
      throw new NotFoundException(ERROR_MESSAGES.FAVORITE_NOT_FOUND);

    const { error } = await this.supabase.admin
      .from('doctor_favorites')
      .delete()
      .eq('id', existing.id);
    this.requireDatabaseResult(error, 'Failed to remove doctor favorite');
    return existing;
  }

  async getWaitlist(user: AuthUser) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    const { data: entries, error } = await this.supabase.admin
      .from('appointment_waitlist')
      .select()
      .eq('patient_id', user.id)
      .eq('status', 'Waiting')
      .order('created_at', { ascending: false });
    this.requireDatabaseResult(error, 'Failed to load appointment waitlist');
    if (!entries || !entries.length) return [];

    // Position = how many still-waiting entries for that doctor were created at or before this one.
    return Promise.all(
      entries.map(async (entry) => {
        const { count, error: countError } = await this.supabase.admin
          .from('appointment_waitlist')
          .select('id', { count: 'exact', head: true })
          .eq('doctor_id', entry.doctor_id)
          .eq('status', 'Waiting')
          .lte('created_at', entry.created_at);
        this.requireDatabaseResult(
          countError,
          'Failed to calculate waitlist position',
        );
        return { ...entry, position: count || 1 };
      }),
    );
  }

  async joinWaitlist(user: AuthUser, body: JoinWaitlistDto) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data: doctor, error: doctorError } = await this.supabase.admin
      .from('profiles')
      .select()
      .eq('id', body.doctorId)
      .eq('role', ProfileRole.DOCTOR)
      .maybeSingle();
    this.requireDatabaseResult(doctorError, 'Failed to verify waitlist doctor');
    if (!doctor) throw new NotFoundException(ERROR_MESSAGES.DOCTOR_NOT_FOUND);

    const { data: created, error: insertError } = await this.supabase.admin
      .from('appointment_waitlist')
      .insert({
        patient_id: user.id,
        doctor_id: body.doctorId,
        preferred_window: body.preferredWindow,
      })
      .select()
      .maybeSingle();
    this.requireDatabaseResult(
      insertError,
      'Failed to join appointment waitlist',
    );
    if (!created)
      throw new InternalServerErrorException(
        'Waitlist entry was not created. Please retry.',
      );
    return created;
  }

  async leaveWaitlist(user: AuthUser, id: string) {
    if (user.profile.role !== ProfileRole.PATIENT)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    const { data: entry, error: readError } = await this.supabase.admin
      .from('appointment_waitlist')
      .select()
      .eq('id', id)
      .eq('patient_id', user.id)
      .maybeSingle();
    this.requireDatabaseResult(readError, 'Failed to load waitlist entry');
    if (!entry)
      throw new NotFoundException(ERROR_MESSAGES.WAITLIST_ENTRY_NOT_FOUND);

    const { error } = await this.supabase.admin
      .from('appointment_waitlist')
      .delete()
      .eq('id', id);
    this.requireDatabaseResult(error, 'Failed to leave appointment waitlist');
    return entry;
  }
}
