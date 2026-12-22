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
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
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
}

export class UpdateLeaveDto {
  @ApiProperty({ enum: ['Approved', 'Rejected'] })
  @IsIn(['Approved', 'Rejected'])
  status: string;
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

  @ApiOperation({ summary: "List the caller doctor's clinic roster" })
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

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() body: CreateStaffDto) {
    return ResponseHelper.success(
      await this.staffService.create(user, body),
      SUCCESS_MESSAGES.STAFF_ADDED,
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
      await this.staffService.updateLeave(user, id, body.status),
      SUCCESS_MESSAGES.LEAVE_UPDATED,
    );
  }
}
