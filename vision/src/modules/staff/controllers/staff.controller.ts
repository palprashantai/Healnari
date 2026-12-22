import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam, ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { StaffService } from '@/modules/staff/services/staff.service';
import type { StaffRoleKey } from '@/modules/staff/services/staff.service';
import { ResponseHelper } from '@/core/helpers/response.helper';
import { SUCCESS_MESSAGES } from '@/core/constants/messages.constant';
import { CurrentUser } from '@/core/decorators/current-user.decorator';
import type { AuthUser } from '@/core/decorators/current-user.decorator';
import { Public } from '@/core/decorators/public.decorator';

const STAFF_ROLE_KEYS: StaffRoleKey[] = [
  'receptionist',
  'clinic_assistant',
  'nurse',
  'billing',
];

const EMPLOYMENT_TYPES = ['Full-Time', 'Part-Time', 'Contract', 'Intern'];
const SALARY_TYPES = ['Monthly', 'Hourly', 'Per-Shift'];
const ATTENDANCE_STATUSES = [
  'Present',
  'Half Day',
  'Absent',
  'On Leave',
  'Week Off',
  'Holiday',
];
const PAYROLL_STATUSES = ['Draft', 'Processed', 'Paid'];
const PAYMENT_METHODS = ['Bank Transfer', 'UPI', 'Cash', 'Cheque'];

export class CreateStaffDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @ApiProperty({ description: 'Required work email address' })
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  role: string;

  @ApiProperty({ required: false, enum: STAFF_ROLE_KEYS })
  @IsOptional()
  @IsIn(STAFF_ROLE_KEYS)
  roleKey?: StaffRoleKey;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  shift: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9+\s\-()]{7,20}$/)
  phone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  employeeCode?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  department?: string;

  @ApiProperty({ required: false, enum: EMPLOYMENT_TYPES })
  @IsOptional()
  @IsIn(EMPLOYMENT_TYPES)
  employmentType?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  workingDays?: string[];

  @ApiProperty({ required: false, example: '09:00' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  workStartTime?: string;

  @ApiProperty({ required: false, example: '17:00' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  workEndTime?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(168)
  weeklyHours?: number;

  @ApiProperty({ required: false, enum: SALARY_TYPES })
  @IsOptional()
  @IsIn(SALARY_TYPES)
  salaryType?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  baseSalary?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  allowances?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  defaultDeductions?: number;

  @ApiProperty({ required: false, example: 'INR' })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  salaryCurrency?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  payDay?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  bankAccountHolder?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  bankName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  bankAccountLast4?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  bankIfsc?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  upiId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  annualLeaveQuota?: number;

  @ApiProperty({ required: false, example: '2026-12-22' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  joiningDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({ required: false, default: true })
  @IsOptional()
  @IsBoolean()
  sendLoginEmail?: boolean;
}

export class UpdateStaffDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @ApiProperty({ required: false, description: 'Required work email address' })
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  role?: string;

  @ApiProperty({ required: false, enum: STAFF_ROLE_KEYS })
  @IsOptional()
  @IsIn(STAFF_ROLE_KEYS)
  roleKey?: StaffRoleKey;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  shift?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9+\s\-()]{7,20}$/)
  phone?: string;

  @ApiProperty({ required: false, enum: ['On Duty', 'Off Duty'] })
  @IsOptional()
  @IsIn(['On Duty', 'Off Duty'])
  status?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  employeeCode?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  department?: string;

  @ApiProperty({ required: false, enum: EMPLOYMENT_TYPES })
  @IsOptional()
  @IsIn(EMPLOYMENT_TYPES)
  employmentType?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  workingDays?: string[];

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  workStartTime?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  workEndTime?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(168)
  weeklyHours?: number;

  @ApiProperty({ required: false, enum: SALARY_TYPES })
  @IsOptional()
  @IsIn(SALARY_TYPES)
  salaryType?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  baseSalary?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  allowances?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  defaultDeductions?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  salaryCurrency?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  payDay?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  bankAccountHolder?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  bankName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  bankAccountLast4?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  bankIfsc?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  upiId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  annualLeaveQuota?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  joiningDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreateLeaveDto {
  @ApiProperty()
  @IsUUID()
  staffId: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  leaveType: string;

  @ApiProperty({ example: '2026-09-10' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate: string;

  @ApiProperty({ example: '2026-09-15' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  reason?: string;
}

export class UpdateLeaveDto {
  @ApiProperty({ enum: ['Approved', 'Rejected'] })
  @IsIn(['Approved', 'Rejected'])
  status: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reviewerNote?: string;
}

export class MarkAttendanceDto {
  @ApiProperty()
  @IsUUID()
  staffId: string;

  @ApiProperty({ example: '2026-12-22' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  attendanceDate: string;

  @ApiProperty({ enum: ATTENDANCE_STATUSES })
  @IsIn(ATTENDANCE_STATUSES)
  status: string;

  @ApiProperty({ required: false, example: '09:00' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  checkInTime?: string;

  @ApiProperty({ required: false, example: '17:00' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  checkOutTime?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(24)
  hoursWorked?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(16)
  overtimeHours?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;
}

export class BulkAttendanceDto {
  @ApiProperty({ example: '2026-12-22' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  attendanceDate: string;

  @ApiProperty({ enum: ATTENDANCE_STATUSES })
  @IsIn(ATTENDANCE_STATUSES)
  status: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  staffIds?: string[];
}

export class GeneratePayrollDto {
  @ApiProperty({ example: '2026-12' })
  @IsString()
  @Matches(/^\d{4}-\d{2}$/)
  month: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  staffId?: string;
}

export class UpdatePayrollDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  bonus?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  overtimePay?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  deductions?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  lossOfPayDeduction?: number;

  @ApiProperty({ required: false, enum: PAYROLL_STATUSES })
  @IsOptional()
  @IsIn(PAYROLL_STATUSES)
  status?: 'Draft' | 'Processed' | 'Paid';

  @ApiProperty({ required: false, enum: PAYMENT_METHODS })
  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  paymentMethod?: 'Bank Transfer' | 'UPI' | 'Cash' | 'Cheque';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  paymentReference?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  notes?: string;
}

export class StaffClockDto {
  @ApiProperty()
  @IsUUID()
  doctorId: string;

  @ApiProperty({ enum: ['clock_in', 'clock_out'] })
  @IsIn(['clock_in', 'clock_out'])
  action: 'clock_in' | 'clock_out';
}

export class StaffApplyLeaveDto {
  @ApiProperty()
  @IsUUID()
  doctorId: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  leaveType: string;

  @ApiProperty({ example: '2026-12-26' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate: string;

  @ApiProperty({ example: '2026-12-27' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  reason?: string;
}

export class InviteStaffDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @ApiProperty({ description: 'Required work email address' })
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9+\s\-()]{7,20}$/)
  phone?: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  designation: string;

  @ApiProperty({ enum: STAFF_ROLE_KEYS })
  @IsIn(STAFF_ROLE_KEYS)
  roleKey: StaffRoleKey;
}

export class AcceptStaffInvitationDto {
  @ApiProperty()
  @IsString()
  @MinLength(32)
  @MaxLength(128)
  token: string;

  @ApiProperty({ minLength: 8, maxLength: 128 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;
}

export class AcceptExistingStaffInvitationDto {
  @ApiProperty()
  @IsString()
  @MinLength(32)
  @MaxLength(128)
  token: string;
}

export class UpdateMembershipDto {
  @ApiProperty({ required: false, enum: STAFF_ROLE_KEYS })
  @IsOptional()
  @IsIn(STAFF_ROLE_KEYS)
  roleKey?: StaffRoleKey;

  @ApiProperty({ required: false, enum: ['active', 'inactive', 'revoked'] })
  @IsOptional()
  @IsIn(['active', 'inactive', 'revoked'])
  status?: 'active' | 'inactive' | 'revoked';
}

@ApiTags('Doctor staff')
@Controller('api/staff')
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  @ApiOperation({ summary: "List the caller doctor's clinic HRMS roster" })
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.list(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('summary')
  async summary(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.summary(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('invitations')
  async listInvitations(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.listInvitations(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('memberships')
  async teamMemberships(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.teamMemberships(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Put('memberships/:id')
  @ApiParam({ name: 'id' })
  async updateMembership(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateMembershipDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.updateMembership(user, id, body),
      SUCCESS_MESSAGES.STAFF_UPDATED,
    );
  }

  @Post('invitations')
  async invite(@CurrentUser() user: AuthUser, @Body() body: InviteStaffDto) {
    return ResponseHelper.success(
      await this.staffService.invite(user, body),
      'Invitation sent.',
    );
  }

  @Post('invitations/accept')
  @Public()
  async acceptInvitation(@Body() body: AcceptStaffInvitationDto) {
    return ResponseHelper.success(
      await this.staffService.acceptInvitation(body.token, body.password),
      'Staff account created. You can now sign in.',
    );
  }

  @Post('invitations/accept-existing')
  async acceptExistingInvitation(
    @CurrentUser() user: AuthUser,
    @Body() body: AcceptExistingStaffInvitationDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.acceptInvitationForExistingStaff(
        user,
        body.token,
      ),
      'Clinic membership activated.',
    );
  }

  @Delete('invitations/:id')
  @ApiParam({ name: 'id' })
  async revokeInvitation(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.revokeInvitation(user, id),
      'Invitation revoked.',
    );
  }

  @Post('invitations/:id/resend')
  @ApiParam({ name: 'id' })
  async resendInvitation(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.resendInvitation(user, id),
      'Invitation email resent.',
    );
  }

  @Get('me/memberships')
  async memberships(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.memberships(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('me/hrms')
  async myHrmsProfile(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.staffSelfHrms(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('me/attendance/clock')
  async staffClock(@CurrentUser() user: AuthUser, @Body() body: StaffClockDto) {
    return ResponseHelper.success(
      await this.staffService.staffSelfClock(user, body.doctorId, body.action),
      SUCCESS_MESSAGES.DATA_UPDATED,
    );
  }

  @Post('me/leaves')
  async staffApplyLeave(
    @CurrentUser() user: AuthUser,
    @Body() body: StaffApplyLeaveDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffApplyLeave(user, body),
      SUCCESS_MESSAGES.LEAVE_UPDATED,
    );
  }

  @Get('me/teams/:doctorId/appointments')
  @ApiParam({ name: 'doctorId' })
  async staffAppointments(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffAppointments(user, doctorId),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('me/teams/:doctorId/patients/:patientId')
  async staffPatientBasic(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
    @Param('patientId', new ParseUUIDPipe()) patientId: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffPatientBasic(user, doctorId, patientId),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('me/teams/:doctorId/billing')
  @ApiParam({ name: 'doctorId' })
  async staffBilling(
    @CurrentUser() user: AuthUser,
    @Param('doctorId', new ParseUUIDPipe()) doctorId: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.staffBilling(user, doctorId),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('attendance')
  async listAttendance(
    @CurrentUser() user: AuthUser,
    @Query('date') date?: string,
    @Query('month') month?: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.listAttendance(user, { date, month }),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('attendance')
  async markAttendance(
    @CurrentUser() user: AuthUser,
    @Body() body: MarkAttendanceDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.markAttendance(user, body),
      'Attendance saved.',
    );
  }

  @Post('attendance/bulk')
  async bulkAttendance(
    @CurrentUser() user: AuthUser,
    @Body() body: BulkAttendanceDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.bulkAttendance(user, body),
      'Bulk attendance updated.',
    );
  }

  @Get('payroll')
  async listPayroll(
    @CurrentUser() user: AuthUser,
    @Query('month') month?: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.listPayroll(user, month),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('payroll/generate')
  async generatePayroll(
    @CurrentUser() user: AuthUser,
    @Body() body: GeneratePayrollDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.generatePayroll(user, body.month, body.staffId),
      'Monthly payroll generated.',
    );
  }

  @Put('payroll/:id')
  @ApiParam({ name: 'id' })
  async updatePayroll(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdatePayrollDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.updatePayroll(user, id, body),
      'Payroll record updated.',
    );
  }

  @Get('activity')
  async activity(
    @CurrentUser() user: AuthUser,
    @Query('limit') limit?: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.activity(user, Number(limit) || 50),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('leaves')
  async listLeaves(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(
      await this.staffService.listLeaves(user),
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('leaves')
  async createLeave(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateLeaveDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.createLeave(user, body),
      SUCCESS_MESSAGES.LEAVE_UPDATED,
    );
  }

  @Put('leaves/:id')
  @ApiParam({ name: 'id' })
  async updateLeave(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateLeaveDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.updateLeave(
        user,
        id,
        body.status,
        body.reviewerNote,
      ),
      SUCCESS_MESSAGES.LEAVE_UPDATED,
    );
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() body: CreateStaffDto) {
    return ResponseHelper.success(
      await this.staffService.create(user, body),
      SUCCESS_MESSAGES.STAFF_ADDED,
    );
  }

  @Post(':id/send-credentials')
  @ApiParam({ name: 'id' })
  async sendCredentials(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.sendLoginCredentials(user, id),
      'Staff login details emailed.',
    );
  }

  @Put(':id')
  @ApiParam({ name: 'id' })
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateStaffDto,
  ) {
    return ResponseHelper.success(
      await this.staffService.update(user, id, body),
      SUCCESS_MESSAGES.STAFF_UPDATED,
    );
  }

  @Delete(':id')
  @ApiParam({ name: 'id' })
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return ResponseHelper.success(
      await this.staffService.remove(user, id),
      SUCCESS_MESSAGES.STAFF_UPDATED,
    );
  }
}
