import {
  Controller,
  Get,
  Put,
  Post,
  Delete,
  Param,
  Body,
  ForbiddenException,
  BadRequestException,
  Query,
  ParseUUIDPipe,
  ParseIntPipe,
  Header,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiProperty,
  ApiParam,
  ApiQuery,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsIn,
  IsArray,
  IsNumber,
  Min,
  Max,
  IsBoolean,
  MinLength,
  MaxLength,
  IsUUID,
} from 'class-validator';
import { AdminService } from '@/modules/admin/services/admin.service';
import { AnalyticsService } from '@/modules/admin/services/analytics.service';
import { ResponseHelper } from '@/core/helpers/response.helper';
import { SUCCESS_MESSAGES } from '@/core/constants/messages.constant';
import { ERROR_MESSAGES } from '@/core/constants/errors.constant';
import { CurrentUser } from '@/core/decorators/current-user.decorator';
import type { AuthUser } from '@/core/decorators/current-user.decorator';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import { Public } from '@/core/decorators/public.decorator';

export class UpdateVerificationDto {
  @ApiProperty({ enum: ['approved', 'rejected'] })
  @IsIn(['approved', 'rejected'])
  status: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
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
  @ApiProperty({ enum: ['New', 'Contacted', 'Converted', 'Closed'] })
  @IsIn(['New', 'Contacted', 'Converted', 'Closed'])
  status: string;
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

@ApiTags('Admin')
@Controller('api/admin')
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly analyticsService: AnalyticsService,
  ) {}

  private checkAdmin(user: AuthUser) {
    if (user.profile.role !== ProfileRole.ADMIN)
      throw new ForbiddenException(ERROR_MESSAGES.FORBIDDEN);
  }

  // ─── Dashboard ────────────────────────────────────────────────────
  @Get('dashboard')
  @ApiOperation({ summary: 'Platform stats (KPI cards)' })
  @ApiQuery({
    name: 'reportingCurrency',
    required: false,
    enum: ['USD', 'INR'],
  })
  async getStats(
    @CurrentUser() user: AuthUser,
    @Query('reportingCurrency') reportingCurrency?: string,
  ) {
    this.checkAdmin(user);
    const data = await this.adminService.getDashboardStats(
      reportingCurrency || 'INR',
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('system-health')
  @ApiOperation({ summary: 'System health status' })
  async getSystemHealth(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
    const data = await this.adminService.getSystemHealth();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // ─── Compliance & Audit ──────────────────────────────────────────
  @Get('audit-logs')
  @ApiOperation({ summary: 'PHI access audit logs' })
  async getAuditLogs(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
    const data = await this.adminService.getUserById(id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('users/:id/status')
  @ApiOperation({ summary: 'Suspend or activate a user' })
  async updateUserStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateUserStatusDto,
  ) {
    this.checkAdmin(user);
    const data = await this.adminService.updateUserStatus(id, body.status);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Put('users/:id/ai-plan')
  @ApiOperation({ summary: 'Admin override or assign AI subscription plan' })
  async updateUserAiPlan(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateUserAiPlanDto,
  ) {
    this.checkAdmin(user);
    const data = await this.adminService.updateUserAiPlan(
      user,
      id,
      body.planId,
      body.resetCredits,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
    const data = await this.adminService.getDoctorsAndClinics();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('clinics/:id')
  @ApiOperation({ summary: 'Single doctor/clinic detail with appointments' })
  async getDoctorDetail(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.checkAdmin(user);
    const data = await this.adminService.getDoctorDetail(id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('clinics/:id/ledger')
  @ApiOperation({ summary: 'Single doctor/clinic complete payment ledger' })
  async getDoctorLedger(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.checkAdmin(user);
    const data = await this.adminService.getDoctorLedger(id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('clinics/:id/payouts')
  @ApiOperation({ summary: 'Single doctor/clinic complete payout history' })
  async getDoctorPayouts(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.checkAdmin(user);
    const data = await this.adminService.getDoctorPayouts(id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // ─── Global Platform Commission (Single Source of Truth) ─────────
  @Get('commission')
  @ApiOperation({
    summary: 'Get current global platform commission and audit history',
  })
  async getGlobalCommission(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
    const data = await this.adminService.getDoctorCommissionHistory(id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // ─── Verifications ────────────────────────────────────────────────
  @Get('verifications')
  @ApiOperation({ summary: 'Pending doctor KYC verifications' })
  async getPendingVerifications(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
    const data = await this.adminService.getPendingVerifications();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('verifications/:id')
  @ApiOperation({ summary: 'Approve or reject a doctor verification' })
  async updateVerification(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateVerificationDto,
  ) {
    this.checkAdmin(user);
    const data = await this.adminService.updateDoctorVerification(
      user,
      id,
      body.status,
    );
    const msg =
      body.status === 'approved'
        ? SUCCESS_MESSAGES.VERIFICATION_APPROVED
        : SUCCESS_MESSAGES.VERIFICATION_REJECTED;
    return ResponseHelper.success(data, msg);
  }

  // ─── Tickets ──────────────────────────────────────────────────────
  @Get('tickets')
  @ApiOperation({ summary: 'All support tickets' })
  async getTickets(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
    const data = await this.adminService.getSupportTickets();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('tickets/:id/resolve')
  @ApiOperation({ summary: 'Resolve a support ticket' })
  async resolveTicket(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseIntPipe()) id: number,
  ) {
    this.checkAdmin(user);
    const data = await this.adminService.resolveTicket(user, id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.TICKET_RESOLVED);
  }

  // ─── Refunds ──────────────────────────────────────────────────────
  @Get('refunds')
  @ApiOperation({ summary: 'All refund requests' })
  async getRefunds(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
    const data = await this.adminService.getRefundRequests();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('refunds/:id/process')
  @ApiOperation({ summary: 'Process a refund' })
  async processRefund(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseIntPipe()) id: number,
  ) {
    this.checkAdmin(user);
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
    this.checkAdmin(user);
    const data = await this.adminService.getRevenueData(
      reportingCurrency || 'INR',
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('revenue/payouts')
  @ApiOperation({ summary: 'Doctor payout requests' })
  async getPayouts(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
    const data = await this.adminService.getPayoutRequests();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('revenue/payouts/reconciliation')
  @ApiOperation({
    summary: 'Fintech-grade payout settlement reconciliation report',
  })
  async getPayoutReconciliation(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
    const data = await this.adminService.getPlatformReports();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('reports/generate')
  @ApiOperation({ summary: 'Generate a new report' })
  async generateReport(
    @CurrentUser() user: AuthUser,
    @Body() body: GenerateReportDto,
  ) {
    this.checkAdmin(user);
    const data = await this.adminService.generateReport(body.name, body.type);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // ─── CMS Articles ─────────────────────────────────────────────────
  @Get('cms')
  @ApiOperation({ summary: 'All CMS articles / content' })
  async getCmsContent(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
    const data = await this.adminService.getCmsArticles();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('cms')
  @ApiOperation({ summary: 'Create a CMS article' })
  async createCmsArticle(
    @CurrentUser() user: AuthUser,
    @Body() body: CmsArticleDto,
  ) {
    this.checkAdmin(user);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
    const data = await this.adminService.updateCmsArticle(id, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Delete('cms/:id')
  @ApiOperation({ summary: 'Delete a CMS article' })
  async deleteCmsArticle(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.checkAdmin(user);
    await this.adminService.deleteCmsArticle(id);
    return ResponseHelper.success(null, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  // ─── Landing Settings ─────────────────────────────────────────────
  @Get('landing-settings')
  @ApiOperation({ summary: 'Get landing page settings' })
  async getLandingSettings(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
    const data = await this.adminService.getLandingSettings();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('landing-settings')
  @ApiOperation({ summary: 'Update landing page settings' })
  async updateLandingSettings(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateLandingSettingsDto,
  ) {
    this.checkAdmin(user);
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
    this.checkAdmin(user);
    const data = await this.adminService.getMessageTemplates();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('communications/templates/preview')
  @ApiOperation({
    summary:
      'Render any email template with sample variables into HealNari HTML and plain-text preview without sending',
  })
  previewTemplate(
    @CurrentUser() user: AuthUser,
    @Body() body: PreviewEmailTemplateDto,
  ) {
    this.checkAdmin(user);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
    const data = await this.adminService.updateMessageTemplate(id, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Delete('communications/templates/:id')
  @ApiOperation({ summary: 'Delete a message template' })
  async deleteTemplate(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.checkAdmin(user);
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
    this.checkAdmin(user);
    const data = await this.adminService.getSpecialties();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('specialties')
  @ApiOperation({ summary: 'Create a specialty' })
  async createSpecialty(
    @CurrentUser() user: AuthUser,
    @Body() body: SpecialtyDto,
  ) {
    this.checkAdmin(user);
    const data = await this.adminService.createSpecialty(body.name);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Put('specialties/:id')
  @ApiOperation({ summary: 'Update a specialty' })
  async updateSpecialty(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SpecialtyDto,
  ) {
    this.checkAdmin(user);
    const data = await this.adminService.updateSpecialty(id, body.name);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Delete('specialties/:id')
  @ApiOperation({ summary: 'Delete a specialty' })
  async deleteSpecialty(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    this.checkAdmin(user);
    await this.adminService.deleteSpecialty(id);
    return ResponseHelper.success(null, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  // ─── Broadcasts ───────────────────────────────────────────────────
  @Get('communications/broadcasts')
  @ApiOperation({ summary: 'Broadcast history' })
  async getBroadcasts(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
    const data = await this.adminService.getBroadcastHistory();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('communications/broadcasts')
  @ApiOperation({ summary: 'Send a broadcast message' })
  async sendBroadcast(
    @CurrentUser() user: AuthUser,
    @Body() body: BroadcastDto,
  ) {
    this.checkAdmin(user);
    const data = await this.adminService.sendBroadcast(user, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  @Post('notify')
  @ApiOperation({
    summary:
      'Send a single real push notification to one user (e.g. from a Doctor/Patient detail page)',
  })
  async notifyUser(@CurrentUser() user: AuthUser, @Body() body: NotifyUserDto) {
    this.checkAdmin(user);
    const data = await this.adminService.notifyUser(
      body.userId,
      body.title,
      body.message,
      body.channel,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
  }

  // ─── Public Leads (newsletter + consultation requests from the marketing site) ──
  @Get('leads/newsletter')
  @ApiOperation({ summary: 'All newsletter subscribers' })
  async getNewsletterSubscribers(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
    const data = await this.adminService.getNewsletterSubscribers();
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('leads/consultation-requests')
  @ApiOperation({
    summary:
      'All consultation requests from the public symptom-checker / booking flow',
  })
  async getConsultationRequests(@CurrentUser() user: AuthUser) {
    this.checkAdmin(user);
    const data = await this.adminService.getConsultationRequests();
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
    this.checkAdmin(user);
    const data = await this.adminService.updateConsultationRequestStatus(
      id,
      body.status,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_UPDATED);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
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
    this.checkAdmin(user);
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
  async testEmail(
    @CurrentUser() user: AuthUser,
    @Body('recipient') recipient?: string,
  ) {
    this.checkAdmin(user);
    const targetEmail = recipient || user.email;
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
    this.checkAdmin(user);
    const result = await this.adminService.verifySmtp();
    return ResponseHelper.success(result, 'SMTP health check executed');
  }
}
