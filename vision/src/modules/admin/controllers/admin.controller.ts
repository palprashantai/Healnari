import {
  Controller,
  Get,
  Put,
  Post,
  Delete,
  Param,
  Body,
  BadRequestException,
  Query,
  ParseUUIDPipe,
  ParseIntPipe,
  Header,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiProperty,
  ApiQuery,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsIn,
  IsArray,
  IsNumber,
  IsEmail,
  IsInt,
  Matches,
  Min,
  Max,
  IsBoolean,
  MinLength,
  MaxLength,
  IsUUID,
  IsObject,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { AdminService } from '@/modules/admin/services/admin.service';
import { AnalyticsService } from '@/modules/admin/services/analytics.service';
import type {
  AdminPermissionsMap,
  AdminRoleKey,
} from '@/modules/admin/admin-rbac';
import { ResponseHelper } from '@/core/helpers/response.helper';
import { SUCCESS_MESSAGES } from '@/core/constants/messages.constant';
import { CurrentUser } from '@/core/decorators/current-user.decorator';
import type { AuthUser } from '@/core/decorators/current-user.decorator';
import { Public } from '@/core/decorators/public.decorator';

export class UpdateVerificationDto {
  @ApiProperty({
    enum: [
      'approved',
      'rejected',
      'under_review',
      'needs_info',
      'suspended',
      'Verified',
      'Rejected',
      'Under Review',
      'Needs Info',
      'Suspended',
    ],
  })
  @IsIn([
    'approved',
    'rejected',
    'under_review',
    'needs_info',
    'suspended',
    'Verified',
    'Rejected',
    'Under Review',
    'Needs Info',
    'Suspended',
  ])
  status: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class UpdateTicketDto {
  @ApiPropertyOptional({
    enum: [
      'Open',
      'Investigating',
      'In Progress',
      'Waiting for User',
      'Escalated',
      'Resolved',
      'Closed',
    ],
  })
  @IsOptional()
  @IsIn([
    'Open',
    'Investigating',
    'In Progress',
    'Waiting for User',
    'Escalated',
    'Resolved',
    'Closed',
  ])
  status?: string;

  @ApiPropertyOptional({ enum: ['Low', 'Medium', 'High', 'Critical'] })
  @IsOptional()
  @IsIn(['Low', 'Medium', 'High', 'Critical'])
  priority?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assignedAdminId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  replyMessage?: string;
}

export class AssignAdminRoleDto {
  @ApiProperty({
    enum: [
      'super_admin',
      'operations_admin',
      'verification_admin',
      'finance_admin',
      'support_admin',
      'content_admin',
      'technical_admin',
      'custom',
    ],
  })
  @IsIn([
    'super_admin',
    'operations_admin',
    'verification_admin',
    'finance_admin',
    'support_admin',
    'content_admin',
    'technical_admin',
    'custom',
  ])
  roleKey: AdminRoleKey;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  roleName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  permissionsMap?: AdminPermissionsMap;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class BreakGlassRequestDto {
  @ApiProperty()
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  justification: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  ticketReference?: string;
}

export class SuspendStaffDto {
  @ApiProperty()
  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}

export class ResolveTicketDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  resolution?: string;
}

export class CmsArticleDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  author: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  category: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  summary?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(50000)
  content?: string;

  @ApiProperty({
    enum: [
      'Draft',
      'In Review',
      'Medical Review',
      'Approved',
      'Scheduled',
      'Published',
      'Archived',
      'Rejected',
    ],
    required: false,
  })
  @IsOptional()
  @IsIn([
    'Draft',
    'In Review',
    'Medical Review',
    'Approved',
    'Scheduled',
    'Published',
    'Archived',
    'Rejected',
  ])
  status?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  slug?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readTime?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  read_time?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  tags?: any;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  seo_title?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  meta_description?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  canonical_url?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() robots?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  primary_keyword?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  search_intent?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  featured_image?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  image_alt?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  medical_reviewer?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  medical_reviewer_credentials?: string;
  @ApiProperty({ required: false }) @IsOptional() references_json?: any;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  topic_cluster?: string;
  @ApiProperty({ required: false }) @IsOptional() related_conditions?: any;
  @ApiProperty({ required: false }) @IsOptional() related_specialties?: any;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  scheduled_at?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  change_note?: string;
}

export class UpdateCmsArticleDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  author?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  summary?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(50000)
  content?: string;

  @ApiProperty({
    enum: [
      'Draft',
      'In Review',
      'Medical Review',
      'Approved',
      'Scheduled',
      'Published',
      'Archived',
      'Rejected',
    ],
    required: false,
  })
  @IsOptional()
  @IsIn([
    'Draft',
    'In Review',
    'Medical Review',
    'Approved',
    'Scheduled',
    'Published',
    'Archived',
    'Rejected',
  ])
  status?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  slug?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readTime?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  read_time?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  tags?: any;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  seo_title?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  meta_description?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  canonical_url?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() robots?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  primary_keyword?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  search_intent?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  featured_image?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  image_alt?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  medical_reviewer?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  medical_reviewer_credentials?: string;
  @ApiProperty({ required: false }) @IsOptional() references_json?: any;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  topic_cluster?: string;
  @ApiProperty({ required: false }) @IsOptional() related_conditions?: any;
  @ApiProperty({ required: false }) @IsOptional() related_specialties?: any;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  scheduled_at?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  change_note?: string;
}

export class UpdateCmsStatusDto {
  @ApiProperty({ enum: ['Draft', 'Published', 'Archived'] })
  @IsIn(['Draft', 'Published', 'Archived'])
  status: string;
}

export class SpecialtyDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  icon?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  seoTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  seoDescription?: string;
}

export class ProcessPayoutDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  referenceId: string;
}

export class UpdateLandingSettingsDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  heroTitle?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  heroSubtitle?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  providerHeroTitle?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  providerHeroSubtitle?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100000)
  pricingAmount?: number;

  @ApiProperty({ required: false, example: 10 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  platformCommissionRate?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  toggles?: any;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  promoText?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  faqs?: any;

  @ApiProperty({ required: false })
  @IsOptional()
  testimonials?: any;

  @ApiProperty({ required: false })
  @IsOptional()
  seoMetadata?: any;

  @ApiProperty({ required: false })
  @IsOptional()
  heroCta?: any;

  @ApiProperty({ required: false })
  @IsOptional()
  announcements?: any;
}

export class MessageTemplateDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  name: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  content: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subject?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  slug?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ enum: ['email', 'whatsapp', 'push'], required: false })
  @IsOptional()
  @IsIn(['email', 'whatsapp', 'push'])
  type?: string;

  @ApiProperty({
    enum: ['General', 'Patient', 'Doctor', 'Staff', 'Admin'],
    required: false,
  })
  @IsOptional()
  @IsIn(['General', 'Patient', 'Doctor', 'Staff', 'Admin'])
  audience?: string;
}

export class PreviewEmailTemplateDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  slug?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  subject?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(15000)
  content?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  preheader?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  audience?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  variables?: Record<string, any>;
}

export class BroadcastDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  subject: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  audience: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  body: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  scheduleAt?: string;

  @ApiProperty({ required: false, type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  channels?: string[];

  @ApiProperty({
    required: false,
    type: [String],
    description:
      'Target these specific profile ids instead of resolving `audience` (e.g. a checkbox selection on Users.jsx/DoctorManager.jsx)',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  userIds?: string[];
}

export class GenerateReportDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  type: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  to?: string;
}

export class NotifyUserDto {
  @ApiProperty()
  @IsUUID()
  userId: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  title: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message: string;

  @ApiPropertyOptional({ enum: ['push', 'email', 'both'] })
  @IsOptional()
  @IsIn(['push', 'email', 'both'])
  channel?: 'push' | 'email' | 'both';
}

export class UpdateUserStatusDto {
  @ApiProperty({ enum: ['Active', 'Suspended'] })
  @IsIn(['Active', 'Suspended'])
  status: string;
}

export class UpdateUserAiPlanDto {
  @ApiProperty({
    enum: [
      'doctor_plan_1',
      'doctor_plan_2',
      'doctor_plan_3',
      'patient_plan_1',
      'patient_plan_2',
      'patient_plan_3',
    ],
  })
  @IsIn([
    'doctor_plan_1',
    'doctor_plan_2',
    'doctor_plan_3',
    'patient_plan_1',
    'patient_plan_2',
    'patient_plan_3',
  ])
  planId: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  resetCredits?: boolean;
}

export class UpdateCommissionDto {
  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  commissionRate: number;
}

export class UpdateGlobalCommissionDto {
  @ApiProperty({ minimum: 0, maximum: 100, example: 10 })
  @IsNumber()
  @Min(0)
  @Max(100)
  commissionRate: number;

  @ApiProperty({
    required: false,
    example: 'Global platform take rate adjustment',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class UpdateLeadStatusDto {
  @ApiProperty({
    enum: ['New', 'Contacted', 'Qualified', 'Follow Up', 'Converted', 'Closed'],
  })
  @IsIn(['New', 'Contacted', 'Qualified', 'Follow Up', 'Converted', 'Closed'])
  status: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  closedReason?: string;
}

export class AdminUpdateLeadDto {
  @ApiProperty({
    required: false,
    enum: ['New', 'Contacted', 'Qualified', 'Follow Up', 'Converted', 'Closed'],
  })
  @IsOptional()
  @IsIn(['New', 'Contacted', 'Qualified', 'Follow Up', 'Converted', 'Closed'])
  status?: string;

  @ApiProperty({ required: false, enum: ['High', 'Normal', 'Low'] })
  @IsOptional()
  @IsIn(['High', 'Normal', 'Low'])
  priority?: 'High' | 'Normal' | 'Low';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  doctorId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  internalNotes?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  followUpAt?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  closedReason?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'preferredDate must be in YYYY-MM-DD format',
  })
  preferredDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  preferredTime?: string;
}

export class AddLeadNoteDto {
  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  note: string;

  @ApiProperty({
    required: false,
    enum: ['note', 'call', 'email', 'follow_up_scheduled'],
  })
  @IsOptional()
  @IsIn(['note', 'call', 'email', 'follow_up_scheduled'])
  activityType?: 'note' | 'call' | 'email' | 'follow_up_scheduled';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  followUpAt?: string;
}

export class CreateAdminLeadDto {
  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email?: string;

  @ApiProperty()
  @Matches(/^[0-9+\s\-()]{7,20}$/, {
    message: 'mobile must be a valid contact number',
  })
  mobile: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsInt()
  @Min(12)
  @Max(100)
  age?: number;

  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  concern: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  specialtyRecommendation?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  doctorId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'preferredDate must be in YYYY-MM-DD format',
  })
  preferredDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  preferredTime?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  source?: string;

  @ApiProperty({ required: false, enum: ['High', 'Normal', 'Low'] })
  @IsOptional()
  @IsIn(['High', 'Normal', 'Low'])
  priority?: 'High' | 'Normal' | 'Low';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  country?: string;
}

export class AdminConvertLeadDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsUUID()
  doctorId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'scheduledDate must be in YYYY-MM-DD format',
  })
  scheduledDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  scheduledTime?: string;
}

export class UpdateSubscriberStatusDto {
  @ApiProperty({ enum: ['Subscribed', 'Unsubscribed'] })
  @IsIn(['Subscribed', 'Unsubscribed'])
  status: 'Subscribed' | 'Unsubscribed';
}

export class AdminUpdateAppointmentStatusDto {
  @ApiProperty({
    enum: [
      'Requested',
      'Approved',
      'Upcoming',
      'Waiting',
      'In Progress',
      'Done',
      'Cancelled',
      'No Show',
    ],
  })
  @IsIn([
    'Requested',
    'Approved',
    'Upcoming',
    'Waiting',
    'In Progress',
    'Done',
    'Cancelled',
    'No Show',
  ])
  status: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class TestEmailDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  recipient?: string;
}

@ApiTags('Admin')
@Controller('api/admin')
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly analyticsService: AnalyticsService,
  ) {}

  // ─── Admin RBAC & Roles ───────────────────────────────────────────
  @Get('me/access')
  @ApiOperation({
    summary: 'Current admin role and effective module permissions',
  })
  async getMyAccess(@CurrentUser() user: AuthUser) {
    const data = await this.adminService.getMyAdminAccess(user);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('admins')
  @ApiOperation({ summary: 'List platform administrators & RBAC assignments' })
  async listAdmins(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'admin_roles', 'view');
    const data = await this.adminService.listAdminUsers();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('admins/:id/role')
  @ApiOperation({ summary: 'Assign sub-admin role or module permissions' })
  async assignAdminRole(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: AssignAdminRoleDto,
  ) {
    const data = await this.adminService.assignAdminRole(user, id, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  // ─── Dashboard ────────────────────────────────────────────────────
  @Get('dashboard')
  @ApiOperation({ summary: 'Platform stats (KPI cards)' })
  @ApiQuery({
    name: 'reportingCurrency',
    required: false,
    enum: ['USD', 'INR'],
  })
  @ApiQuery({ name: 'range', required: false })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  async getStats(
    @CurrentUser() user: AuthUser,
    @Query('reportingCurrency') reportingCurrency?: string,
    @Query('range') range?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'dashboard', 'view');
    const data = await this.adminService.getDashboardStats(
      reportingCurrency || 'INR',
      range,
      from,
      to,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('system-health')
  @ApiOperation({ summary: 'System health status' })
  async getSystemHealth(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'audit_logs', 'view');
    const data = await this.adminService.getSystemHealth();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // ─── Compliance & Audit ──────────────────────────────────────────
  @Get('audit-logs')
  @ApiOperation({ summary: 'PHI access audit logs' })
  async getAuditLogs(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'audit_logs', 'view');
    const data = await this.adminService.getPhiAuditLogs();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // ─── Users ────────────────────────────────────────────────────────
  @Get('users')
  @ApiOperation({ summary: 'All platform users (patients), paginated' })
  @ApiQuery({ name: 'role', required: false })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'search', required: false })
  async getUsers(
    @CurrentUser() user: AuthUser,
    @Query('role') role?: string,
    @Query('page') pageRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('search') search?: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'patients', 'view');
    const page = Math.max(1, parseInt(pageRaw ?? '1', 10) || 1);
    const limit = Math.min(
      200,
      Math.max(1, parseInt(limitRaw ?? '50', 10) || 50),
    );
    const { users, total } = await this.adminService.getAllUsers(
      role,
      page,
      limit,
      search,
    );
    return ResponseHelper.paginated(
      users,
      total,
      page,
      limit,
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Get('users/:id')
  @ApiOperation({ summary: 'Single user detail' })
  async getUserById(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'patients', 'view');
    const data = await this.adminService.getUserById(id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('users/:id/break-glass')
  @ApiOperation({
    summary:
      'Justified, audited break-glass request to inspect limited clinical summary metadata',
  })
  async requestPatientBreakGlass(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: BreakGlassRequestDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'patients', 'manage');
    const data = await this.adminService.requestPatientBreakGlassAccess(
      user,
      id,
      body.justification,
      body.ticketReference,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('users/:id/status')
  @ApiOperation({ summary: 'Suspend or activate a user' })
  async updateUserStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateUserStatusDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'patients', 'manage');
    const data = await this.adminService.updateUserStatus(
      id,
      body.status,
      user,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Put('users/:id/ai-plan')
  @ApiOperation({ summary: 'Admin override or assign AI subscription plan' })
  async updateUserAiPlan(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateUserAiPlanDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'patients', 'manage');
    const data = await this.adminService.updateUserAiPlan(
      user,
      id,
      body.planId,
      body.resetCredits,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Get('appointments')
  @ApiOperation({ summary: 'Platform-wide appointments monitor' })
  async getPlatformAppointments(
    @CurrentUser() user: AuthUser,
    @Query('range') range?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('status') status?: string,
    @Query('paymentStatus') paymentStatus?: string,
    @Query('doctorId') doctorId?: string,
    @Query('patientId') patientId?: string,
    @Query('specialty') specialty?: string,
    @Query('type') type?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'appointments',
      'view',
    );
    const data = await this.adminService.getPlatformAppointments({
      range,
      from,
      to,
      status,
      paymentStatus,
      doctorId,
      patientId,
      specialty,
      type,
      search,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
    });
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('appointments/:id/status')
  @ApiOperation({
    summary: 'Admin override of appointment status with full audit logging',
  })
  async updateAppointmentStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: AdminUpdateAppointmentStatusDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'appointments',
      'manage',
    );
    const data = await this.adminService.updateAppointmentStatus(
      user,
      id,
      body.status,
      body.reason,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  // ─── Doctors / Clinics ────────────────────────────────────────────
  @Get('clinics')
  @ApiOperation({ summary: 'All registered doctors / clinics' })
  async getClinics(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'doctors', 'view');
    const data = await this.adminService.getDoctorsAndClinics();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('clinics/:id')
  @ApiOperation({ summary: 'Single doctor/clinic detail with appointments' })
  async getDoctorDetail(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'doctors', 'view');
    const data = await this.adminService.getDoctorDetail(id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('clinics/:id/ledger')
  @ApiOperation({ summary: 'Single doctor/clinic complete payment ledger' })
  async getDoctorLedger(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'finance', 'view');
    const data = await this.adminService.getDoctorLedger(id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('clinics/:id/payouts')
  @ApiOperation({ summary: 'Single doctor/clinic complete payout history' })
  async getDoctorPayouts(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'finance', 'view');
    const data = await this.adminService.getDoctorPayouts(id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // ─── Global Platform Commission (Single Source of Truth) ─────────
  @Get('commission')
  @ApiOperation({
    summary: 'Get current global platform commission and audit history',
  })
  async getGlobalCommission(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'finance', 'view');
    const data = await this.adminService.getGlobalCommission();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('commission')
  @ApiOperation({
    summary: 'Update global platform commission rate (auditable)',
  })
  async updateGlobalCommission(
    @CurrentUser() user: AuthUser,
    @Body() body: UpdateGlobalCommissionDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'finance', 'manage');
    const data = await this.adminService.updateGlobalCommission(
      user,
      body.commissionRate,
      body.reason,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Put('clinics/:id/commission')
  @ApiOperation({ summary: 'Update doctor commission rate (auditable)' })
  async updateCommission(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateCommissionDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'finance', 'manage');
    const data = await this.adminService.updateDoctorCommission(
      user,
      id,
      body.commissionRate,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Get('clinics/:id/commission/history')
  @ApiOperation({ summary: 'Get doctor commission change history' })
  async getCommissionHistory(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'finance', 'view');
    const data = await this.adminService.getDoctorCommissionHistory(id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // ─── Verifications ────────────────────────────────────────────────
  @Get('verifications')
  @ApiOperation({ summary: 'Doctor KYC verification queue' })
  async getPendingVerifications(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'verification',
      'view',
    );
    const data = await this.adminService.getPendingVerifications(status);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('verifications/:id/history')
  @ApiOperation({ summary: 'Doctor KYC verification review history' })
  async getVerificationHistory(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'verification',
      'view',
    );
    const data = await this.adminService.getDoctorVerificationHistory(id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('verifications/:id')
  @ApiOperation({
    summary:
      'Update doctor verification stage (Under Review, Needs Info, Verified, Rejected, Suspended)',
  })
  async updateVerification(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateVerificationDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'verification',
      'approve',
    );
    const data = await this.adminService.updateDoctorVerification(
      user,
      id,
      body.status,
      body.reason,
    );
    const msg =
      body.status === 'approved' || body.status === 'Verified'
        ? SUCCESS_MESSAGES.VERIFICATION_APPROVED
        : SUCCESS_MESSAGES.VERIFICATION_REJECTED;
    return ResponseHelper.success(data, msg);
  }

  // ─── Tickets & Disputes ───────────────────────────────────────────
  @Get('tickets')
  @ApiOperation({ summary: 'Support tickets & disputes' })
  async getTickets(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('category') category?: string,
    @Query('assignedAdminId') assignedAdminId?: string,
    @Query('search') search?: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'support', 'view');
    const data = await this.adminService.getSupportTickets({
      status,
      priority,
      category,
      assignedAdminId,
      search,
    });
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('tickets/:id')
  @ApiOperation({
    summary: 'Update ticket workflow, notes, assignment, or send user reply',
  })
  async updateTicket(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseIntPipe()) id: number,
    @Body() body: UpdateTicketDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'support', 'manage');
    const data = await this.adminService.updateSupportTicket(user, id, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Put('tickets/:id/resolve')
  @ApiOperation({ summary: 'Resolve a support ticket' })
  async resolveTicket(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseIntPipe()) id: number,
  ) {
    await this.adminService.requireAdminPermission(user, 'support', 'manage');
    const data = await this.adminService.resolveTicket(user, id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.TICKET_RESOLVED);
  }

  // ─── Doctor-Owned Staff Oversight ─────────────────────────────────
  @Get('staff-oversight')
  @ApiOperation({
    summary:
      'Read-only oversight of clinic staff memberships and RBAC security events',
  })
  async getStaffOversight(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('doctorId') doctorId?: string,
    @Query('search') search?: string,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'staff_oversight',
      'view',
    );
    const data = await this.adminService.getStaffOversight({
      status,
      doctorId,
      search,
    });
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('staff-oversight/:id/suspend')
  @ApiOperation({
    summary: 'Emergency security suspension of a compromised staff account',
  })
  async suspendCompromisedStaff(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SuspendStaffDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'staff_oversight',
      'manage',
    );
    const data = await this.adminService.suspendCompromisedStaff(
      user,
      id,
      body.reason,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  // ─── Refunds ──────────────────────────────────────────────────────
  @Get('refunds')
  @ApiOperation({ summary: 'All refund requests' })
  async getRefunds(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'finance', 'view');
    const data = await this.adminService.getRefundRequests();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('refunds/:id/process')
  @ApiOperation({ summary: 'Process a refund' })
  async processRefund(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseIntPipe()) id: number,
  ) {
    await this.adminService.requireAdminPermission(user, 'finance', 'approve');
    const data = await this.adminService.processRefund(user, id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.REFUND_INITIATED);
  }

  // ─── Revenue ──────────────────────────────────────────────────────
  @Get('revenue')
  @ApiOperation({ summary: 'Platform revenue insights and payout requests' })
  @ApiQuery({
    name: 'reportingCurrency',
    required: false,
    enum: ['USD', 'INR'],
  })
  async getRevenue(
    @CurrentUser() user: AuthUser,
    @Query('reportingCurrency') reportingCurrency?: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'finance', 'view');
    const data = await this.adminService.getRevenueData(
      reportingCurrency || 'INR',
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('revenue/payouts')
  @ApiOperation({ summary: 'Doctor payout requests' })
  async getPayouts(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'finance', 'view');
    const data = await this.adminService.getPayoutRequests();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('revenue/payouts/reconciliation')
  @ApiOperation({
    summary: 'Fintech-grade payout settlement reconciliation report',
  })
  async getPayoutReconciliation(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'finance', 'view');
    const data = await this.adminService.reconcileDoctorPayouts();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('revenue/payouts/:id/process')
  @ApiOperation({ summary: 'Mark a payout as processed' })
  async processPayout(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: ProcessPayoutDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'finance', 'approve');
    const data = await this.adminService.processPayout(
      user,
      id,
      body.referenceId,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  // ─── Reports ──────────────────────────────────────────────────────
  @Get('reports')
  @ApiOperation({ summary: 'Platform analytics & generated reports history' })
  async getReports(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'reports', 'view');
    const data = await this.adminService.getPlatformReports();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('reports/generate')
  @ApiOperation({ summary: 'Generate a real CSV/data financial or ops report' })
  async generateReport(
    @CurrentUser() user: AuthUser,
    @Body() body: GenerateReportDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'reports', 'export');
    const data = await this.adminService.generateReport(
      body.name,
      body.type,
      user,
      body.from,
      body.to,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // ─── CMS Articles ─────────────────────────────────────────────────
  @Get('cms')
  @ApiOperation({ summary: 'All CMS articles / content' })
  async getCmsContent(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'cms', 'view');
    const data = await this.adminService.getCmsArticles();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('cms')
  @ApiOperation({ summary: 'Create a CMS article' })
  async createCmsArticle(
    @CurrentUser() user: AuthUser,
    @Body() body: CmsArticleDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'cms', 'manage');
    const data = await this.adminService.createCmsArticle(body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Put('cms/:id/status')
  @ApiOperation({ summary: 'Toggle CMS article status (publish/unpublish)' })
  async toggleCmsStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateCmsStatusDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'cms', 'manage');
    const data = await this.adminService.updateCmsArticleStatus(
      id,
      body.status,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Put('cms/:id')
  @ApiOperation({ summary: 'Update a CMS article' })
  async updateCmsArticle(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateCmsArticleDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'cms', 'manage');
    const data = await this.adminService.updateCmsArticle(id, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Delete('cms/:id')
  @ApiOperation({ summary: 'Delete a CMS article' })
  async deleteCmsArticle(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'cms', 'manage');
    await this.adminService.deleteCmsArticle(id);
    return ResponseHelper.success(null, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  // ─── Platform Policies & Landing Settings ─────────────────────────
  @Get('settings/policies')
  @ApiOperation({ summary: 'Get centralized non-secret platform policies' })
  async getPlatformPolicies(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'settings', 'view');
    const data = await this.adminService.getPlatformPolicies();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('settings/policies')
  @ApiOperation({ summary: 'Update non-secret platform policies (audited)' })
  async updatePlatformPolicies(
    @CurrentUser() user: AuthUser,
    @Body() body: Record<string, any>,
  ) {
    await this.adminService.requireAdminPermission(user, 'settings', 'manage');
    const data = await this.adminService.updatePlatformPolicies(user, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Get('landing-settings')
  @ApiOperation({ summary: 'Get landing page settings' })
  async getLandingSettings(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'cms', 'view');
    const data = await this.adminService.getLandingSettings();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('landing-settings')
  @ApiOperation({ summary: 'Update landing page settings' })
  async updateLandingSettings(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateLandingSettingsDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'cms', 'manage');
    const data = await this.adminService.updateLandingSettings(dto, user);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Public()
  @Get('public/landing-settings')
  @ApiOperation({ summary: 'Get landing page settings (Public)' })
  async getPublicLandingSettings() {
    return this.adminService.getLandingSettings();
  }

  @Public()
  @Get('public/cms')
  @ApiOperation({ summary: 'Published CMS articles for public website' })
  async getPublicCmsArticles() {
    const data = await this.adminService.getPublicCmsArticles();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Public()
  @Get('public/cms/:slugOrId')
  @ApiOperation({ summary: 'Single published CMS article by slug or ID' })
  async getPublicCmsArticleBySlugOrId(@Param('slugOrId') slugOrId: string) {
    const data =
      await this.adminService.getPublicCmsArticleBySlugOrId(slugOrId);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Public()
  @Get('public/sitemap.xml')
  @Header('Content-Type', 'application/xml')
  @ApiOperation({ summary: 'Generate XML Sitemap' })
  async getSitemap() {
    return this.adminService.generateSitemapXml();
  }

  // ─── Message Templates ────────────────────────────────────────────
  @Get('communications/templates')
  @ApiOperation({ summary: 'All message templates' })
  async getTemplates(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'view',
    );
    const data = await this.adminService.getMessageTemplates();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('communications/templates/preview')
  @ApiOperation({
    summary:
      'Render any email template with sample variables into HealNari HTML and plain-text preview without sending',
  })
  async previewTemplate(
    @CurrentUser() user: AuthUser,
    @Body() body: PreviewEmailTemplateDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'view',
    );
    const data = this.adminService.previewEmailTemplate(body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('communications/email-logs')
  @ApiOperation({
    summary: 'Recent email dispatch & retry audit logs (masked)',
  })
  async getEmailLogs(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('limit') limit?: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'audit_logs', 'view');
    const data = await this.adminService.getEmailLogs(
      status,
      limit ? Number(limit) : 50,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('communications/templates')
  @ApiOperation({ summary: 'Create a message template' })
  async createTemplate(
    @CurrentUser() user: AuthUser,
    @Body() body: MessageTemplateDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'manage',
    );
    const data = await this.adminService.createMessageTemplate(body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Put('communications/templates/:id')
  @ApiOperation({ summary: 'Update a message template' })
  async updateTemplate(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: MessageTemplateDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'manage',
    );
    const data = await this.adminService.updateMessageTemplate(id, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Delete('communications/templates/:id')
  @ApiOperation({ summary: 'Delete a message template' })
  async deleteTemplate(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'manage',
    );
    await this.adminService.deleteMessageTemplate(id);
    return ResponseHelper.success(null, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  // ─── Public Doctors Listing ──────────────────────────────────────────
  @Public()
  @Get('public/doctors')
  @ApiOperation({ summary: 'Get verified doctors for landing page (Public)' })
  async getPublicDoctors() {
    const data = await this.adminService.getPublicDoctors();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // ─── Specialties Management ─────────────────────────────────────────
  @Public()
  @Get('public/specialties')
  @ApiOperation({ summary: 'Get all specialties (Public)' })
  async getPublicSpecialties() {
    const data = await this.adminService.getSpecialties();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('specialties')
  @ApiOperation({ summary: 'Get all specialties' })
  async getSpecialties(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'cms', 'view');
    const data = await this.adminService.getSpecialties();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('specialties')
  @ApiOperation({ summary: 'Create a specialty' })
  async createSpecialty(
    @CurrentUser() user: AuthUser,
    @Body() body: SpecialtyDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'cms', 'manage');
    const data = await this.adminService.createSpecialty(body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Put('specialties/:id')
  @ApiOperation({ summary: 'Update a specialty' })
  async updateSpecialty(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SpecialtyDto,
  ) {
    await this.adminService.requireAdminPermission(user, 'cms', 'manage');
    const data = await this.adminService.updateSpecialty(id, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Delete('specialties/:id')
  @ApiOperation({ summary: 'Delete a specialty' })
  async deleteSpecialty(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'cms', 'manage');
    await this.adminService.deleteSpecialty(id);
    return ResponseHelper.success(null, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  // ─── Broadcasts ───────────────────────────────────────────────────
  @Get('communications/broadcasts')
  @ApiOperation({ summary: 'Broadcast history' })
  async getBroadcasts(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'view',
    );
    const data = await this.adminService.getBroadcastHistory();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('communications/broadcasts')
  @ApiOperation({ summary: 'Send a broadcast message' })
  async sendBroadcast(
    @CurrentUser() user: AuthUser,
    @Body() body: BroadcastDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'manage',
    );
    const data = await this.adminService.sendBroadcast(user, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Post('notify')
  @ApiOperation({
    summary:
      'Send a single real push notification to one user (e.g. from a Doctor/Patient detail page)',
  })
  async notifyUser(@CurrentUser() user: AuthUser, @Body() body: NotifyUserDto) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'manage',
    );
    const data = await this.adminService.notifyUser(
      body.userId,
      body.title,
      body.message,
      body.channel,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  // ─── Public Leads (newsletter, consultation CRM & provider funnel) ──
  @Get('leads/overview')
  @ApiOperation({ summary: 'Lead management KPI summary and funnel metrics' })
  async getLeadsOverview(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'view',
    );
    const data = await this.adminService.getLeadsOverview();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('leads/newsletter')
  @ApiOperation({ summary: 'All newsletter and content lead subscribers' })
  async getNewsletterSubscribers(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'view',
    );
    const data = await this.adminService.getNewsletterSubscribers();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('leads/newsletter/:id/status')
  @ApiOperation({ summary: 'Update subscriber opt-in status' })
  async updateSubscriberStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateSubscriberStatusDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'manage',
    );
    const data = await this.adminService.updateSubscriberStatus(
      user,
      id,
      body.status,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Get('leads/consultation-requests')
  @ApiOperation({
    summary:
      'All consultation requests from the public funnel and manual intake with CRM filters',
  })
  async getConsultationRequests(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: string,
    @Query('source') source?: string,
    @Query('priority') priority?: string,
    @Query('search') search?: string,
    @Query('overdueOnly') overdueOnly?: string,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'view',
    );
    const data = await this.adminService.getConsultationRequests({
      status,
      source,
      priority,
      search,
      overdueOnly: overdueOnly === 'true',
    });
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('leads/consultation-requests')
  @ApiOperation({
    summary:
      'Log a manual inbound consultation lead (phone / WhatsApp / walk-in)',
  })
  async createManualConsultationLead(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateAdminLeadDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'create',
    );
    const data = await this.adminService.createManualConsultationLead(
      user,
      body,
    );
    return ResponseHelper.success(data, 'Consultation lead logged cleanly.');
  }

  @Get('leads/consultation-requests/:id/activities')
  @ApiOperation({ summary: 'Activity timeline for a consultation request' })
  async getConsultationRequestActivities(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'view',
    );
    const data = await this.adminService.getLeadActivities(id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('leads/consultation-requests/:id/status')
  @ApiOperation({
    summary: 'Update a consultation request status as the care team follows up',
  })
  async updateConsultationRequestStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateLeadStatusDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'manage',
    );
    const data = await this.adminService.updateConsultationRequestStatus(
      id,
      body.status,
      user,
      body.note,
      body.closedReason,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Put('leads/consultation-requests/:id')
  @ApiOperation({
    summary:
      'Update lead CRM fields (status, priority, assigned doctor, notes, follow-up)',
  })
  async updateConsultationRequestCrm(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: AdminUpdateLeadDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'manage',
    );
    const data = await this.adminService.updateConsultationRequestCrm(
      user,
      id,
      body,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Post('leads/consultation-requests/:id/notes')
  @ApiOperation({ summary: 'Log a follow-up note, call, or email on a lead' })
  async addConsultationRequestNote(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: AddLeadNoteDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'manage',
    );
    const data = await this.adminService.addLeadNote(user, id, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Post('leads/consultation-requests/:id/convert')
  @ApiOperation({
    summary:
      'Convert a qualified lead into a patient portal account and approved consultation',
  })
  async convertConsultationRequestByAdmin(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body?: AdminConvertLeadDto,
  ) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'manage',
    );
    const data = await this.adminService.convertConsultationRequestByAdmin(
      user,
      id,
      body,
    );
    return ResponseHelper.success(
      data,
      'Lead converted to patient consultation.',
    );
  }

  @Get('leads/provider-applications')
  @ApiOperation({
    summary: 'Specialist supply leads submitted on the provider landing page',
  })
  async getLeadProviderApplications(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(
      user,
      'notifications',
      'view',
    );
    const data = await this.adminService.getLeadProviderApplications();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // ─── Analytics ────────────────────────────────────────────────────
  @Get('analytics/overview')
  @ApiOperation({
    summary: 'Platform KPI overview, growth trajectory, and health metrics',
  })
  @ApiQuery({ name: 'range', required: false })
  @ApiQuery({ name: 'reportingCurrency', required: false })
  async getAnalyticsOverview(
    @CurrentUser() user: AuthUser,
    @Query('range') range?: string,
    @Query('reportingCurrency') reportingCurrency?: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'analytics', 'view');
    const data = await this.analyticsService.getAdminOverview(
      range,
      reportingCurrency,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('analytics/revenue')
  @ApiOperation({
    summary: 'Authoritative revenue analytics with multi-currency segregation',
  })
  @ApiQuery({ name: 'range', required: false })
  @ApiQuery({ name: 'reportingCurrency', required: false })
  async getAnalyticsRevenue(
    @CurrentUser() user: AuthUser,
    @Query('range') range?: string,
    @Query('reportingCurrency') reportingCurrency?: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'analytics', 'view');
    const data = await this.analyticsService.getAdminRevenue(
      range,
      reportingCurrency,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('analytics/funnel')
  @ApiOperation({
    summary: 'Authentic 10-stage healthcare marketplace growth funnel',
  })
  @ApiQuery({ name: 'range', required: false })
  async getAnalyticsFunnel(
    @CurrentUser() user: AuthUser,
    @Query('range') range?: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'analytics', 'view');
    const data = await this.analyticsService.getMarketplaceFunnel(range);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('analytics/reconciliation')
  @ApiOperation({
    summary: 'Financial invariant and reconciliation audit report',
  })
  @ApiQuery({ name: 'reportingCurrency', required: false })
  async getRevenueReconciliationReport(
    @CurrentUser() user: AuthUser,
    @Query('reportingCurrency') reportingCurrency?: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'finance', 'view');
    const data =
      await this.analyticsService.getRevenueReconciliation(reportingCurrency);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('analytics/scorecard')
  @ApiOperation({
    summary: 'Executive Product Health Scorecard and Marketplace Diagnosis',
  })
  @ApiQuery({ name: 'reportingCurrency', required: false })
  async getProductHealthScorecard(
    @CurrentUser() user: AuthUser,
    @Query('reportingCurrency') reportingCurrency?: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'analytics', 'view');
    const data =
      await this.analyticsService.getProductHealthScorecard(reportingCurrency);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('analytics')
  @ApiOperation({
    summary: 'Analytics aggregates for charts (with authentic data and funnel)',
  })
  @ApiQuery({ name: 'range', required: false })
  @ApiQuery({ name: 'reportingCurrency', required: false })
  async getAnalytics(
    @CurrentUser() user: AuthUser,
    @Query('range') range?: string,
    @Query('reportingCurrency') reportingCurrency?: string,
  ) {
    await this.adminService.requireAdminPermission(user, 'analytics', 'view');
    const [baseData, funnelData, revData] = await Promise.all([
      this.adminService.getAnalytics(),
      this.analyticsService.getMarketplaceFunnel(range),
      this.analyticsService.getAdminRevenue(range, reportingCurrency),
    ]);
    const merged = {
      ...baseData,
      marketplaceFunnel: funnelData,
      specialtyRevenue:
        revData.specialtyRevenue.length > 0
          ? revData.specialtyRevenue
          : baseData.specialtyRevenue,
      revenueByCurrency:
        revData.currencyBreakdown.length > 0
          ? revData.currencyBreakdown.map((c) => ({
              currency: c.currency,
              name:
                c.currency === 'USD'
                  ? 'US Dollar'
                  : c.currency === 'INR'
                    ? 'Indian Rupee'
                    : c.currency,
              symbol:
                c.currency === 'USD'
                  ? '$'
                  : c.currency === 'INR'
                    ? '₹'
                    : c.currency,
              flag:
                c.currency === 'USD'
                  ? '🇺🇸'
                  : c.currency === 'INR'
                    ? '🇮🇳'
                    : '🌍',
              amount: c.grossAmount,
              count: c.count,
            }))
          : baseData.revenueByCurrency,
    };
    return ResponseHelper.success(merged, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('email/test')
  @ApiOperation({
    summary: 'Send test email and verify delivery provider diagnostics',
  })
  async testEmail(@CurrentUser() user: AuthUser, @Body() body?: TestEmailDto) {
    await this.adminService.requireAdminPermission(user, 'settings', 'edit');
    const targetEmail = body?.recipient || user.email;
    if (!targetEmail) {
      throw new BadRequestException('Recipient email is required');
    }
    const result = await this.adminService.testEmail(targetEmail);
    return ResponseHelper.success(result, 'Email delivery test executed');
  }

  @Get('email/verify')
  @ApiOperation({
    summary:
      'Verify SMTP connection, TLS handshake, and authentication without sending email',
  })
  async verifySmtp(@CurrentUser() user: AuthUser) {
    await this.adminService.requireAdminPermission(user, 'audit_logs', 'view');
    const result = await this.adminService.verifySmtp();
    return ResponseHelper.success(result, 'SMTP health check executed');
  }
}
