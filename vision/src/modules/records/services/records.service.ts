import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { NotificationsService } from '@/modules/notifications/services/notifications.service';
import { WhatsAppService } from '@/modules/whatsapp/whatsapp.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { AuthUser } from '@/core/decorators/current-user.decorator';
import { ERROR_MESSAGES, ERROR_CODES } from '@/core/constants/errors.constant';
import { EmailService } from '@/core/email/email.service';
import {
  AddEmergencyContactDto,
  AddVaccinationDto,
  AmendPrescriptionDto,
  CreateCatalogItemDto,
  CreateClinicalNoteDto,
  CreatePrescriptionDto,
  RequestLabReportDto,
  ReviewLabReportDto,
  UploadPatientDocumentDto,
  UploadLabReportDto,
} from '@/modules/records/controllers/records.controller';

const LAB_REPORTS_BUCKET = 'lab-reports';
const PATIENT_DOCUMENTS_BUCKET = 'patient-documents';
const ALLOWED_LAB_REPORT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

const ALLERGY_DRUG_CLASSES: Record<string, string[]> = {
  penicillin: [
    'penicillin',
    'amoxicillin',
    'augmentin',
    'ampicillin',
    'piperacillin',
    'cloxacillin',
    'amox',
  ],
  sulfa: [
    'sulfamethoxazole',
    'bactrim',
    'septra',
    'sulfasalazine',
    'dapsone',
    'sulfa',
  ],
  nsaids: [
    'aspirin',
    'ibuprofen',
    'naproxen',
    'diclofenac',
    'mefenamic',
    'indomethacin',
    'ketorolac',
    'combiflam',
  ],
  macrolides: [
    'azithromycin',
    'clarithromycin',
    'erythromycin',
    'roxithromycin',
  ],
  cephalosporins: [
    'cefixime',
    'cefpodoxime',
    'cephalexin',
    'ceftriaxone',
    'cefuroxime',
  ],
  iodine: ['povidone-iodine', 'betadine', 'iodine'],
};

@Injectable()
export class RecordsService implements OnModuleInit {
  private readonly logger = new Logger(RecordsService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly notifications: NotificationsService,
    private readonly email: EmailService,
    @Optional() private readonly whatsapp?: WhatsAppService,
  ) {}

  async onModuleInit() {
    await this.ensureBucketExists();
  }

  private async ensureBucketExists() {
    try {
      const { data: buckets } = await this.supabase.admin.storage.listBuckets();
      for (const bucket of [LAB_REPORTS_BUCKET, PATIENT_DOCUMENTS_BUCKET]) {
        const exists = buckets?.some((item) => item.name === bucket);
        if (!exists) {
          const { error } = await this.supabase.admin.storage.createBucket(
            bucket,
            {
              public: false,
              fileSizeLimit: 52428800, // 50MB
            },
          );
          if (
            error &&
            !error.message?.toLowerCase().includes('already exists')
          ) {
            throw error;
          }
          this.logger.log(`Created private storage bucket "${bucket}"`);
        }
      }
    } catch (err: any) {
      this.logger.warn(
        `Could not ensure "${LAB_REPORTS_BUCKET}" bucket: ${err?.message}`,
      );
    }
  }

  /** Doctor role alone isn't enough to read/write other people's PHI — the
   * account must also be admin-verified (see DoctorsService.verifyKyc). */
  private requireVerifiedDoctor(user: AuthUser) {
    if (user.profile.role !== ProfileRole.DOCTOR)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    if (!user.profile.kyc_verified)
      throw new ForbiddenException(ERROR_MESSAGES.DOCTOR_NOT_VERIFIED);
    if (user.profile.status && user.profile.status !== 'Active')
      throw new ForbiddenException('Doctor account is not active.');
  }

  /** Verified-doctor role alone used to be treated as "may reach any
   * patient's PHI" — fixed per AUDIT_REPORT.md SEC-1. A doctor may only
   * reach a patient they have an actual appointment with (any status,
   * present or past), or one they registered themselves as a walk-in
   * (patient_records.created_by_doctor_id — the one legitimate case with no
   * appointment yet). */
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
        `Failed to verify prescription care relationship: ${appointmentResult.error?.message || recordResult.error?.message}`,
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

  /** Every patient id a doctor may legitimately reach — used for the
   * cross-patient review-queue views (e.g. getLabReports() with no
   * patientId) that used to return every patient's data platform-wide. */
  private async getDoctorPatientIds(doctorId: string): Promise<string[]> {
    const [{ data: appts }, { data: records }] = await Promise.all([
      this.supabase.admin
        .from('appointments')
        .select('patient_id')
        .is('deleted_at', null)
        .eq('doctor_id', doctorId),
      this.supabase.admin
        .from('patient_records')
        .select('patient_id')
        .is('deleted_at', null)
        .eq('created_by_doctor_id', doctorId),
    ]);
    return [
      ...new Set([
        ...(appts || []).map((a: any) => a.patient_id),
        ...(records || []).map((r: any) => r.patient_id),
      ]),
    ];
  }

  async verifyPrescriptionPublic(groupId: string, hash?: string) {
    const { data: rows } = await this.supabase.admin
      .from('prescriptions')
      .select(
        'status, version, signed_at, signature_hash, doctor_id, patient_id',
      )
      .is('deleted_at', null)
      .eq('group_id', groupId);

    if (!rows || rows.length === 0) {
      return { valid: false, status: 'Not Found' };
    }

    const head = rows[0];
    const normalizedHash = typeof hash === 'string' ? hash.trim().toLowerCase() : '';
    const hashMatches =
      normalizedHash.length >= 8 &&
      typeof head.signature_hash === 'string' &&
      head.signature_hash.toLowerCase().startsWith(normalizedHash);

    const [{ data: doctor }, { data: patient }] = await Promise.all([
      head.doctor_id
        ? this.supabase.admin
            .from('profiles')
            .select('full_name, registration_no, specialty')
            .eq('id', head.doctor_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      this.supabase.admin
        .from('profiles')
        .select('full_name')
        .eq('id', head.patient_id)
        .maybeSingle(),
    ]);

    const patientInitials = (patient?.full_name || 'P')
      .trim()
      .split(/\s+/)
      .map((part: string) => `${part.charAt(0).toUpperCase()}.`)
      .join(' ');

    return {
      valid: head.status === 'Finalized' && hashMatches,
      status: head.status,
      version: head.version || 1,
      signedAt: head.signed_at || null,
      signatureHashPrefix: head.signature_hash
        ? String(head.signature_hash).slice(0, 16)
        : null,
      doctorName: doctor?.full_name || null,
      doctorRegNo: doctor?.registration_no || null,
      doctorSpecialty: doctor?.specialty || null,
      patientInitials,
      medicineCount: rows.length,
    };
  }

  async getPrescriptions(user: AuthUser) {
    // NOTE: Supabase query builder is immutable — each filter method returns a
    // NEW instance. The previous pattern discarded the return value of .eq(),
    // so no patient/doctor filter was ever applied and every row in the table
    // was returned regardless of who was logged in.  Fixed by chaining the
    // role-specific filter before the query is awaited.
    let query = this.supabase.admin
      .from('prescriptions')
      .select('*, profiles!prescriptions_doctor_id_fkey(full_name)')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (user.profile.role === ProfileRole.DOCTOR) {
      this.requireVerifiedDoctor(user);
      query = query.eq('doctor_id', user.id);
    } else if (user.profile.role === ProfileRole.PATIENT) {
      query = query.eq('patient_id', user.id);
    } else {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    if (user.profile.role === ProfileRole.PATIENT) {
      query = query.neq('status', 'Draft');
    }
    // Flatten the joined doctor name into a top-level field so the patient
    // portal (Lifestyle.jsx / Prescriptions.jsx) can use rx.doctor_name directly.
    const { data: visibleRows, error: visibleRowsError } = await query;
    if (visibleRowsError) {
      this.logger.error(
        `Failed to load patient prescriptions for ${user.id}: ${visibleRowsError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to load prescriptions. Please retry.',
      );
    }
    return (visibleRows || []).map((row: any) => ({
      ...row,
      doctor_name: row.doctor_name || row.profiles?.full_name || null,
      profiles: undefined,
    }));
  }

  /** Every medicine line from one "Write Prescription" submission is saved
   * together under a shared group_id, so the patient sees one prescription
   * with several medicines instead of N unrelated ones — see migration
   * 0017_prescription_grouping. */
  async createPrescription(
    user: AuthUser,
    body: CreatePrescriptionDto,
    options: { deferNotification?: boolean } = {},
  ) {
    this.requireVerifiedDoctor(user);
    if (!(await this.hasCareRelationship(user.id, body.patientId)))
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data: patient, error: patientError } = await this.supabase.admin
      .from('profiles')
      .select()
      .eq('id', body.patientId)
      .eq('role', ProfileRole.PATIENT)
      .maybeSingle();
    if (patientError) {
      this.logger.error(
        `Failed to verify patient ${body.patientId}: ${patientError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to verify patient. Please retry.',
      );
    }
    if (!patient) throw new NotFoundException(ERROR_MESSAGES.PATIENT_NOT_FOUND);

    // Validate appointmentId if provided
    if (body.appointmentId) {
      const { data: appt, error: apptError } = await this.supabase.admin
        .from('appointments')
        .select('id, patient_id, doctor_id, status')
        .eq('id', body.appointmentId)
        .is('deleted_at', null)
        .maybeSingle();
      if (apptError) {
        this.logger.error(
          `Failed to verify prescription appointment ${body.appointmentId}: ${apptError.message}`,
        );
        throw new InternalServerErrorException(
          'Unable to verify consultation. Please retry.',
        );
      }

      if (
        !appt ||
        appt.patient_id !== body.patientId ||
        appt.doctor_id !== user.id
      ) {
        throw new BadRequestException(
          'Invalid appointmentId for this patient and doctor consultation.',
        );
      }
    }

    const isUuid =
      typeof body.idempotencyKey === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        body.idempotencyKey,
      );
    const validGroupId = isUuid ? body.idempotencyKey : null;

    // Keep existing draft rows until the replacement has saved successfully.
    let existingDraftIds: string[] = [];
    if (validGroupId) {
      const { data: existing, error: existingError } = await this.supabase.admin
        .from('prescriptions')
        .select('id, status, doctor_id, patient_id, version')
        .is('deleted_at', null)
        .eq('group_id', validGroupId);
      if (existingError) {
        this.logger.error(
          `Failed to load prescription draft ${validGroupId}: ${existingError.message}`,
        );
        throw new InternalServerErrorException(
          'Unable to verify prescription draft. Please retry.',
        );
      }

      if (existing && existing.length > 0) {
        if (
          existing.some(
            (r) => r.doctor_id !== user.id || r.patient_id !== body.patientId,
          )
        ) {
          throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
        }
        if (existing.some((r) => r.status !== 'Draft')) {
          throw new BadRequestException(
            'Cannot edit a finalized prescription. Please cancel it or create a new one.',
          );
        }
        existingDraftIds = existing.map((row) => row.id);
      }
    }

    const groupId = validGroupId || randomUUID();
    const prescribedAt = new Date().toISOString().slice(0, 10);
    // Draft is the safe default. Only an explicit clinician action may issue a signed prescription.
    const isDraft = body.isDraft !== false;
    const rxStatus = isDraft ? 'Draft' : 'Finalized';
    const nowIso = new Date().toISOString();
    const signedAt = isDraft ? null : nowIso;
    const attachmentUrl = body.attachmentUrl || body.handwrittenImage || null;

    // Never silently discard a clinician-entered medication line. Duplicate
    // therapy must be reviewed by the prescriber, not removed by the API.
    const validMedicines = (body.medicines || []).filter(
      (m) => (m.medName || '').trim().length > 0,
    );

    if (!isDraft) {
      const incomplete = validMedicines.some(
        (m) => !m.dosage?.trim() || !m.schedule?.trim() || !m.duration?.trim(),
      );
      if (incomplete) {
        throw new BadRequestException(
          'Every medication needs an explicit dose, schedule, and duration before it can be issued.',
        );
      }
    }

    // Server-side documented allergy cross-check before inserting/finalizing Rx
    if (validMedicines.length > 0) {
      await this.assertNoAllergyConflict(
        body.patientId,
        validMedicines.map((m) => ({ medName: m.medName })),
        body.allergyOverrideJustification,
      );
    }

    let version = 1;
    if (body.amendedFromId) {
      const { data: source, error: sourceError } = await this.supabase.admin
        .from('prescriptions')
        .select('id, patient_id, doctor_id, status, version')
        .eq('id', body.amendedFromId)
        .is('deleted_at', null)
        .maybeSingle();
      if (sourceError) {
        this.logger.error(
          `Failed to load source prescription ${body.amendedFromId}: ${sourceError.message}`,
        );
        throw new InternalServerErrorException(
          'Unable to verify prescription version. Please retry.',
        );
      }
      if (
        !source ||
        source.doctor_id !== user.id ||
        source.patient_id !== body.patientId ||
        source.status !== 'Finalized'
      ) {
        throw new BadRequestException(
          'The source prescription for this amendment is not valid.',
        );
      }
      version = Number(source.version || 1) + 1;
    }

    let signatureHash: string | null = null;

    let rows = validMedicines.map((m) => ({
      patient_id: body.patientId,
      doctor_id: user.id,
      group_id: groupId,
      appointment_id: body.appointmentId || null,
      diagnosis: body.diagnosis,
      med_name: m.medName.trim(),
      dosage: m.dosage?.trim() || null,
      schedule: m.schedule?.trim() || null,
      duration: m.duration?.trim() || null,
      dosage_form: m.dosageForm || null,
      route: m.route?.trim() || null,
      food_relation: m.foodRelation || null,
      indication: m.indication || null,
      is_sos: Boolean(m.isSos),
      quantity: m.quantity || null,
      refills_authorized: m.refills !== undefined ? Number(m.refills) : 0,
      instructions: m.instructions || body.instructions,
      attachment_url: attachmentUrl,
      version,
      amended_from_id: body.amendedFromId || null,
      amendment_reason: body.amendmentReason || null,
      signed_at: signedAt,
      signature_hash: signatureHash,
      prescribed_at: prescribedAt,
      status: rxStatus,
    }));

    // Support non-pharmacological, lifestyle, dietary or attached prescription consults
    if (rows.length === 0) {
      if (attachmentUrl || body.instructions || body.diagnosis) {
        rows = [
          {
            patient_id: body.patientId,
            doctor_id: user.id,
            group_id: groupId,
            appointment_id: body.appointmentId || null,
            diagnosis: body.diagnosis || 'Clinical Consultation',
            med_name: attachmentUrl
              ? 'Handwritten / Attached Prescription'
              : 'Clinical Consultation & Lifestyle Protocol',
            dosage: 'As Directed',
            schedule: 'As Directed',
            duration: 'Consultation Follow-up',
            dosage_form: null,
            route: 'Consultation',
            food_relation: null,
            indication: null,
            is_sos: false,
            quantity: null,
            refills_authorized: 0,
            instructions:
              body.instructions ||
              'Follow clinical guidance and consultation advice.',
            attachment_url: attachmentUrl,
            version,
            amended_from_id: body.amendedFromId || null,
            amendment_reason: body.amendmentReason || null,
            signed_at: signedAt,
            signature_hash: signatureHash,
            prescribed_at: prescribedAt,
            status: rxStatus,
          },
        ];
      } else {
        throw new BadRequestException(
          'Prescription must contain at least one medication, clinical instruction, or prescription attachment.',
        );
      }
    }

    if (!isDraft) {
      signatureHash = this.computeServerSignatureHash(
        groupId,
        user.id,
        body.patientId,
        signedAt as string,
        rows,
      );
      rows.forEach((row) => {
        row.signature_hash = signatureHash;
      });
    }

    const { data: prescriptions, error: insertError } =
      await this.supabase.admin
        .from('prescriptions')
        .insert(rows)
        .select()
        .is('deleted_at', null);

    if (insertError) {
      this.logger.error(
        `Failed to insert prescription rows: ${insertError.message}`,
      );
      throw new InternalServerErrorException(
        'Could not save prescription. Please retry.',
      );
    }
    if (!prescriptions?.length) {
      throw new InternalServerErrorException(
        'Prescription was not saved. Please retry.',
      );
    }

    if (existingDraftIds.length) {
      const { error: cleanupError } = await this.supabase.admin
        .from('prescriptions')
        .delete()
        .in('id', existingDraftIds)
        .eq('doctor_id', user.id);
      if (cleanupError) {
        const insertedIds = (prescriptions || []).map((row: any) => row.id);
        if (insertedIds.length) {
          await this.supabase.admin
            .from('prescriptions')
            .delete()
            .in('id', insertedIds);
        }
        this.logger.error(
          `Failed to replace prescription draft ${groupId}: ${cleanupError.message}`,
        );
        throw new InternalServerErrorException(
          'Unable to replace prescription draft. Your previous draft was preserved.',
        );
      }
    }

    if (rxStatus === 'Finalized' && !options.deferNotification) {
      await this.notifyPatientOfPrescription(user, patient, body, groupId);
    }

    return prescriptions;
  }

  async amendPrescription(
    user: AuthUser,
    groupId: string,
    body: AmendPrescriptionDto,
  ) {
    this.requireVerifiedDoctor(user);
    const { data: existing, error: existingError } = await this.supabase.admin
      .from('prescriptions')
      .select()
      .is('deleted_at', null)
      .eq('group_id', groupId);

    if (existingError) {
      this.logger.error(
        `Failed to load prescription ${groupId} for amendment: ${existingError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to verify prescription. Please retry.',
      );
    }
    if (!existing || existing.length === 0)
      throw new NotFoundException(ERROR_MESSAGES.PRESCRIPTION_NOT_FOUND);
    if (existing.some((row) => row.doctor_id !== user.id))
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    if (
      existing.some(
        (row) =>
          row.status !== 'Finalized' ||
          row.patient_id !== existing[0].patient_id,
      )
    ) {
      throw new BadRequestException(
        'Only finalized prescriptions can be amended. Drafts can be edited directly.',
      );
    }

    const newGroupId = randomUUID();

    const amendedDto: CreatePrescriptionDto = {
      ...body,
      isDraft: false,
      amendedFromId: existing[0].id,
      amendmentReason: body.amendmentReason,
      idempotencyKey: newGroupId,
    };

    // Save the replacement first. A failed replacement must not hide the
    // patient's current signed prescription.
    const replacement = await this.createPrescription(user, amendedDto, {
      deferNotification: true,
    });
    const { data: supersededRows, error: supersedeError } =
      await this.supabase.admin
        .from('prescriptions')
        .update({ status: 'Superseded' })
        .eq('group_id', groupId)
        .eq('doctor_id', user.id)
        .eq('status', 'Finalized')
        .select('id');
    if (
      supersedeError ||
      !supersededRows ||
      supersededRows.length !== existing.length
    ) {
      const replacementIds = (replacement || []).map((row: any) => row.id);
      if (replacementIds.length) {
        const { error: rollbackError } = await this.supabase.admin
          .from('prescriptions')
          .update({ status: 'Cancelled' })
          .in('id', replacementIds)
          .eq('doctor_id', user.id)
          .eq('status', 'Finalized');
        if (rollbackError)
          this.logger.error(
            `Failed to revoke incomplete amendment ${newGroupId}: ${rollbackError.message}`,
          );
      }
      this.logger.error(
        `Failed to supersede prescription ${groupId}: ${supersedeError?.message || 'concurrent status change'}`,
      );
      throw new InternalServerErrorException(
        'The amendment could not be completed. The previous signed prescription remains available.',
      );
    }

    const { data: patient } = await this.supabase.admin
      .from('profiles')
      .select()
      .eq('id', existing[0].patient_id)
      .maybeSingle();
    if (patient)
      await this.notifyPatientOfPrescription(
        user,
        patient,
        amendedDto,
        newGroupId,
      );
    return replacement;
  }

  private computeServerSignatureHash(
    groupId: string,
    doctorId: string,
    patientId: string,
    signedAt: string,
    medicines: Array<Record<string, any>>,
  ): string {
    const payload = JSON.stringify({
      groupId,
      doctorId,
      patientId,
      signedAt,
      medicines: medicines.map((m) => ({
        name: (m.med_name || m.medName || '').trim(),
        dosage: m.dosage || '',
        schedule: m.schedule || '',
        duration: m.duration || '',
        dosageForm: m.dosage_form || m.dosageForm || '',
        route: m.route || '',
        foodRelation: m.food_relation || m.foodRelation || '',
        indication: m.indication || '',
        isSos: Boolean(m.is_sos ?? m.isSos),
        quantity: m.quantity || '',
        refills: Number(m.refills_authorized ?? m.refills ?? 0),
        instructions: m.instructions || '',
      })),
    });
    return createHash('sha256').update(payload).digest('hex');
  }

  private async assertNoAllergyConflict(
    patientId: string,
    medicines: Array<{ medName?: string; med_name?: string }>,
    overrideJustification?: string,
  ) {
    const { data: rec } = await this.supabase.admin
      .from('patient_records')
      .select('allergies')
      .eq('patient_id', patientId)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const documentedAllergies: string[] = Array.isArray(rec?.allergies)
      ? rec.allergies.map((a: any) => String(a || '').trim()).filter(Boolean)
      : [];
    if (documentedAllergies.length === 0) return;

    const conflicts: string[] = [];
    for (const med of medicines) {
      const medLabel = String(med.medName || med.med_name || '').trim();
      if (!medLabel) continue;
      const drugLower = medLabel.toLowerCase();
      for (const allergy of documentedAllergies) {
        const allergyLower = allergy.toLowerCase();
        if (
          drugLower.includes(allergyLower) ||
          allergyLower.includes(drugLower)
        ) {
          conflicts.push(`${medLabel} (matches "${allergy}")`);
          continue;
        }
        for (const [cls, classDrugs] of Object.entries(ALLERGY_DRUG_CLASSES)) {
          const aMatch =
            allergyLower.includes(cls) ||
            classDrugs.some((d) => allergyLower.includes(d));
          const dMatch = classDrugs.some((d) => drugLower.includes(d));
          if (aMatch && dMatch) {
            conflicts.push(
              `${medLabel} (${cls.toUpperCase()} class contraindicated for "${allergy}")`,
            );
          }
        }
      }
    }

    if (conflicts.length > 0 && !overrideJustification?.trim()) {
      throw new BadRequestException({
        message: `Allergy contraindication detected: ${conflicts.join('; ')}. Document a clinical override justification before issuing.`,
        errorCode: 'ALLERGY_CONFLICT_DETECTED',
        conflicts,
      });
    }
  }

  async finalizePrescription(user: AuthUser, groupId: string) {
    this.requireVerifiedDoctor(user);
    const { data: existing, error: existingError } = await this.supabase.admin
      .from('prescriptions')
      .select()
      .is('deleted_at', null)
      .eq('group_id', groupId);

    if (existingError) {
      this.logger.error(
        `Failed to load prescription ${groupId} for finalization: ${existingError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to verify prescription. Please retry.',
      );
    }

    if (!existing || existing.length === 0)
      throw new NotFoundException(ERROR_MESSAGES.PRESCRIPTION_NOT_FOUND);
    if (existing[0].doctor_id !== user.id)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    if (existing.some((row) => row.status !== 'Draft')) {
      throw new BadRequestException(
        `Cannot finalize a prescription with status "${existing[0].status}".`,
      );
    }

    await this.assertNoAllergyConflict(
      existing[0].patient_id,
      existing.map((r) => ({ med_name: r.med_name })),
    );

    const signedAt = new Date().toISOString();
    const signatureHash = this.computeServerSignatureHash(
      groupId,
      user.id,
      existing[0].patient_id,
      signedAt,
      existing,
    );

    const { data: updated, error: updateError } = await this.supabase.admin
      .from('prescriptions')
      .update({
        status: 'Finalized',
        signed_at: signedAt,
        signature_hash: signatureHash,
      })
      .eq('group_id', groupId)
      .eq('status', 'Draft')
      .select()
      .is('deleted_at', null);
    if (updateError || !updated || updated.length !== existing.length) {
      this.logger.error(
        `Failed to finalize prescription ${groupId}: ${updateError?.message || 'concurrent status change'}`,
      );
      throw new InternalServerErrorException(
        'Unable to finalize prescription. Please retry.',
      );
    }

    // Notification requires patient profile
    const { data: patient, error: patientError } = await this.supabase.admin
      .from('profiles')
      .select()
      .eq('id', existing[0].patient_id)
      .maybeSingle();
    if (patientError)
      this.logger.error(
        `Prescription finalized but patient notification lookup failed: ${patientError.message}`,
      );

    if (patient) {
      await this.notifyPatientOfPrescription(
        user,
        patient,
        {
          diagnosis: existing[0].diagnosis,
          medicines: existing,
          patientId: patient.id,
        },
        groupId,
      );
    }

    return updated;
  }

  async cancelPrescription(user: AuthUser, groupId: string) {
    this.requireVerifiedDoctor(user);
    const { data: existing, error: existingError } = await this.supabase.admin
      .from('prescriptions')
      .select()
      .is('deleted_at', null)
      .eq('group_id', groupId);

    if (existingError) {
      this.logger.error(
        `Failed to load prescription ${groupId} for cancellation: ${existingError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to verify prescription. Please retry.',
      );
    }
    if (!existing || existing.length === 0)
      throw new NotFoundException(ERROR_MESSAGES.PRESCRIPTION_NOT_FOUND);
    if (existing[0].doctor_id !== user.id)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    if (
      existing.some(
        (r) => r.status === 'Superseded' || r.status === 'Cancelled',
      )
    ) {
      throw new BadRequestException(
        'This prescription version is already superseded or cancelled.',
      );
    }

    const { data: updated, error } = await this.supabase.admin
      .from('prescriptions')
      .update({ status: 'Cancelled' })
      .eq('group_id', groupId)
      .select()
      .is('deleted_at', null);
    if (error || !updated || updated.length !== existing.length) {
      this.logger.error(
        `Failed to cancel prescription ${groupId}: ${error?.message || 'no rows updated'}`,
      );
      throw new InternalServerErrorException(
        'Unable to cancel prescription. Please retry.',
      );
    }

    return updated;
  }

  async deletePrescription(user: AuthUser, groupId: string) {
    this.requireVerifiedDoctor(user);
    const { data: existing, error: existingError } = await this.supabase.admin
      .from('prescriptions')
      .select()
      .is('deleted_at', null)
      .eq('group_id', groupId);

    if (existingError) {
      this.logger.error(
        `Failed to load prescription ${groupId} for deletion: ${existingError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to verify prescription. Please retry.',
      );
    }
    if (!existing || existing.length === 0)
      throw new NotFoundException(ERROR_MESSAGES.PRESCRIPTION_NOT_FOUND);
    if (existing[0].doctor_id !== user.id) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
    if (
      existing.some(
        (r) => r.status === 'Finalized' || r.status === 'Superseded',
      )
    ) {
      throw new BadRequestException(
        'Signed or superseded prescriptions cannot be deleted. Use Amend or Cancel to preserve the clinical audit trail.',
      );
    }

    const { data: updated, error } = await this.supabase.admin
      .from('prescriptions')
      .update({
        deleted_at: new Date().toISOString(),
        status: 'Cancelled',
      })
      .eq('group_id', groupId)
      .select();
    if (error || !updated || updated.length !== existing.length) {
      this.logger.error(
        `Failed to remove prescription draft ${groupId}: ${error?.message || 'no rows updated'}`,
      );
      throw new InternalServerErrorException(
        'Unable to remove prescription draft. Please retry.',
      );
    }

    return updated;
  }

  private async notifyPatientOfPrescription(
    user: AuthUser,
    patient: any,
    body: CreatePrescriptionDto,
    groupId: string,
  ) {
    const medicineCount = body.medicines?.length || 0;
    let isHolisticPlan = false;
    let isDietOnly = false;
    let isYogaOnly = false;
    try {
      if (body.instructions && body.instructions.startsWith('{')) {
        const parsed = JSON.parse(body.instructions);
        if (parsed.type === 'healnari-holistic-v1') {
          isHolisticPlan = true;
          if (parsed.dietPlan && !parsed.exercisePlan) isDietOnly = true;
          if (parsed.exercisePlan && !parsed.dietPlan) isYogaOnly = true;
        }
      }
    } catch {
      // Legacy instructions may contain plain text rather than JSON.
    }

    const isDietitian = /diet|nutrition/i.test(user.profile?.specialty || '');
    const isYoga = /yoga|movement|exercise/i.test(
      user.profile?.specialty || '',
    );

    const prefix = isDietitian ? 'Dt. ' : isYoga ? '' : 'Dr. ';
    const providerTitle =
      `${prefix}${user.profile.full_name || 'Your Specialist'}`.trim();

    const notifTitle =
      isDietOnly || isDietitian
        ? 'Clinical Diet Plan Formulated'
        : isYogaOnly || isYoga
          ? 'Mindful Movement & Yoga Protocol Issued'
          : isHolisticPlan
            ? 'Personalized Care & Lifestyle Plan Issued'
            : 'Prescription Issued';

    const notifMessage =
      isDietOnly || isDietitian
        ? `${providerTitle} has created your personalized clinical diet chart. Tap to review meals and guidelines.`
        : isYogaOnly || isYoga
          ? `${providerTitle} has formulated your custom movement and yoga protocol. Tap to review your routine.`
          : isHolisticPlan
            ? `${providerTitle} has formulated your personalized care protocol. Open HealNari securely to review.`
            : `${providerTitle} has issued a new clinical prescription${medicineCount ? ` (${medicineCount} medication${medicineCount > 1 ? 's' : ''})` : ''}. Open HealNari securely to review details.`;

    await this.notifications
      .create(body.patientId, {
        type: 'prescription_issued',
        title: notifTitle,
        message: notifMessage,
        idempotencyKey: `rx_issued_${groupId}`,
        data: { groupId, path: '/patient-dashboard/prescriptions' },
      })
      .catch((error) => {
        this.logger.warn(
          `Failed to notify patient about prescription ${groupId}: ${error?.message}`,
        );
      });

    if (this.whatsapp?.isReady && patient?.phone) {
      void this.whatsapp
        .sendPrescriptionReady({
          phone: patient.phone,
          patientName: patient.full_name || 'Patient',
          portalUrl: this.email.getUrl('/patient-dashboard/prescriptions'),
        })
        .catch(() => {});
    }

    if (patient?.email) {
      const isLifestyleDoc =
        isHolisticPlan || isDietOnly || isYogaOnly || isDietitian || isYoga;
      const targetTemplateKey = isLifestyleDoc
        ? 'lifestyle_plan_issued'
        : 'prescription_issued';
      const recordsPath = isLifestyleDoc
        ? '/patient-dashboard/lifestyle'
        : '/patient-dashboard/prescriptions';

      await this.email
        .sendTemplateEmail({
          templateKey: targetTemplateKey,
          to: patient.email,
          variables: {
            patientName: patient.full_name || 'Patient',
            doctorName: providerTitle,
            medicineCount: body.medicines?.length || 1,
            recordsUrl: this.email.getUrl(recordsPath),
          },
          entityType: isLifestyleDoc ? 'lifestyle_plan' : 'prescription_group',
          entityId: groupId,
          event: targetTemplateKey,
        })
        .catch((error) => {
          this.logger.warn(
            `Failed to email patient about ${targetTemplateKey} ${groupId}: ${error?.message}`,
          );
        });
    }
  }

  async requestRefill(user: AuthUser, id: string) {
    if (user.profile.role !== ProfileRole.PATIENT) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
    const { data: rx, error: readError } = await this.supabase.admin
      .from('prescriptions')
      .select()
      .is('deleted_at', null)
      .eq('id', id)
      .eq('patient_id', user.id)
      .maybeSingle();
    if (readError) {
      this.logger.error(
        `Failed to load prescription ${id} for refill request: ${readError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to verify prescription refill eligibility. Please retry.',
      );
    }
    if (!rx) throw new NotFoundException(ERROR_MESSAGES.PRESCRIPTION_NOT_FOUND);
    if (
      !['Finalized', 'Active'].includes(rx.status) ||
      rx.line_status === 'stopped' ||
      rx.line_status === 'completed'
    ) {
      throw new BadRequestException(
        'Only an active, finalized medication can be refilled.',
      );
    }
    if (rx.refill_requested) return rx;

    const { data: updated, error: updateError } = await this.supabase.admin
      .from('prescriptions')
      .update({ refill_requested: true })
      .eq('id', id)
      .select()
      .is('deleted_at', null)
      .maybeSingle();
    if (updateError || !updated) {
      this.logger.error(
        `Failed to save refill request for prescription ${id}: ${updateError?.message || 'no row updated'}`,
      );
      throw new InternalServerErrorException(
        'Unable to save refill request. Please retry.',
      );
    }

    if (rx.doctor_id) {
      this.notifications
        .create(rx.doctor_id, {
          type: 'refill_requested',
          title: 'Prescription Refill Requested',
          message: `${user.profile?.full_name || 'A patient'} requested a prescription refill for ${rx.med_name}. Review request.`,
          idempotencyKey: `refill_req_${id}_${Date.now()}`,
          data: {
            prescriptionId: id,
            patientId: user.id,
            path: '/doctor-dashboard/prescriptions',
          },
        })
        .catch(() => {});
    }

    return updated;
  }

  async handleRefill(user: AuthUser, id: string, action: 'approve' | 'reject') {
    this.requireVerifiedDoctor(user);

    const { data: rx, error: readError } = await this.supabase.admin
      .from('prescriptions')
      .select()
      .is('deleted_at', null)
      .eq('id', id)
      .maybeSingle();
    if (readError) {
      this.logger.error(
        `Failed to load prescription ${id} for refill review: ${readError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to load refill request. Please retry.',
      );
    }
    if (!rx) throw new NotFoundException(ERROR_MESSAGES.PRESCRIPTION_NOT_FOUND);
    // Only the prescribing doctor may action a refill on their own line —
    // unassigned (legacy) prescriptions with no doctor_id remain open to any
    // verified doctor, matching prior behavior for those rows.
    if (rx.doctor_id && rx.doctor_id !== user.id)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    if (!rx.refill_requested) {
      throw new BadRequestException(
        'There is no pending refill request for this medication.',
      );
    }
    if (
      rx.status === 'Cancelled' ||
      rx.status === 'Superseded' ||
      rx.line_status === 'stopped' ||
      rx.line_status === 'completed'
    ) {
      throw new BadRequestException(
        'A cancelled, superseded, stopped, or completed medication cannot be refilled.',
      );
    }

    const patch: any = { refill_requested: false };
    if (action === 'approve') {
      const currentLeft =
        rx.refills_left !== null && rx.refills_left !== undefined
          ? Number(rx.refills_left)
          : Number(rx.refills_authorized || 0);
      if (currentLeft > 0) {
        patch.refills_left = currentLeft - 1;
      } else {
        // Doctor explicitly granted an extra refill approval beyond original authorized count
        patch.refills_left = 1;
        patch.refills_authorized = Number(rx.refills_authorized || 0) + 1;
      }
      const validTill = new Date();
      validTill.setDate(validTill.getDate() + 90);
      patch.valid_till = validTill.toISOString().slice(0, 10);
    }

    const { data: updated, error: updateError } = await this.supabase.admin
      .from('prescriptions')
      .update(patch)
      .eq('id', id)
      .eq('refill_requested', true)
      .select()
      .is('deleted_at', null)
      .maybeSingle();
    if (updateError || !updated) {
      this.logger.error(
        `Failed to process refill request ${id}: ${updateError?.message || 'no row updated'}`,
      );
      throw new InternalServerErrorException(
        'Unable to process refill request. Please retry.',
      );
    }
    return updated;
  }

  async getLabReports(user: AuthUser, patientId?: string) {
    // Patients are always scoped to themselves. A doctor may either scope to
    // one patient (the EMR tab's use case) or omit patientId for their
    // cross-patient review queue (Reports.jsx's use case) — scoped to only
    // patients they actually have a relationship with, not every patient on
    // the platform (see AUDIT_REPORT.md SEC-1).
    const scopedPatientId =
      user.profile.role === ProfileRole.PATIENT ? user.id : patientId;
    if (scopedPatientId) {
      await this.guardPatientAccess(user, scopedPatientId);
      const { data } = await this.supabase.admin
        .from('lab_reports')
        .select()
        .is('deleted_at', null)
        .eq('patient_id', scopedPatientId)
        .order('created_at', { ascending: false });
      return data || [];
    } else {
      this.requireVerifiedDoctor(user);
      // N+1 Optimization: Using RPC to perform the patient_id join directly in the DB
      // rather than fetching all patient IDs and passing them back in an IN clause.
      const { data } = await this.supabase.admin.rpc('get_doctor_lab_reports', {
        p_doctor_id: user.id,
      });
      return data || [];
    }
  }

  async uploadLabReport(
    user: AuthUser,
    file: Express.Multer.File,
    body: UploadLabReportDto,
  ) {
    await this.guardPatientAccess(user, body.patientId);

    if (!ALLOWED_LAB_REPORT_TYPES.includes(file.mimetype)) {
      throw new BadRequestException(ERROR_MESSAGES.INVALID_FILE_TYPE);
    }

    let request: any = null;
    if (body.requestId) {
      const { data } = await this.supabase.admin
        .from('lab_report_requests')
        .select()
        .eq('id', body.requestId)
        .maybeSingle();
      if (!data || data.patient_id !== body.patientId)
        throw new NotFoundException(
          ERROR_MESSAGES.LAB_REPORT_REQUEST_NOT_FOUND,
        );
      request = data;
    }

    const testName = body.testName || request?.requested_tests;
    if (!testName) throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST);

    const mimeToExt: Record<string, string> = {
      'application/pdf': 'pdf',
      'image/jpeg': 'jpg',
      'image/png': 'png',
    };
    const ext = mimeToExt[file.mimetype] || 'pdf';
    const sanitizedBase = (file.originalname || 'document')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9-_]/g, '_')
      .slice(0, 60);
    const path = `${body.patientId}/${randomUUID()}-${sanitizedBase}.${ext}`;

    let { error: uploadError } = await this.supabase.admin.storage
      .from(LAB_REPORTS_BUCKET)
      .upload(path, file.buffer, { contentType: file.mimetype });

    if (
      uploadError &&
      uploadError.message?.toLowerCase().includes('bucket not found')
    ) {
      await this.ensureBucketExists();
      const retry = await this.supabase.admin.storage
        .from(LAB_REPORTS_BUCKET)
        .upload(path, file.buffer, { contentType: file.mimetype });
      uploadError = retry.error;
    }

    if (uploadError) {
      this.logger.error(
        `Lab report upload to storage failed for patient ${body.patientId}: ${uploadError.message}`,
        uploadError,
      );
      throw new InternalServerErrorException({
        message: 'Failed to upload lab report file. Please try again.',
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
      });
    }

    const insertPayload: any = {
      patient_id: body.patientId,
      ordered_by: user.id,
      test_category: body.testCategory || request?.requested_tests || null,
      test_name: testName,
      lab_name: body.labName || null,
      urgent: body.urgent ?? false,
      status: 'Report Available',
      results: {
        file_path: path,
        original_filename: file.originalname,
        file_type: file.mimetype,
        report_date: body.reportDate || null,
        notes: body.notes || null,
        uploaded_by: user.id,
      },
      interpretation: body.notes || null,
      report_url: path,
      request_id: body.requestId || null,
      appointment_id: body.appointmentId || request?.appointment_id || null,
    };

    const { data: report, error: reportInsertError } = await this.supabase.admin
      .from('lab_reports')
      .insert(insertPayload)
      .select()
      .maybeSingle();

    if (reportInsertError || !report) {
      this.logger.error(
        `Failed to insert lab_report record for patient ${body.patientId}: ${reportInsertError?.message}`,
        reportInsertError,
      );
      throw new InternalServerErrorException({
        message: 'Failed to save lab report record. Please try again.',
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
      });
    }

    if (request) {
      await this.supabase.admin
        .from('lab_report_requests')
        .update({ status: 'Fulfilled' })
        .eq('id', request.id);
      this.notifications
        .create(request.doctor_id, {
          type: 'lab_report_uploaded',
          title: 'Lab Report Uploaded',
          message: `A new diagnostic report for "${testName}" was uploaded by the patient.`,
          idempotencyKey: `lab_upload_${report.id}`,
          data: {
            labReportId: report.id,
            requestId: request.id,
            path: '/doctor-dashboard/reports',
          },
        })
        .catch(() => {});
    } else {
      // Find the patient's most recent doctor to notify
      const { data: recentAppt } = await this.supabase.admin
        .from('appointments')
        .select('doctor_id')
        .eq('patient_id', body.patientId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (recentAppt?.doctor_id) {
        this.notifications
          .create(recentAppt.doctor_id, {
            type: 'lab_report_uploaded',
            title: 'Lab Report Uploaded',
            message: `A patient uploaded a new diagnostic report ("${testName}"). Tap to review.`,
            idempotencyKey: `lab_upload_${report.id}`,
            data: {
              labReportId: report.id,
              path: '/doctor-dashboard/reports',
            },
          })
          .catch(() => {});
      }
    }

    return {
      ...report,
      file_path: report.report_url || report.results?.file_path || path,
      original_filename: report.results?.original_filename || file.originalname,
      file_type: report.results?.file_type || file.mimetype,
      report_date: report.results?.report_date || report.created_at,
      notes:
        report.interpretation || report.results?.notes || body.notes || null,
    };
  }

  async getSignedUrl(user: AuthUser, id: string) {
    const { data: report } = await this.supabase.admin
      .from('lab_reports')
      .select()
      .is('deleted_at', null)
      .eq('id', id)
      .maybeSingle();
    if (!report)
      throw new NotFoundException(ERROR_MESSAGES.LAB_RESULT_NOT_FOUND);
    await this.guardPatientAccess(user, report.patient_id);
    const filePath =
      report.report_url || report.file_path || report.results?.file_path;
    if (!filePath)
      throw new NotFoundException(ERROR_MESSAGES.LAB_RESULT_NOT_FOUND);

    const { data, error } = await this.supabase.admin.storage
      .from(LAB_REPORTS_BUCKET)
      .createSignedUrl(filePath, 3600);
    if (error || !data) {
      this.logger.error(
        `Failed to generate signed URL for lab report ${id}: ${error?.message}`,
        error,
      );
      throw new InternalServerErrorException({
        message:
          'Unable to access document file at this time. Please try again.',
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
      });
    }
    return {
      url: data.signedUrl,
      fileType:
        report.file_type || report.results?.file_type || 'application/pdf',
      originalFilename:
        report.original_filename ||
        report.results?.original_filename ||
        'document.pdf',
    };
  }

  async deleteLabReport(user: AuthUser, id: string) {
    const { data: report } = await this.supabase.admin
      .from('lab_reports')
      .select()
      .eq('id', id)
      .is('deleted_at', null)
      .maybeSingle();
    if (!report)
      throw new NotFoundException(ERROR_MESSAGES.LAB_RESULT_NOT_FOUND);

    if (
      user.profile.role !== ProfileRole.ADMIN &&
      report.patient_id !== user.id
    )
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    if (report.status !== 'Report Available')
      throw new ForbiddenException(ERROR_MESSAGES.LAB_REPORT_ALREADY_REVIEWED);

    const filePath =
      report.report_url || report.file_path || report.results?.file_path;
    if (filePath)
      await this.supabase.admin.storage
        .from(LAB_REPORTS_BUCKET)
        .remove([filePath]);
    await this.supabase.admin
      .from('lab_reports')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (report.request_id) {
      await this.supabase.admin
        .from('lab_report_requests')
        .update({ status: 'Pending' })
        .eq('id', report.request_id);
    }
    return { id };
  }

  async requestLabReport(user: AuthUser, body: RequestLabReportDto) {
    this.requireVerifiedDoctor(user);
    if (!(await this.hasCareRelationship(user.id, body.patientId)))
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    if (body.appointmentId) {
      const { data: appt } = await this.supabase.admin
        .from('appointments')
        .select('id, patient_id, doctor_id')
        .eq('id', body.appointmentId)
        .is('deleted_at', null)
        .maybeSingle();
      if (
        !appt ||
        appt.patient_id !== body.patientId ||
        appt.doctor_id !== user.id
      ) {
        throw new BadRequestException(
          'Invalid appointmentId for this patient and doctor order.',
        );
      }
    }

    const { data: patient } = await this.supabase.admin
      .from('profiles')
      .select()
      .eq('id', body.patientId)
      .eq('role', ProfileRole.PATIENT)
      .maybeSingle();
    if (!patient) throw new NotFoundException(ERROR_MESSAGES.PATIENT_NOT_FOUND);

    const { data: request } = await this.supabase.admin
      .from('lab_report_requests')
      .insert({
        doctor_id: user.id,
        patient_id: body.patientId,
        requested_tests: body.requestedTests,
        due_date: body.dueDate || null,
        notes: body.notes || null,
        status: 'Pending',
        appointment_id: body.appointmentId || null,
      })
      .select()
      .maybeSingle();

    this.notifications
      .create(body.patientId, {
        type: 'lab_report_requested',
        title: 'Diagnostic Investigation Requested',
        message: `Dr. ${user.profile.full_name} requested diagnostic investigation: ${body.requestedTests}${body.dueDate ? ` (recommended by ${body.dueDate})` : ''}.`,
        idempotencyKey: `lab_req_${request.id}`,
        data: { requestId: request.id, path: '/patient-dashboard/records' },
      })
      .catch(() => {});

    return request;
  }

  async listLabReportRequests(user: AuthUser, patientId?: string) {
    const query = this.supabase.admin
      .from('lab_report_requests')
      .select()
      .order('created_at', { ascending: false });
    if (user.profile.role === ProfileRole.PATIENT) {
      query.eq('patient_id', user.id);
    } else {
      this.requireVerifiedDoctor(user);
      query.eq('doctor_id', user.id);
      if (patientId) query.eq('patient_id', patientId);
    }
    const { data: requests } = await query;
    if (!requests?.length) return [];

    // Patients see who asked — resolve doctor names the same way
    // PatientsService does for prescriptions/notes (no FK-embed join in use
    // elsewhere in this codebase, so stay consistent with the id->name map pattern).
    if (user.profile.role === ProfileRole.PATIENT) {
      const doctorIds = [...new Set(requests.map((r) => r.doctor_id))];
      const { data: doctors } = await this.supabase.admin
        .from('profiles')
        .select('id, full_name')
        .in('id', doctorIds);
      const nameById = new Map((doctors || []).map((d) => [d.id, d.full_name]));
      return requests.map((r) => ({
        ...r,
        doctor_name: nameById.get(r.doctor_id) || 'Your Doctor',
      }));
    }
    return requests;
  }

  async cancelLabReportRequest(user: AuthUser, id: string) {
    this.requireVerifiedDoctor(user);
    const { data: request } = await this.supabase.admin
      .from('lab_report_requests')
      .select()
      .eq('id', id)
      .maybeSingle();
    if (!request)
      throw new NotFoundException(ERROR_MESSAGES.LAB_REPORT_REQUEST_NOT_FOUND);
    if (request.doctor_id !== user.id)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data: updated } = await this.supabase.admin
      .from('lab_report_requests')
      .update({ status: 'Cancelled' })
      .eq('id', id)
      .select()
      .maybeSingle();
    return updated;
  }

  async addClinicalNote(user: AuthUser, body: CreateClinicalNoteDto) {
    this.requireVerifiedDoctor(user);
    if (!(await this.hasCareRelationship(user.id, body.patientId)))
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    if (body.appointmentId) {
      const { data: appointment } = await this.supabase.admin
        .from('appointments')
        .select('id, patient_id, doctor_id')
        .eq('id', body.appointmentId)
        .is('deleted_at', null)
        .maybeSingle();
      if (
        !appointment ||
        appointment.patient_id !== body.patientId ||
        appointment.doctor_id !== user.id
      ) {
        throw new BadRequestException(
          'Invalid appointmentId for this patient and doctor consultation.',
        );
      }
    }

    const { data: patient } = await this.supabase.admin
      .from('profiles')
      .select()
      .eq('id', body.patientId)
      .eq('role', ProfileRole.PATIENT)
      .maybeSingle();
    if (!patient) throw new NotFoundException(ERROR_MESSAGES.PATIENT_NOT_FOUND);

    const { data } = await this.supabase.admin
      .from('clinical_notes')
      .insert({
        patient_id: body.patientId,
        doctor_id: user.id,
        appointment_id: body.appointmentId || null,
        note: body.note,
      })
      .select()
      .maybeSingle();
    return data;
  }

  async updateClinicalNote(user: AuthUser, id: string, note: string) {
    this.requireVerifiedDoctor(user);
    const { data: existing } = await this.supabase.admin
      .from('clinical_notes')
      .select()
      .is('deleted_at', null)
      .eq('id', id)
      .maybeSingle();

    if (!existing) throw new NotFoundException('Clinical note not found');
    if (existing.doctor_id !== user.id)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data: updated } = await this.supabase.admin
      .from('clinical_notes')
      .update({ note: (note || '').trim() })
      .eq('id', id)
      .select()
      .maybeSingle();

    return updated;
  }

  async deleteClinicalNote(user: AuthUser, id: string) {
    this.requireVerifiedDoctor(user);
    const { data: existing } = await this.supabase.admin
      .from('clinical_notes')
      .select()
      .is('deleted_at', null)
      .eq('id', id)
      .maybeSingle();

    if (!existing) throw new NotFoundException('Clinical note not found');
    if (existing.doctor_id !== user.id)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data: updated } = await this.supabase.admin
      .from('clinical_notes')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .maybeSingle();

    return updated;
  }

  async reviewLabReport(user: AuthUser, id: string, body: ReviewLabReportDto) {
    // Reports are patient-uploaded, not doctor-ordered — there's no single
    // "owning" doctor, but that no longer means ANY verified doctor (see
    // AUDIT_REPORT.md SEC-1) — only one with an actual relationship to this
    // patient may review it.
    this.requireVerifiedDoctor(user);

    const { data: report } = await this.supabase.admin
      .from('lab_reports')
      .select()
      .is('deleted_at', null)
      .eq('id', id)
      .maybeSingle();
    if (!report)
      throw new NotFoundException(ERROR_MESSAGES.LAB_RESULT_NOT_FOUND);
    if (!(await this.hasCareRelationship(user.id, report.patient_id)))
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data: updated } = await this.supabase.admin
      .from('lab_reports')
      .update({
        interpretation: body.interpretation ?? report.interpretation,
        doctor_action: body.doctorAction ?? report.doctor_action,
        status: 'Reviewed',
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select()
      .maybeSingle();

    this.notifications
      .create(report.patient_id, {
        type: 'lab_report_reviewed',
        title: 'Lab Report Reviewed',
        message: `Dr. ${user.profile.full_name} has reviewed your "${report.test_name}" report and added clinical observations.`,
        idempotencyKey: `lab_review_${report.id}`,
        data: { labReportId: report.id, path: '/patient-dashboard/records' },
      })
      .catch(() => {});

    return updated;
  }

  /** Patients may only reach their own patientId; verified doctors may only
   * reach a patient they have a real care relationship with — see
   * hasCareRelationship(). */
  private async guardPatientAccess(user: AuthUser, patientId: string) {
    if (user.profile.role === ProfileRole.PATIENT) {
      if (user.id !== patientId)
        throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
      return;
    }
    this.requireVerifiedDoctor(user);
    if (!(await this.hasCareRelationship(user.id, patientId)))
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
  }

  async getDocuments(user: AuthUser, patientId: string) {
    await this.guardPatientAccess(user, patientId);
    const { data, error } = await this.supabase.admin
      .from('patient_documents')
      .select(
        'id, patient_id, uploaded_by, file_name, file_type, size_bytes, lab_name, file_url, created_at',
      )
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false });
    if (error) {
      this.logger.error(
        `Failed to load documents for patient ${patientId}: ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to load documents. Please retry.',
      );
    }
    return (data || []).map(({ file_url, ...document }) => ({
      ...document,
      file_available: Boolean(file_url && !/^https?:\/\//i.test(file_url)),
    }));
  }

  async uploadPatientDocument(
    user: AuthUser,
    file: Express.Multer.File,
    body: Pick<UploadPatientDocumentDto, 'patientId' | 'labName'>,
  ) {
    await this.guardPatientAccess(user, body.patientId);
    if (!file || !ALLOWED_LAB_REPORT_TYPES.includes(file.mimetype)) {
      throw new BadRequestException(ERROR_MESSAGES.INVALID_FILE_TYPE);
    }
    const extensionByType: Record<string, string> = {
      'application/pdf': 'pdf',
      'image/jpeg': 'jpg',
      'image/png': 'png',
    };
    const safeName =
      (file.originalname || 'document')
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9-_]/g, '_')
        .slice(0, 60) || 'document';
    const path = `${body.patientId}/${randomUUID()}-${safeName}.${extensionByType[file.mimetype]}`;
    const { error: uploadError } = await this.supabase.admin.storage
      .from(PATIENT_DOCUMENTS_BUCKET)
      .upload(path, file.buffer, { contentType: file.mimetype, upsert: false });
    if (uploadError) {
      this.logger.error(
        `Failed to upload patient document for ${body.patientId}: ${uploadError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to upload document. Please retry.',
      );
    }

    const { data, error } = await this.supabase.admin
      .from('patient_documents')
      .insert({
        patient_id: body.patientId,
        uploaded_by: user.id,
        file_name: file.originalname,
        file_type: file.mimetype === 'application/pdf' ? 'pdf' : 'image',
        size_bytes: file.size,
        lab_name: body.labName || null,
        file_url: path,
      })
      .select()
      .single();
    if (error || !data) {
      const { error: cleanupError } = await this.supabase.admin.storage
        .from(PATIENT_DOCUMENTS_BUCKET)
        .remove([path]);
      if (cleanupError) {
        this.logger.error(
          `Failed to clean up unlinked patient document ${path}: ${cleanupError.message}`,
        );
      }
      this.logger.error(
        `Failed to save patient document metadata for ${body.patientId}: ${error?.message || 'no row returned'}`,
      );
      throw new InternalServerErrorException(
        'Unable to save document details. Please retry.',
      );
    }
    const { file_url: _fileUrl, ...document } = data;
    return { ...document, file_available: true };
  }

  async getPatientDocumentUrl(user: AuthUser, id: string, download = false) {
    const { data: document, error } = await this.supabase.admin
      .from('patient_documents')
      .select('id, patient_id, file_name, file_url')
      .eq('id', id)
      .maybeSingle();
    if (error) {
      this.logger.error(
        `Failed to load patient document ${id}: ${error.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to access document. Please retry.',
      );
    }
    if (!document?.file_url)
      throw new NotFoundException(ERROR_MESSAGES.DOCUMENT_NOT_FOUND);
    await this.guardPatientAccess(user, document.patient_id);
    const { data, error: signedUrlError } = await this.supabase.admin.storage
      .from(PATIENT_DOCUMENTS_BUCKET)
      .createSignedUrl(document.file_url, 300, {
        download: download ? document.file_name : false,
      });
    if (signedUrlError || !data?.signedUrl) {
      this.logger.error(
        `Failed to create signed URL for patient document ${id}: ${signedUrlError?.message || 'no URL returned'}`,
      );
      throw new InternalServerErrorException(
        'Unable to access document. Please retry.',
      );
    }
    return { url: data.signedUrl };
  }

  async deleteDocument(user: AuthUser, id: string) {
    const { data: doc, error: readError } = await this.supabase.admin
      .from('patient_documents')
      .select()
      .eq('id', id)
      .maybeSingle();
    if (readError) {
      this.logger.error(
        `Failed to load patient document ${id} for deletion: ${readError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to delete document. Please retry.',
      );
    }
    if (!doc) throw new NotFoundException(ERROR_MESSAGES.DOCUMENT_NOT_FOUND);
    await this.guardPatientAccess(user, doc.patient_id);

    const { error: deleteError } = await this.supabase.admin
      .from('patient_documents')
      .delete()
      .eq('id', id);
    if (deleteError) {
      this.logger.error(
        `Failed to delete patient document metadata ${id}: ${deleteError.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to delete document. Please retry.',
      );
    }
    let storageCleanupPending = false;
    if (doc.file_url && !/^https?:\/\//i.test(doc.file_url)) {
      const { error: storageError } = await this.supabase.admin.storage
        .from(PATIENT_DOCUMENTS_BUCKET)
        .remove([doc.file_url]);
      if (storageError) {
        storageCleanupPending = true;
        this.logger.error(
          `Document ${id} was removed from records, but its private storage object needs cleanup: ${storageError.message}`,
        );
      }
    }
    return { id, storageCleanupPending };
  }

  async getVaccinations(user: AuthUser, patientId: string) {
    await this.guardPatientAccess(user, patientId);
    const { data } = await this.supabase.admin
      .from('vaccinations')
      .select()
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false });
    return data || [];
  }

  async addVaccination(user: AuthUser, body: AddVaccinationDto) {
    await this.guardPatientAccess(user, body.patientId);
    const { data } = await this.supabase.admin
      .from('vaccinations')
      .insert({
        patient_id: body.patientId,
        name: body.name,
        doses: body.doses,
        completed: body.completed ?? false,
      })
      .select()
      .maybeSingle();
    return data;
  }

  async getEmergencyContacts(user: AuthUser, patientId: string) {
    await this.guardPatientAccess(user, patientId);
    const { data } = await this.supabase.admin
      .from('emergency_contacts')
      .select()
      .eq('patient_id', patientId)
      .order('created_at', { ascending: false });
    return data || [];
  }

  async addEmergencyContact(user: AuthUser, body: AddEmergencyContactDto) {
    await this.guardPatientAccess(user, body.patientId);
    const { data } = await this.supabase.admin
      .from('emergency_contacts')
      .insert({
        patient_id: body.patientId,
        name: body.name,
        relation: body.relation,
        phone: body.phone,
      })
      .select()
      .maybeSingle();
    return data;
  }

  async deleteEmergencyContact(user: AuthUser, id: string) {
    const { data: contact } = await this.supabase.admin
      .from('emergency_contacts')
      .select()
      .eq('id', id)
      .maybeSingle();
    if (!contact) throw new NotFoundException(ERROR_MESSAGES.CONTACT_NOT_FOUND);
    await this.guardPatientAccess(user, contact.patient_id);

    await this.supabase.admin.from('emergency_contacts').delete().eq('id', id);
    return { id };
  }

  async getCatalog(user: AuthUser, type?: 'medicine' | 'lab_test') {
    let query = this.supabase.admin
      .from('clinical_catalog')
      .select('*')
      .is('deleted_at', null);

    if (type) {
      query = query.eq('type', type);
    }

    if (user.profile.role !== ProfileRole.ADMIN) {
      // Return global items (doctor_id is null) + caller's custom items
      query = query.or(`doctor_id.is.null,doctor_id.eq.${user.id}`);
    }

    const { data, error } = await query.order('name', { ascending: true });
    if (error) {
      return [];
    }
    return data || [];
  }

  async createCatalogItem(user: AuthUser, body: CreateCatalogItemDto) {
    const isAdmin = user.profile.role === ProfileRole.ADMIN;
    const isDoctor = user.profile.role === ProfileRole.DOCTOR;

    if (!isAdmin && !isDoctor) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    if (isDoctor && !user.profile.kyc_verified && !isAdmin) {
      throw new ForbiddenException(ERROR_MESSAGES.DOCTOR_NOT_VERIFIED);
    }

    const doctorId = isAdmin && body.isGlobal ? null : user.id;

    const row = {
      type: body.type,
      doctor_id: doctorId,
      name: body.name.trim(),
      category: body.category?.trim() || null,
      default_dose: body.defaultDose?.trim() || null,
      default_freq: body.defaultFreq?.trim() || null,
      default_timing: body.defaultTiming?.trim() || null,
      default_duration: body.defaultDuration?.trim() || null,
      badge: body.badge?.trim() || null,
      instructions: body.instructions?.trim() || null,
    };

    const { data, error } = await this.supabase.admin
      .from('clinical_catalog')
      .insert(row)
      .select()
      .maybeSingle();

    if (error || !data) {
      throw new BadRequestException(
        error?.message || 'Failed to create catalog item',
      );
    }

    return data;
  }

  async deleteCatalogItem(user: AuthUser, id: string) {
    const { data: item } = await this.supabase.admin
      .from('clinical_catalog')
      .select()
      .is('deleted_at', null)
      .eq('id', id)
      .maybeSingle();

    if (!item) throw new NotFoundException('Catalog item not found');

    const isAdmin = user.profile.role === ProfileRole.ADMIN;
    if (!isAdmin && item.doctor_id !== user.id) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }

    await this.supabase.admin
      .from('clinical_catalog')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    return { id };
  }

  // ── Clinical Protocol Bundles ──

  async getProtocols(user: AuthUser) {
    const query = this.supabase.admin
      .from('clinical_protocols')
      .select('*')
      .is('deleted_at', null)
      .eq('is_active', true);

    // Doctors see global (doctor_id is null) + their own custom protocols
    // Admins see everything
    const isAdmin = user.profile.role === ProfileRole.ADMIN;
    const filtered = isAdmin
      ? query
      : query.or(`doctor_id.is.null,doctor_id.eq.${user.id}`);

    const { data, error } = await filtered
      .order('category', { ascending: true })
      .order('name', { ascending: true });
    if (error) return [];
    return (data || []).map((p) => ({
      id: p.id,
      name: p.name,
      shortName: p.short_name,
      category: p.category,
      badge: p.badge,
      description: p.description,
      diagnosis: p.diagnosis,
      meds: p.meds || [],
      labs: p.labs || [],
      clinicalNotes: p.clinical_notes,
      isCustom: !!p.doctor_id,
    }));
  }

  async createProtocol(
    user: AuthUser,
    body: {
      name: string;
      shortName?: string;
      category?: string;
      badge?: string;
      description?: string;
      diagnosis?: string;
      meds?: any[];
      labs?: string[];
      clinicalNotes?: string;
      isGlobal?: boolean;
    },
  ) {
    const isAdmin = user.profile.role === ProfileRole.ADMIN;
    const isDoctor = user.profile.role === ProfileRole.DOCTOR;
    if (!isAdmin && !isDoctor)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const doctorId = isAdmin && body.isGlobal ? null : user.id;

    const { data, error } = await this.supabase.admin
      .from('clinical_protocols')
      .insert({
        doctor_id: doctorId,
        name: body.name,
        short_name: body.shortName,
        category: body.category || 'General',
        badge: body.badge,
        description: body.description,
        diagnosis: body.diagnosis,
        meds: body.meds || [],
        labs: body.labs || [],
        clinical_notes: body.clinicalNotes,
      })
      .select()
      .maybeSingle();

    if (error) {
      this.logger.error(
        `Failed to create clinical protocol for doctor ${doctorId}: ${error.message}`,
        error,
      );
      throw new BadRequestException({
        message:
          'Unable to create clinical protocol. Please check your parameters and try again.',
        errorCode: ERROR_CODES.BAD_REQUEST,
      });
    }
    return data;
  }
}
