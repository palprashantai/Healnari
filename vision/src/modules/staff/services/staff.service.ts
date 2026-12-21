import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { AuthUser } from '@/core/decorators/current-user.decorator';
import { ERROR_MESSAGES } from '@/core/constants/errors.constant';
import {
  CreateLeaveDto,
  CreateStaffDto,
  UpdateStaffDto,
} from '@/modules/staff/controllers/staff.controller';

@Injectable()
export class StaffService {
  constructor(private readonly supabase: SupabaseService) {}

  private requireDoctor(user: AuthUser) {
    if (user.profile.role !== ProfileRole.DOCTOR)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
  }

  async list(user: AuthUser) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('staff_members')
      .select()
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: true });
    if (error) throw new InternalServerErrorException('Unable to load staff records. Please retry.');
    return data || [];
  }

  async create(user: AuthUser, body: CreateStaffDto) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('staff_members')
      .insert({
        doctor_id: user.id,
        name: body.name,
        role: body.role,
        shift: body.shift,
        phone: body.phone,
      })
      .select()
      .maybeSingle();
    if (error || !data) throw new InternalServerErrorException('Unable to create staff member. Please retry.');
    return data;
  }

  private async ownStaff(user: AuthUser, id: string) {
    const { data: staff, error } = await this.supabase.admin
      .from('staff_members')
      .select()
      .eq('id', id)
      .maybeSingle();
    if (error) throw new InternalServerErrorException('Unable to verify staff ownership. Please retry.');
    if (!staff) throw new NotFoundException(ERROR_MESSAGES.STAFF_NOT_FOUND);
    if (staff.doctor_id !== user.id)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
    return staff;
  }

  async update(user: AuthUser, id: string, body: UpdateStaffDto) {
    this.requireDoctor(user);
    await this.ownStaff(user, id);
    const { data, error } = await this.supabase.admin
      .from('staff_members')
      .update(body)
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error || !data) throw new InternalServerErrorException('Unable to update staff member. Please retry.');
    return data;
  }

  async remove(user: AuthUser, id: string) {
    this.requireDoctor(user);
    await this.ownStaff(user, id);
    const { error } = await this.supabase.admin.from('staff_members').delete().eq('id', id);
    if (error) throw new InternalServerErrorException('Unable to remove staff member. Please retry.');
    return { id };
  }

  async listLeaves(user: AuthUser) {
    this.requireDoctor(user);
    const { data, error } = await this.supabase.admin
      .from('leave_requests')
      .select()
      .eq('doctor_id', user.id)
      .order('created_at', { ascending: false });
    if (error) throw new InternalServerErrorException('Unable to load leave records. Please retry.');
    return data || [];
  }

  async createLeave(user: AuthUser, body: CreateLeaveDto) {
    this.requireDoctor(user);
    if (body.fromDate > body.toDate) throw new BadRequestException('Leave end date must be on or after its start date.');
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
    if (error || !data) throw new InternalServerErrorException('Unable to create leave request. Please retry.');
    return data;
  }

  async updateLeave(user: AuthUser, id: string, status: string) {
    this.requireDoctor(user);
    const { data: leave, error: readError } = await this.supabase.admin
      .from('leave_requests')
      .select()
      .eq('id', id)
      .maybeSingle();
    if (readError) throw new InternalServerErrorException('Unable to verify leave ownership. Please retry.');
    if (!leave) throw new NotFoundException(ERROR_MESSAGES.LEAVE_NOT_FOUND);
    if (leave.doctor_id !== user.id)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);

    const { data, error } = await this.supabase.admin
      .from('leave_requests')
      .update({ status })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error || !data) throw new InternalServerErrorException('Unable to update leave request. Please retry.');
    return data;
  }
}
