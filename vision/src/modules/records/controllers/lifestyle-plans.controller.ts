import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { LifestylePlansService } from '@/modules/records/services/lifestyle-plans.service';
import { CurrentUser } from '@/core/decorators/current-user.decorator';
import type { AuthUser } from '@/core/decorators/current-user.decorator';
import { ResponseHelper } from '@/core/helpers/response.helper';
import { SUCCESS_MESSAGES } from '@/core/constants/messages.constant';

class WellnessGoalDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsIn([
    'nutrition',
    'activity',
    'sleep',
    'stress',
    'investigation',
    'cycle',
    'habit',
  ])
  category?:
    | 'nutrition'
    | 'activity'
    | 'sleep'
    | 'stress'
    | 'investigation'
    | 'cycle'
    | 'habit';

  @IsOptional()
  @IsIn(['daily', 'weekly', 'once'])
  frequency?: 'daily' | 'weekly' | 'once';

  @IsOptional()
  @IsString()
  @MaxLength(120)
  targetValue?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'startDate must be YYYY-MM-DD' })
  startDate?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'endDate must be YYYY-MM-DD' })
  endDate?: string;
}

export class CreateLifestylePlanDto {
  @IsUUID()
  patientId: string;

  @IsOptional()
  @IsUUID()
  appointmentId?: string;

  @IsOptional()
  @IsUUID()
  prescriptionGroupId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  conditionTemplate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  dietType?: string;

  @IsOptional()
  @IsObject()
  nutritionPlan?: Record<string, any>;

  @IsOptional()
  @IsObject()
  activityPlan?: Record<string, any>;

  @IsOptional()
  @IsObject()
  sleepPlan?: Record<string, any>;

  @IsOptional()
  @IsObject()
  stressPlan?: Record<string, any>;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  monitoringRequirements?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'followUpDate must be YYYY-MM-DD',
  })
  followUpDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  followUpNotes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  doctorNotes?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WellnessGoalDto)
  goals?: WellnessGoalDto[];
}

export class UpdateLifestylePlanDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  conditionTemplate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  dietType?: string;

  @IsOptional()
  @IsObject()
  nutritionPlan?: Record<string, any>;

  @IsOptional()
  @IsObject()
  activityPlan?: Record<string, any>;

  @IsOptional()
  @IsObject()
  sleepPlan?: Record<string, any>;

  @IsOptional()
  @IsObject()
  stressPlan?: Record<string, any>;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  monitoringRequirements?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'followUpDate must be YYYY-MM-DD',
  })
  followUpDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  followUpNotes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  doctorNotes?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WellnessGoalDto)
  goals?: WellnessGoalDto[];
}

export class LogGoalCompletionDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'logDate must be YYYY-MM-DD' })
  logDate?: string;

  @IsBoolean()
  completed: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

@ApiTags('Lifestyle & Wellness Plans')
@Controller('api/lifestyle-plans')
export class LifestylePlansController {
  constructor(private readonly lifestylePlansService: LifestylePlansService) {}

  @ApiOperation({
    summary: 'List lifestyle plans (patient: published own; doctor: authored)',
  })
  @Get()
  async listPlans(
    @CurrentUser() user: AuthUser,
    @Query('patientId', new ParseUUIDPipe({ optional: true }))
    patientId?: string,
  ) {
    const data = await this.lifestylePlansService.listPlans(user, patientId);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @ApiOperation({
    summary: 'Get lifestyle plan detail with assigned goals and recent logs',
  })
  @ApiParam({ name: 'id' })
  @Get(':id')
  async getPlan(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.lifestylePlansService.getPlanById(user, id);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @ApiOperation({
    summary: 'Create a new draft lifestyle plan (separate from medical Rx)',
  })
  @Post()
  async createPlan(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateLifestylePlanDto,
  ) {
    const data = await this.lifestylePlansService.createPlan(user, body);
    return ResponseHelper.success(
      data,
      'Lifestyle plan draft created successfully',
    );
  }

  @ApiOperation({ summary: 'Update a draft lifestyle plan' })
  @ApiParam({ name: 'id' })
  @Put(':id')
  async updatePlan(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateLifestylePlanDto,
  ) {
    const data = await this.lifestylePlansService.updatePlan(user, id, body);
    return ResponseHelper.success(
      data,
      'Lifestyle plan draft updated successfully',
    );
  }

  @ApiOperation({
    summary: 'Approve and publish a lifestyle plan to the patient',
  })
  @ApiParam({ name: 'id' })
  @Post(':id/publish')
  async publishPlan(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.lifestylePlansService.publishPlan(user, id);
    return ResponseHelper.success(
      data,
      'Lifestyle plan published successfully',
    );
  }

  @ApiOperation({
    summary: 'Patient marks a wellness goal completed for a given date',
  })
  @ApiParam({ name: 'id' })
  @ApiParam({ name: 'goalId' })
  @Post(':id/goals/:goalId/log')
  async logGoal(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('goalId', ParseUUIDPipe) goalId: string,
    @Body() body: LogGoalCompletionDto,
  ) {
    const data = await this.lifestylePlansService.logGoalCompletion(
      user,
      id,
      goalId,
      body,
    );
    return ResponseHelper.success(data, 'Wellness goal progress saved');
  }
}
