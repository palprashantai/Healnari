import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { EmailService } from '@/core/email/email.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { AuthUser } from '@/core/decorators/current-user.decorator';
import { ERROR_MESSAGES } from '@/core/constants/errors.constant';

export const STAFF_ROLE_PERMISSIONS = {
  receptionist: ['appointments.view', 'patients.basic.view'],
  clinic_assistant: ['appointments.view', 'patients.basic.view'],
  nurse: ['appointments.view', 'patients.basic.view'],
  billing: ['billing.view', 'payments.status.view'],
} as const;

export type StaffRoleKey = keyof typeof STAFF_ROLE_PERMISSIONS;

export interface CreateStaffInput {
  name: string;
  email: string;
  role: string;
  shift: string;
  phone?: string;
}

export interface UpdateStaffInput {
  name?: string;
  email?: string;
  role?: string;
  shift?: string;
  phone?: string;
  status?: string;
}

export interface InviteStaffInput {
  name: string;
  email: string;
  phone?: string;
  designation: string;
  roleKey: StaffRoleKey;
}

@Injectable()
export class StaffService {
  private readonly logger = new Logger(StaffService.name);
  constructor(
    private readonly supabase: SupabaseService,
    private readonly emails: EmailService,
  ) {}

  private requireDoctor(user: AuthUser) {
    if (user.profile.role !== ProfileRole.DOCTOR) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
  }

  private requireStaff(user: AuthUser) {
    if (user.profile.role !== ProfileRole.STAFF) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
  }

  private async requireStaffPermission(
    user: AuthUser,
    doctorId: string,
    permission: string,
  ) {
    this.requireStaff(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .select('id, permissions')
      .eq('doctor_id', doctorId)
      .eq('staff_user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Unable to verify clinic access. Please retry.',
      );
    }
    if (!data || !Array.isArray(data.permissions) || !data.permissions.includes(permission)) {
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    }
    return data;
  }

  private requireVerifiedDoctor(user: AuthUser) {
    this.requireDoctor(user);
    if (
      !user.profile.kyc_verified ||
      (user.profile.status && user.profile.status !== 'Active')
    ) {
      throw new ForbiddenException(
        'Only an active, verified doctor can manage staff access.',
      );
    }
  }

  private cleanEmail(email: string) {
    return email.trim().toLowerCase();
  }

  private rolePermissions(roleKey: StaffRoleKey) {
    return [...STAFF_ROLE_PERMISSIONS[roleKey]];
  }

  private invitationLink(token: string) {
    const clientUrl =
      process.env.CLIENT_URL ||
      process.env.FRONTEND_URL ||
      'http://localhost:3000';
    return `${clientUrl.replace(/\/$/, '')}/staff-invitation?token=${encodeURIComponent(token)}`;
  }

  private async writeActivity(
    doctorId: string,
    actorUserId: string,
    action: string,
    values: {
      membershipId?: string;
      invitationId?: string;
      safeDetails?: Record<string, unknown>;
    } = {},
  ) {
    const { error } = await this.supabase.admin
      .from('doctor_staff_activity')
      .insert({
        doctor_id: doctorId,
        actor_user_id: actorUserId,
        membership_id: values.membershipId || null,
        invitation_id: values.invitationId || null,
        action,
        safe_details: values.safeDetails || {},
      });
    if (error)
      this.logger.error(
        `Unable to record staff activity ${action} for doctor ${doctorId}: ${error.message}`,
      );
  }

  async list(user: AuthUser) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('staff_members')
      .select(
        'id, doctor_id, name, email, role, shift, phone, status, joined_on, created_at, updated_at',
      )
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: true });
    if (error)
      throw new InternalServerErrorException(
        'Unable to load staff records. Please retry.',
      );
    return data || [];
  }

  async create(user: AuthUser, body: CreateStaffInput) {
    this.requireDoctor(user);
    const email = this.cleanEmail(body.email);
    const { data, error } = await this.supabase.admin
      .from('staff_members')
      .insert({
        doctor_id: user.id,
        name: body.name.trim(),
        email,
        role: body.role.trim(),
        shift: body.shift.trim(),
        phone: body.phone?.trim() || null,
      })
      .select()
      .maybeSingle();
    if (error?.code === '23505') {
      throw new ConflictException(
        'This email is already on your clinic staff list.',
      );
    }
    if (error || !data)
      throw new InternalServerErrorException(
        'Unable to create staff member. Please retry.',
      );
    await this.writeActivity(user.id, user.id, 'roster_member_added', {
      safeDetails: { role: body.role.trim() },
    });
    return data;
  }

  private async ownStaff(user: AuthUser, id: string) {
    const { data: staff, error } = await this.supabase.admin
      .from('staff_members')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error)
      throw new InternalServerErrorException(
        'Unable to verify staff ownership. Please retry.',
      );
    if (!staff) throw new NotFoundException(ERROR_MESSAGES.STAFF_NOT_FOUND);
    if (staff.doctor_id !== user.id)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    return staff;
  }

  async update(user: AuthUser, id: string, body: UpdateStaffInput) {
    this.requireDoctor(user);
    const existingStaff = await this.ownStaff(user, id);
    if (
      body.email &&
      existingStaff.email &&
      this.cleanEmail(body.email) !== this.cleanEmail(existingStaff.email)
    ) {
      const { data: linkedMembership } = await this.supabase.admin
        .from('doctor_staff_memberships')
        .select('id')
        .eq('doctor_id', user.id)
        .ilike('staff_email', existingStaff.email)
        .maybeSingle();
      if (linkedMembership) {
        throw new ConflictException(
          'This staff account is linked to its invitation email. Revoke the membership and invite the new email address.',
        );
      }
    }
    const patch: Record<string, unknown> = { ...body };
    if (body.name !== undefined) patch.name = body.name.trim();
    if (body.email !== undefined) patch.email = this.cleanEmail(body.email);
    if (body.phone !== undefined) patch.phone = body.phone.trim() || null;
    const { data, error } = await this.supabase.admin
      .from('staff_members')
      .update(patch)
      .eq('id', id)
      .eq('doctor_id', user.id)
      .select()
      .maybeSingle();
    if (error?.code === '23505')
      throw new ConflictException(
        'This email is already on your clinic staff list.',
      );
    if (error || !data)
      throw new InternalServerErrorException(
        'Unable to update staff member. Please retry.',
      );
    await this.writeActivity(user.id, user.id, 'roster_member_updated', {
      safeDetails: { staffId: id },
    });
    return data;
  }

  async remove(user: AuthUser, id: string) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin.rpc(
      'deactivate_doctor_staff_roster_entry',
      { p_doctor_id: user.id, p_roster_staff_id: id, p_actor_user_id: user.id },
    );
    if (error) {
      throw new InternalServerErrorException(
        'Unable to deactivate staff or revoke clinic access. Please retry.',
      );
    }
    return { id, status: 'Off Duty', revokedMemberships: data || 0 };
  }

  async listLeaves(user: AuthUser) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('leave_requests')
      .select()
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: false });
    if (error)
      throw new InternalServerErrorException(
        'Unable to load leave records. Please retry.',
      );
    return data || [];
  }

  async createLeave(
    user: AuthUser,
    body: {
      staffId: string;
      leaveType: string;
      fromDate: string;
      toDate: string;
    },
  ) {
    this.requireDoctor(user);
    if (body.fromDate > body.toDate)
      throw new BadRequestException(
        'Leave end date must be on or after its start date.',
      );
    await this.ownStaff(user, body.staffId);
    const { data, error } = await this.supabase.admin
      .from('leave_requests')
      .insert({
        staff_id: body.staffId,
        doctor_id: user.id,
        leave_type: body.leaveType,
        from_date: body.fromDate,
        to_date: body.toDate,
      })
      .select()
      .maybeSingle();
    if (error || !data)
      throw new InternalServerErrorException(
        'Unable to create leave request. Please retry.',
      );
    return data;
  }

  async updateLeave(user: AuthUser, id: string, status: string) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('leave_requests')
      .update({ status })
      .eq('id', id)
      .eq('doctor_id', user.id)
      .select()
      .maybeSingle();
    if (error)
      throw new InternalServerErrorException(
        'Unable to update leave request. Please retry.',
      );
    if (!data) throw new NotFoundException(ERROR_MESSAGES.LEAVE_NOT_FOUND);
    return data;
  }

  async summary(user: AuthUser) {
    this.requireDoctor(user);
    const [staffResult, inviteResult] = await Promise.all([
      this.supabase.admin
        .from('staff_members')
        .select('id, status', { count: 'exact' })
        .eq('doctor_id', user.id),
      this.supabase.admin
        .from('doctor_staff_invitations')
        .select('id, status, expires_at')
        .eq('doctor_id', user.id),
    ]);
    if (staffResult.error || inviteResult.error) {
      throw new InternalServerErrorException(
        'Unable to load staff summary. Please retry.',
      );
    }
    const staff = staffResult.data || [];
    const invitations = inviteResult.data || [];
    return {
      total: staff.length,
      active: staff.filter((item) => item.status === 'On Duty').length,
      inactive: staff.filter((item) => item.status !== 'On Duty').length,
      pendingInvitations: invitations.filter(
        (item) =>
          item.status === 'pending' &&
          new Date(item.expires_at).getTime() > Date.now(),
      ).length,
      canManageAccess: Boolean(
        user.profile.kyc_verified &&
        (!user.profile.status || user.profile.status === 'Active'),
      ),
    };
  }

  async listInvitations(user: AuthUser) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .select(
        'id, email, full_name, designation, role_key, status, expires_at, created_at',
      )
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: false });
    if (error)
      throw new InternalServerErrorException(
        'Unable to load staff invitations. Please retry.',
      );
    return (data || []).map((invite) => ({
      ...invite,
      status:
        invite.status === 'pending' &&
        new Date(invite.expires_at).getTime() <= Date.now()
          ? 'expired'
          : invite.status,
    }));
  }

  async teamMemberships(user: AuthUser) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .select(
        'id, staff_user_id, staff_email, designation, role_key, permissions, status, joined_on, created_at, staff:profiles!doctor_staff_memberships_staff_user_id_fkey(full_name, avatar_url)',
      )
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: true });
    if (error)
      throw new InternalServerErrorException(
        'Unable to load staff memberships. Please retry.',
      );
    return (data || []).map(({ staff, ...membership }) => ({
      ...membership,
      fullName: (staff as any)?.full_name || membership.staff_email,
      avatarUrl: (staff as any)?.avatar_url || null,
      canManage: Boolean(
        user.profile.kyc_verified &&
        (!user.profile.status || user.profile.status === 'Active'),
      ),
    }));
  }

  async updateMembership(
    user: AuthUser,
    id: string,
    body: {
      roleKey?: StaffRoleKey;
      status?: 'active' | 'inactive' | 'revoked';
    },
  ) {
    this.requireVerifiedDoctor(user);
    if (!body.roleKey && !body.status)
      throw new BadRequestException(
        'Choose a role or membership status to update.',
      );
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (body.roleKey) {
      patch.role_key = body.roleKey;
      patch.permissions = this.rolePermissions(body.roleKey);
    }
    if (body.status) patch.status = body.status;
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .update(patch)
      .eq('id', id)
      .eq('doctor_id', user.id)
      .select(
        'id, staff_user_id, staff_email, designation, role_key, permissions, status, joined_on',
      )
      .maybeSingle();
    if (error)
      throw new InternalServerErrorException(
        'Unable to update staff membership. Please retry.',
      );
    if (!data) throw new NotFoundException('Staff membership not found.');
    await this.writeActivity(
      user.id,
      user.id,
      body.roleKey ? 'membership_role_changed' : 'membership_status_changed',
      {
        membershipId: id,
        safeDetails: { roleKey: data.role_key, status: data.status },
      },
    );
    return data;
  }

  async invite(user: AuthUser, body: InviteStaffInput) {
    this.requireVerifiedDoctor(user);
    const email = this.cleanEmail(body.email);
    const { data: existingProfile, error: profileError } =
      await this.supabase.admin
        .from('profiles')
        .select('id, role')
        .ilike('email', email)
        .maybeSingle();
    if (profileError)
      throw new InternalServerErrorException(
        'Unable to verify staff email. Please retry.',
      );
    if (existingProfile && existingProfile.role === ProfileRole.STAFF) {
      const { data: membership } = await this.supabase.admin
        .from('doctor_staff_memberships')
        .select('id, status')
        .eq('doctor_id', user.id)
        .eq('staff_user_id', existingProfile.id)
        .maybeSingle();
      if (membership?.status === 'active')
        throw new ConflictException(
          'This person is already an active member of your team.',
        );
    } else if (existingProfile) {
      throw new ConflictException(
        'This email already belongs to another HealNari account type. Use the staff member’s dedicated work email.',
      );
    }

    const { data: rosterMatch } = await this.supabase.admin
      .from('staff_members')
      .select('id')
      .eq('doctor_id', user.id)
      .ilike('email', email)
      .maybeSingle();
    if (rosterMatch && !existingProfile)
      throw new ConflictException(
        'This email is already on your clinic roster.',
      );

    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { data: invitation, error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .insert({
        doctor_id: user.id,
        email,
        full_name: body.name.trim(),
        phone: body.phone?.trim() || null,
        designation: body.designation.trim(),
        role_key: body.roleKey,
        permissions: this.rolePermissions(body.roleKey),
        token_hash: tokenHash,
        expires_at: new Date(
          Date.now() + 7 * 24 * 60 * 60 * 1000,
        ).toISOString(),
        invited_by: user.id,
      })
      .select(
        'id, email, full_name, designation, role_key, status, expires_at, created_at',
      )
      .single();
    if (error || !invitation) {
      if (error?.code === '23505')
        throw new ConflictException(
          'A pending invitation already exists for this email.',
        );
      throw new InternalServerErrorException(
        'Unable to create staff invitation. Please retry.',
      );
    }

    const link = this.invitationLink(token);
    const sent = await this.emails.sendMail({
      to: email,
      subject: `${user.profile.full_name || 'Your clinic'} invited you to HealNari`,
      text: `You have been invited to join ${user.profile.full_name || 'a clinic'} on HealNari as ${body.designation}. This invitation expires in 7 days. Open this secure link to set up your account: ${link}`,
      html: `<p>${this.escapeHtml(user.profile.full_name || 'A clinic')} invited you to join HealNari as <strong>${this.escapeHtml(body.designation)}</strong>.</p><p>This secure invitation expires in 7 days.</p><p><a href="${link}">Accept invitation and set up your account</a></p>`,
      event: 'doctor_staff_invitation',
      entityType: 'doctor_staff_invitation',
      entityId: invitation.id,
    });
    if (!sent) {
      await this.supabase.admin
        .from('doctor_staff_invitations')
        .update({ status: 'revoked' })
        .eq('id', invitation.id);
      throw new InternalServerErrorException(
        'Invitation email could not be delivered. Please retry.',
      );
    }
    await this.writeActivity(user.id, user.id, 'invitation_sent', {
      invitationId: invitation.id,
      safeDetails: { roleKey: body.roleKey },
    });
    return invitation;
  }

  private escapeHtml(value: string) {
    return value.replace(
      /[&<>"']/g,
      (character) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[character] || character,
    );
  }

  async revokeInvitation(user: AuthUser, id: string) {
    this.requireVerifiedDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .update({ status: 'revoked' })
      .eq('id', id)
      .eq('doctor_id', user.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();
    if (error)
      throw new InternalServerErrorException(
        'Unable to revoke invitation. Please retry.',
      );
    if (!data) throw new NotFoundException('Pending invitation not found.');
    await this.writeActivity(user.id, user.id, 'invitation_revoked', {
      invitationId: id,
    });
    return { id, status: 'revoked' };
  }

  async resendInvitation(user: AuthUser, id: string) {
    this.requireVerifiedDoctor(user);
    const { data: invite, error: readError } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .select('id, email, full_name, designation, status')
      .eq('id', id)
      .eq('doctor_id', user.id)
      .maybeSingle();
    if (readError)
      throw new InternalServerErrorException(
        'Unable to load invitation. Please retry.',
      );
    if (!invite || !['pending', 'expired'].includes(invite.status)) {
      throw new BadRequestException(
        'Only pending or expired invitations can be resent.',
      );
    }
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .update({
        token_hash: tokenHash,
        status: 'pending',
        expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
      })
      .eq('id', id)
      .eq('doctor_id', user.id);
    if (error)
      throw new InternalServerErrorException(
        'Unable to refresh the invitation. Please retry.',
      );
    const link = this.invitationLink(token);
    const sent = await this.emails.sendMail({
      to: invite.email,
      subject: `Your HealNari clinic invitation was renewed`,
      text: `You have been invited to join ${user.profile.full_name || 'a clinic'} on HealNari as ${invite.designation}. This invitation expires in 7 days. Set up your account here: ${link}`,
      html: `<p>Your invitation to join ${this.escapeHtml(user.profile.full_name || 'a clinic')} as <strong>${this.escapeHtml(invite.designation)}</strong> has been renewed.</p><p>This secure link expires in 7 days.</p><p><a href="${link}">Accept invitation</a></p>`,
      event: 'doctor_staff_invitation_resent',
      entityType: 'doctor_staff_invitation',
      entityId: invite.id,
    });
    if (!sent)
      throw new InternalServerErrorException(
        'The invitation was renewed, but email delivery failed. Retry sending the invitation.',
      );
    await this.writeActivity(user.id, user.id, 'invitation_resent', {
      invitationId: invite.id,
    });
    return { id: invite.id, status: 'pending' };
  }

  async memberships(user: AuthUser) {
    this.requireStaff(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_memberships')
      .select(
        'id, doctor_id, designation, role_key, permissions, status, joined_on, doctor:profiles!doctor_staff_memberships_doctor_id_fkey(full_name, specialty)',
      )
      .eq('staff_user_id', user.id)
      .eq('status', 'active')
      .order('created_at', { ascending: true });
    if (error)
      throw new InternalServerErrorException(
        'Unable to load your clinic memberships. Please retry.',
      );
    return (data || []).map(({ doctor, ...membership }) => ({
      ...membership,
      doctorName: (doctor as any)?.full_name || 'Clinic',
      doctorSpecialty: (doctor as any)?.specialty || null,
    }));
  }

  async staffAppointments(user: AuthUser, doctorId: string) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'appointments.view',
    );
    await this.requireStaffPermission(user, doctorId, 'patients.basic.view');
    const { data, error } = await this.supabase.admin
      .from('appointments')
      .select('id, patient_id, doctor_id, type, status, scheduled_date, scheduled_time, created_at, patient:profiles!appointments_patient_id_fkey(full_name, phone)')
      .eq('doctor_id', doctorId)
      .is('deleted_at', null)
      .order('scheduled_date', { ascending: true })
      .order('scheduled_time', { ascending: true })
      .limit(200);
    if (error) {
      throw new InternalServerErrorException(
        'Unable to load authorized clinic appointments. Please retry.',
      );
    }
    const result = (data || []).map(({ patient, ...appointment }) => ({
      ...appointment,
      patientName: (patient as any)?.full_name || 'Patient',
      patientPhone: (patient as any)?.phone || null,
    }));
    await this.writeActivity(user.id, user.id, 'appointments_viewed', {
      membershipId: membership.id,
      safeDetails: { recordCount: result.length },
    });
    return result;
  }

  async staffPatientBasic(user: AuthUser, doctorId: string, patientId: string) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'patients.basic.view',
    );
    const { data: careLink, error: linkError } = await this.supabase.admin
      .from('appointments')
      .select('id')
      .eq('doctor_id', doctorId)
      .eq('patient_id', patientId)
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();
    if (linkError) {
      throw new InternalServerErrorException(
        'Unable to verify the clinic patient relationship. Please retry.',
      );
    }
    if (!careLink) throw new NotFoundException('Patient not found in this clinic.');
    const { data: patient, error } = await this.supabase.admin
      .from('profiles')
      .select('id, full_name, phone, avatar_url')
      .eq('id', patientId)
      .eq('role', ProfileRole.PATIENT)
      .maybeSingle();
    if (error) {
      throw new InternalServerErrorException(
        'Unable to load basic patient details. Please retry.',
      );
    }
    if (!patient) throw new NotFoundException('Patient not found in this clinic.');
    await this.writeActivity(user.id, user.id, 'patient_basic_details_viewed', {
      membershipId: membership.id,
      safeDetails: { patientId },
    });
    return patient;
  }

  async staffBilling(user: AuthUser, doctorId: string) {
    const membership = await this.requireStaffPermission(
      user,
      doctorId,
      'billing.view',
    );
    const { data, error } = await this.supabase.admin
      .from('payments')
      .select('id, appointment_id, amount, status, method, service, category, created_at')
      .eq('doctor_id', doctorId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) {
      throw new InternalServerErrorException(
        'Unable to load clinic billing records. Please retry.',
      );
    }
    const result = data || [];
    await this.writeActivity(user.id, user.id, 'billing_records_viewed', {
      membershipId: membership.id,
      safeDetails: { recordCount: result.length },
    });
    return result;
  }

  async acceptInvitation(token: string, password: string) {
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { data: invitation, error } = await this.supabase.admin
      .from('doctor_staff_invitations')
      .select('id, email, full_name, status, expires_at')
      .eq('token_hash', tokenHash)
      .maybeSingle();
    if (error)
      throw new InternalServerErrorException(
        'Unable to verify invitation. Please retry.',
      );
    if (!invitation || invitation.status !== 'pending')
      throw new BadRequestException(
        'This invitation is invalid or has already been used.',
      );
    if (new Date(invitation.expires_at).getTime() <= Date.now()) {
      await this.supabase.admin
        .from('doctor_staff_invitations')
        .update({ status: 'expired' })
        .eq('id', invitation.id);
      throw new BadRequestException(
        'This invitation has expired. Ask the doctor to send a new one.',
      );
    }

    const { data: authResult, error: authError } =
      await this.supabase.admin.auth.admin.createUser({
        email: invitation.email,
        password,
        email_confirm: true,
        user_metadata: { role: 'staff', full_name: invitation.full_name },
      });
    if (authError || !authResult.user) {
      if (authError?.message.toLowerCase().includes('already')) {
        throw new ConflictException(
          'An account already exists for this email. Sign in to HealNari and ask the doctor to link your account.',
        );
      }
      throw new BadRequestException(
        'Unable to set up this staff account. Check the password and try again.',
      );
    }

    const { data: acceptedId, error: acceptError } =
      await this.supabase.admin.rpc('accept_doctor_staff_invitation', {
        p_token_hash: tokenHash,
        p_staff_user_id: authResult.user.id,
      });
    if (acceptError || !acceptedId) {
      await this.supabase.admin.auth.admin.deleteUser(authResult.user.id);
      throw new InternalServerErrorException(
        'Unable to activate the staff membership. Please contact the doctor and retry.',
      );
    }
    return { accepted: true, email: invitation.email };
  }

  async acceptInvitationForExistingStaff(user: AuthUser, token: string) {
    this.requireStaff(user);
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const { data, error } = await this.supabase.admin.rpc(
      'accept_doctor_staff_invitation',
      { p_token_hash: tokenHash, p_staff_user_id: user.id },
    );
    if (error || !data) {
      throw new BadRequestException(
        'This invitation is invalid, expired, or does not match your signed-in email.',
      );
    }
    return { accepted: true };
  }

  async activity(user: AuthUser, limit = 50) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('doctor_staff_activity')
      .select(
        'id, action, safe_details, created_at, actor:profiles!doctor_staff_activity_actor_user_id_fkey(full_name), membership:doctor_staff_memberships!doctor_staff_activity_membership_id_fkey(staff_email, designation)',
      )
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: false })
      .limit(Math.min(Math.max(limit, 1), 100));
    if (error)
      throw new InternalServerErrorException(
        'Unable to load staff activity. Please retry.',
      );
    return data || [];
  }
}
