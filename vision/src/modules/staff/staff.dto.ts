import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  STAFF_LIFECYCLE_STATUSES,
  STAFF_ROLE_KEYS,
  type PermissionsMap,
  type StaffLifecycleStatus,
  type StaffRoleKey,
} from '@/modules/staff/staff-rbac';

const EMPLOYMENT_TYPES = ['Full-Time', 'Part-Time', 'Contract', 'Intern'];
const ATTENDANCE_STATUSES = [
  'Present',
  'Half Day',
  'Absent',
  'On Leave',
  'Week Off',
  'Holiday',
];
const SALARY_TYPES = ['Monthly', 'Hourly', 'Per-Shift'];
const PAYROLL_STATUSES = ['Draft', 'Processed', 'Paid'];
const PAYMENT_METHODS = ['Bank Transfer', 'UPI', 'Cash', 'Cheque'];
const TASK_CATEGORIES = [
  'Operations',
  'Scheduling',
  'Prep',
  'Billing',
  'Admin',
];
const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
const TASK_STATUSES = ['Pending', 'In Progress', 'Completed', 'Cancelled'];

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

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  roleId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  roleName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsObject()
  permissionsMap?: PermissionsMap;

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

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reportingManager?: string;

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
  @IsInt()
  @Min(0)
  @Max(240)
  breakMinutes?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  weeklyOffDay?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(168)
  weeklyHours?: number;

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

  @ApiProperty({ required: false, enum: ['draft', 'invite'] })
  @IsOptional()
  @IsIn(['draft', 'invite'])
  onboardingAction?: 'draft' | 'invite';
}

export class UpdateStaffDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @ApiProperty({ required: false })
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
  @IsUUID()
  roleId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  roleName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsObject()
  permissionsMap?: PermissionsMap;

  @ApiProperty({ required: false, enum: ['draft', 'invite'] })
  @IsOptional()
  @IsIn(['draft', 'invite'])
  onboardingAction?: 'draft' | 'invite';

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

  @ApiProperty({ required: false, enum: STAFF_LIFECYCLE_STATUSES })
  @IsOptional()
  @IsIn(STAFF_LIFECYCLE_STATUSES)
  lifecycleStatus?: StaffLifecycleStatus;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  deactivationReason?: string;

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

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reportingManager?: string;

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
  @IsInt()
  @Min(0)
  @Max(240)
  breakMinutes?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  weeklyOffDay?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(168)
  weeklyHours?: number;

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

  @ApiProperty({ required: false, enum: SALARY_TYPES })
  @IsOptional()
  @IsIn(SALARY_TYPES)
  salaryType?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10000000)
  baseSalary?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10000000)
  allowances?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10000000)
  defaultDeductions?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsIn(['INR', 'USD'])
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
  @MaxLength(120)
  bankAccountHolder?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  bankName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  bankAccountLast4?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  bankIfsc?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  upiId?: string;
}

export class CreateStaffRoleDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiProperty()
  @IsObject()
  permissionsMap: PermissionsMap;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  restrictions?: string[];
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

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  roleId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  roleName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsObject()
  permissionsMap?: PermissionsMap;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsObject()
  employmentMeta?: Record<string, unknown>;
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

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  roleId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  roleName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsObject()
  permissionsMap?: PermissionsMap;

  @ApiProperty({ required: false, enum: ['active', 'inactive', 'revoked'] })
  @IsOptional()
  @IsIn(['active', 'inactive', 'revoked'])
  status?: 'active' | 'inactive' | 'revoked';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  revokedReason?: string;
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

  @ApiProperty({ required: false, enum: ['Cash', 'UPI', 'Card'] })
  @IsOptional()
  @IsIn(['Cash', 'UPI', 'Card'])
  paymentMethod?: 'Cash' | 'UPI' | 'Card';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  txnRef?: string;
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

export class RequestAttendanceCorrectionDto {
  @ApiProperty()
  @IsUUID()
  doctorId: string;

  @ApiProperty({ example: '2026-12-22' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  attendanceDate: string;

  @ApiProperty({ enum: ATTENDANCE_STATUSES })
  @IsIn(ATTENDANCE_STATUSES)
  requestedStatus: string;

  @ApiProperty({ required: false, example: '09:00' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  requestedCheckIn?: string;

  @ApiProperty({ required: false, example: '17:00' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  requestedCheckOut?: string;

  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(400)
  reason: string;
}

export class ReviewAttendanceCorrectionDto {
  @ApiProperty({ enum: ['Approved', 'Rejected'] })
  @IsIn(['Approved', 'Rejected'])
  decision: 'Approved' | 'Rejected';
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

export class CreateStaffTaskDto {
  @ApiProperty()
  @IsUUID()
  staffId: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  title: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ required: false, enum: TASK_CATEGORIES })
  @IsOptional()
  @IsIn(TASK_CATEGORIES)
  category?: string;

  @ApiProperty({ required: false, enum: TASK_PRIORITIES })
  @IsOptional()
  @IsIn(TASK_PRIORITIES)
  priority?: string;

  @ApiProperty({ required: false, example: '2026-12-25' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dueDate?: string;
}

export class UpdateStaffTaskDto {
  @ApiProperty({ required: false, enum: TASK_STATUSES })
  @IsOptional()
  @IsIn(TASK_STATUSES)
  status?: string;

  @ApiProperty({ required: false, enum: TASK_PRIORITIES })
  @IsOptional()
  @IsIn(TASK_PRIORITIES)
  priority?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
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

export class StaffUpdateAppointmentDto {
  @ApiProperty({
    required: false,
    enum: [
      'Requested',
      'Approved',
      'Upcoming',
      'Waiting',
      'Cancelled',
      'No Show',
    ],
  })
  @IsOptional()
  @IsIn([
    'Requested',
    'Approved',
    'Upcoming',
    'Waiting',
    'Cancelled',
    'No Show',
  ])
  status?: string;

  @ApiProperty({ required: false, example: '2026-12-25' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  scheduledDate?: string;

  @ApiProperty({ required: false, example: '10:30' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  scheduledTime?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;

  @ApiProperty({ required: false, enum: ['Cash', 'UPI', 'Card'] })
  @IsOptional()
  @IsIn(['Cash', 'UPI', 'Card'])
  paymentMethod?: 'Cash' | 'UPI' | 'Card';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  txnRef?: string;
}

export class StaffCheckInDto {
  @ApiProperty({ required: false, enum: ['Cash', 'UPI', 'Card'] })
  @IsOptional()
  @IsIn(['Cash', 'UPI', 'Card'])
  paymentMethod?: 'Cash' | 'UPI' | 'Card';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  txnRef?: string;
}

export class StaffRecordTriageDto {
  @ApiProperty({ required: false, example: '120/80 mmHg' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  bp?: string;

  @ApiProperty({ required: false, example: '76 bpm' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  pulse?: string;

  @ApiProperty({ required: false, example: '98.4 F' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  temp?: string;

  @ApiProperty({ required: false, example: '62 kg' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  weight?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  prepNotes?: string;
}

export class StaffCollectBillingDto {
  @ApiProperty({ enum: ['Cash', 'UPI', 'Card'] })
  @IsIn(['Cash', 'UPI', 'Card'])
  method: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  txnRef?: string;
}

export class StaffCreateAppointmentDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  patientId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  patientName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  patientPhone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsEmail()
  patientEmail?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  isWalkIn?: boolean;

  @ApiProperty({ example: '2026-12-25' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  scheduledDate: string;

  @ApiProperty({ example: '10:30' })
  @IsString()
  @Matches(/^\d{2}:\d{2}$/)
  scheduledTime: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  type?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ApiProperty({ required: false, enum: ['Cash', 'UPI', 'Card'] })
  @IsOptional()
  @IsIn(['Cash', 'UPI', 'Card'])
  paymentMethod?: 'Cash' | 'UPI' | 'Card';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  txnRef?: string;
}

export class GenerateStaffPayrollDto {
  @ApiProperty({ example: '2026-12' })
  @IsString()
  @Matches(/^\d{4}-\d{2}$/)
  payPeriod: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10000000)
  bonus?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10000000)
  overtimePay?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10000000)
  deductions?: number;

  @ApiProperty({ required: false, enum: PAYROLL_STATUSES })
  @IsOptional()
  @IsIn(PAYROLL_STATUSES)
  status?: 'Draft' | 'Processed' | 'Paid';

  @ApiProperty({ required: false, enum: PAYMENT_METHODS })
  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  paymentMethod?: string;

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

export class UpdateStaffPayrollDto {
  @ApiProperty({ required: false, enum: PAYROLL_STATUSES })
  @IsOptional()
  @IsIn(PAYROLL_STATUSES)
  status?: 'Draft' | 'Processed' | 'Paid';

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10000000)
  bonus?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10000000)
  overtimePay?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(10000000)
  deductions?: number;

  @ApiProperty({ required: false, enum: PAYMENT_METHODS })
  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  paymentMethod?: string;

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

export class StaffRegisterPatientDto {
  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName: string;

  @ApiProperty()
  @IsString()
  @Matches(/^[0-9+\s\-()]{7,20}$/)
  phone: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiProperty({ required: false, enum: ['Female', 'Male', 'Other'] })
  @IsOptional()
  @IsIn(['Female', 'Male', 'Other'])
  gender?: string;
}

export class StaffUpdatePatientDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9+\s\-()]{7,20}$/)
  phone?: string;
}

export class StaffWalkInDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  patientId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  patientName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9+\s\-()]{7,20}$/)
  patientPhone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  patientEmail?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;

  @ApiProperty({ required: false, enum: ['Cash', 'UPI', 'Card'] })
  @IsOptional()
  @IsIn(['Cash', 'UPI', 'Card'])
  paymentMethod?: 'Cash' | 'UPI' | 'Card';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  txnRef?: string;
}

export class StaffInitiateRefundDto {
  @ApiProperty()
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason: string;
}
