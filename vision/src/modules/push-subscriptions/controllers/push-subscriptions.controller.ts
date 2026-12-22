import { Body, Controller, Delete, Post, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiProperty, ApiQuery } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PushSubscriptionsService } from '@/modules/push-subscriptions/services/push-subscriptions.service';
import { ResponseHelper } from '@/core/helpers/response.helper';
import { SUCCESS_MESSAGES } from '@/core/constants/messages.constant';
import { CurrentUser } from '@/core/decorators/current-user.decorator';
import type { AuthUser } from '@/core/decorators/current-user.decorator';

export class PushSubscriptionKeysDto {
  @ApiProperty()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{20,200}$/)
  p256dh: string;

  @ApiProperty()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{10,100}$/)
  auth: string;
}

export class SubscribeDto {
  @ApiProperty()
  @IsString()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(4096)
  endpoint: string;
  @ApiProperty({ type: PushSubscriptionKeysDto })
  @ValidateNested()
  @Type(() => PushSubscriptionKeysDto)
  keys: PushSubscriptionKeysDto;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsIn(['ios', 'android', 'macos', 'windows', 'linux', 'web', 'unknown'])
  platform?: string;
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  userAgent?: string;
}

@ApiTags('Push Subscriptions')
@Controller('api/push-subscriptions')
export class PushSubscriptionsController {
  constructor(
    private readonly pushSubscriptionsService: PushSubscriptionsService,
  ) {}

  @ApiOperation({
    summary: "Register (or refresh) the caller's browser push subscription",
  })
  @Post()
  async subscribe(@CurrentUser() user: AuthUser, @Body() body: SubscribeDto) {
    const data = await this.pushSubscriptionsService.subscribe(user, body);
    return ResponseHelper.success(data, SUCCESS_MESSAGES.PUSH_SUBSCRIBED);
  }

  @ApiOperation({
    summary: "Remove one of the caller's push subscriptions (e.g. on logout)",
  })
  @ApiQuery({ name: 'endpoint', required: true })
  @Delete()
  async unsubscribe(
    @CurrentUser() user: AuthUser,
    @Query('endpoint') endpoint: string,
  ) {
    await this.pushSubscriptionsService.unsubscribe(user, endpoint);
    return ResponseHelper.success(null, SUCCESS_MESSAGES.PUSH_UNSUBSCRIBED);
  }

  @ApiOperation({
    summary:
      "Send a test lockscreen push notification to the caller's registered devices",
  })
  @Post('test')
  async testPush(@CurrentUser() user: AuthUser) {
    const data = await this.pushSubscriptionsService.testPush(user);
    return ResponseHelper.success(data, 'Test push notification dispatched.');
  }
}
