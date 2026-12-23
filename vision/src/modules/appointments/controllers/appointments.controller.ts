import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiParam, ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { AppointmentsService } from '@/modules/appointments/services/appointments.service';
import { ResponseHelper } from '@/core/helpers/response.helper';
import { SUCCESS_MESSAGES } from '@/core/constants/messages.constant';
import { CurrentUser } from '@/core/decorators/current-user.decorator';
import type { AuthUser } from '@/core/decorators/current-user.decorator';
import {
  AppointmentStatus,
  AppointmentType,
} from '@/shared/interfaces/appointment.interface';

export class CreateAppointmentDto {
  @ApiProperty()
  @IsUUID()
  doctorId: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  specialty?: string;

  @ApiProperty({ enum: AppointmentType })
  @IsEnum(AppointmentType)
  type: AppointmentType;

  @ApiProperty({ example: '2026-08-20' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'scheduledDate must be in YYYY-MM-DD format',
  })
  scheduledDate: string;

  @ApiProperty({ example: '10:30 AM' })
  @IsString()
  @Matches(/^(0?[1-9]|1[0-2]):[0-5][0-9]\s?(AM|PM|am|pm)$/, {
    message: 'scheduledTime must be in HH:MM AM/PM format (e.g. 10:30 AM)',
  })
  scheduledTime: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  country?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  currency?: string;

  @ApiProperty({ required: false, example: '2026-12-01' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  lastPeriodDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  pregnancyStatus?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  knownAllergies?: string;
}

export class UpdateStatusDto {
  @ApiProperty({ enum: AppointmentStatus })
  @IsEnum(AppointmentStatus)
  status: AppointmentStatus;

  @ApiProperty({ required: false, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  cancellationReason?: string;
}

export class RescheduleAppointmentDto {
  @ApiProperty({ example: '2026-08-22' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'newDate must be in YYYY-MM-DD format',
  })
  newDate: string;

  @ApiProperty({ example: '11:00 AM' })
  @IsString()
  @Matches(/^(0?[1-9]|1[0-2]):[0-5][0-9]\s?(AM|PM|am|pm)$/, {
    message: 'newTime must be in HH:MM AM/PM format (e.g. 11:00 AM)',
  })
  newTime: string;

  @ApiProperty({ required: false, maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class InstantCallDto {
  @ApiProperty()
  @IsUUID()
  patientId: string;
}

export class DelayBroadcastDto {
  @ApiProperty({ example: 15 })
  @IsNumber()
  delayMinutes: number;
}

export class DoctorWalkInDto {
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
  @Matches(/^[0-9+\s\-()]{7,20}$/, {
    message: 'patientPhone must be a valid contact number',
  })
  patientPhone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsEmail()
  patientEmail?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  isWalkIn?: boolean;

  @ApiProperty({ required: false, example: '2026-12-22' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  scheduledDate?: string;

  @ApiProperty({ required: false, example: '10:30 AM' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  scheduledTime?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  type?: string;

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

export class DoctorCollectOfflineDto {
  @ApiProperty({ enum: ['Cash', 'UPI', 'Card'] })
  @IsIn(['Cash', 'UPI', 'Card'])
  method: 'Cash' | 'UPI' | 'Card';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  txnRef?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  checkIn?: boolean;
}

@ApiTags('Appointments')
@Controller('api/appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  @ApiOperation({
    summary:
      "List the caller's appointments (patient: own; doctor: assigned to them)",
  })
  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const data = await this.appointmentsService.list(user);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @ApiOperation({ summary: 'Book a new consultation (patient only)' })
  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateAppointmentDto,
  ) {
    const data = await this.appointmentsService.create(user, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.APPOINTMENT_BOOKED);
  }

  @ApiOperation({
    summary:
      'Doctor creates a clinic walk-in queue entry or offline scheduled appointment (existing or new patient)',
  })
  @Post('doctor/walk-in')
  async doctorCreateWalkIn(
    @CurrentUser() user: AuthUser,
    @Body() body: DoctorWalkInDto,
  ) {
    const data = await this.appointmentsService.doctorCreateOfflineOrWalkIn(
      user,
      body,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.APPOINTMENT_BOOKED);
  }

  @ApiOperation({
    summary:
      'Doctor marks a pending appointment fee as Paid offline (Cash/UPI/Card) and optionally checks patient in',
  })
  @ApiParam({ name: 'id' })
  @Post(':id/collect-offline')
  async doctorCollectOffline(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: DoctorCollectOfflineDto,
  ) {
    const data = await this.appointmentsService.doctorCollectOfflinePayment(
      user,
      id,
      body,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.APPOINTMENT_UPDATED);
  }

  @ApiOperation({
    summary: 'Get authoritative live queue breakdown for doctor today',
  })
  @Get('queue/live')
  async getLiveQueue(@CurrentUser() user: AuthUser) {
    const data = await this.appointmentsService.getDoctorLiveQueue(user);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @ApiOperation({
    summary: "Advance the caller (doctor)'s today queue by one step",
  })
  @Post('call-next')
  async callNext(@CurrentUser() user: AuthUser) {
    const data = await this.appointmentsService.callNext(user);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.QUEUE_TOKEN_UPDATED);
  }

  @ApiOperation({
    summary: 'Call next patient in queue (alias endpoint)',
  })
  @Post('queue/call-next')
  async queueCallNext(@CurrentUser() user: AuthUser) {
    const data = await this.appointmentsService.callNext(user);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.QUEUE_TOKEN_UPDATED);
  }

  @ApiOperation({
    summary: 'Check in for an appointment on the day of consultation',
  })
  @ApiParam({ name: 'id' })
  @Post(':id/check-in')
  async checkIn(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const data = await this.appointmentsService.checkInAppointment(user, id);
    return ResponseHelper.success(data, 'Successfully checked in to queue');
  }

  @ApiOperation({
    summary: 'Broadcast delay alert to all waiting patients in queue',
  })
  @Post('queue/delay-broadcast')
  async delayBroadcast(
    @CurrentUser() user: AuthUser,
    @Body() body: DelayBroadcastDto,
  ) {
    const data = await this.appointmentsService.broadcastDelayAlert(
      user,
      body.delayMinutes,
    );
    return ResponseHelper.success(
      data,
      'Delay notification broadcast successfully',
    );
  }

  @ApiOperation({
    summary:
      'Doctor starts an ad-hoc video call with one of their patients, right now, with no pre-booked appointment',
  })
  @Post('instant-call')
  async instantCall(
    @CurrentUser() user: AuthUser,
    @Body() body: InstantCallDto,
  ) {
    const data = await this.appointmentsService.startInstantCall(
      user,
      body.patientId,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.APPOINTMENT_UPDATED);
  }

  @ApiOperation({
    summary: 'Update an appointment status (owner patient or doctor only)',
  })
  @ApiParam({ name: 'id' })
  @Put(':id/status')
  async updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateStatusDto,
  ) {
    const data = await this.appointmentsService.updateStatus(
      user,
      id,
      body.status,
      body.cancellationReason,
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.APPOINTMENT_UPDATED);
  }

  @ApiOperation({ summary: 'Reschedule an appointment to a new date/time' })
  @ApiParam({ name: 'id' })
  @Post(':id/reschedule')
  async reschedule(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: RescheduleAppointmentDto,
  ) {
    const data = await this.appointmentsService.reschedule(user, id, body);
    return ResponseHelper.success(
      data,
      SUCCESS_MESSAGES.APPOINTMENT_RESCHEDULED,
    );
  }

  @ApiOperation({
    summary:
      "Decline an incoming call — ends it on the caller's side too, like a real phone call",
  })
  @ApiParam({ name: 'id' })
  @Post(':id/decline-call')
  async declineCall(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const data = await this.appointmentsService.declineCall(user, id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.APPOINTMENT_UPDATED);
  }

  @ApiOperation({
    summary:
      "Real queue position + estimated wait for one of the caller's own appointments, computed from today's actual queue order (not the booked slot time)",
  })
  @ApiParam({ name: 'id' })
  @Get(':id/queue-status')
  async getQueueStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const data = await this.appointmentsService.getQueueStatus(user, id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @ApiOperation({
    summary:
      'Pre-consultation brief: reason for visit, chronic conditions, allergies, current medications, recent lab reports, and an optional AI-written plain-language summary of exactly those facts',
  })
  @ApiParam({ name: 'id' })
  @Get(':id/consult-brief')
  async getConsultBrief(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    const data = await this.appointmentsService.getConsultBrief(user, id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }
}
