import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Post,
  Put,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import {
  ApiTags,
  ApiOperation,
  ApiProperty,
  ApiConsumes,
} from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AuthService } from '@/core/auth/auth.service';
import {
  HN_ACCESS_COOKIE,
  HN_REFRESH_COOKIE,
  clearAuthSessionCookies,
  parseCookieValue,
  setAuthSessionCookies,
} from '@/core/auth/auth-cookie.util';
import { ERROR_MESSAGES } from '@/core/constants/errors.constant';
import { ResponseHelper } from '@/core/helpers/response.helper';
import { SUCCESS_MESSAGES } from '@/core/constants/messages.constant';
import { Public } from '@/core/decorators/public.decorator';
import { CurrentUser } from '@/core/decorators/current-user.decorator';
import type { AuthUser } from '@/core/decorators/current-user.decorator';
import { ProfileRole } from '@/shared/interfaces/profile.interface';

const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export class RegisterDto {
  @ApiProperty({ example: 'priya.sharma@example.com' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'password123' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password: string;

  // Admin accounts are provisioned manually, never through public self-signup.
  @ApiProperty({
    enum: [ProfileRole.DOCTOR, ProfileRole.PATIENT],
    example: ProfileRole.PATIENT,
  })
  @IsIn([ProfileRole.DOCTOR, ProfileRole.PATIENT])
  role: ProfileRole;

  @ApiProperty({ example: 'Priya Sharma' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  specialty?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  registrationNo?: string;

  @ApiProperty({ required: false, example: 'IN' })
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @MaxLength(10)
  country?: string;

  @ApiProperty({ required: false, example: 28 })
  @IsOptional()
  @IsNumber()
  @Min(12)
  age?: number;

  @ApiProperty({ required: false, example: '+91 9876543210' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiProperty({ required: false, example: 'Female' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(30)
  gender?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  medicalCouncil?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(20)
  dob?: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'priya.sharma@example.com' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({
    description: 'Supabase recovery access token from email link',
  })
  @IsString()
  @IsNotEmpty()
  accessToken: string;

  @ApiProperty({ example: 'StrongNewPass#1' })
  @IsString()
  @MinLength(6)
  newPassword: string;
}

export class LoginDto {
  @ApiProperty({ example: 'priya.sharma@example.com' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'password123' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password: string;
}

export class RefreshDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class UpdateMeDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(20)
  dob?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @Matches(/^[0-9+\s\-()]{7,20}$/, {
    message: 'phone must be a valid contact number',
  })
  phone?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  specialty?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  registrationNo?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  qualifications?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  experienceYears?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  clinicName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  clinicAddress?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  medicalCouncil?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  @Min(0)
  clinicConsultationFee?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  bloodGroup?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  languages?: any;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  pincode?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  gender?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  age?: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  emergencyContact?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  allergies?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  chronicConditions?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  bio?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  @Min(0)
  consultationFee?: number;

  @ApiProperty({ required: false, enum: ['INR', 'USD'] })
  @IsOptional()
  @IsIn(['INR', 'USD'])
  currency?: string;

  @ApiProperty({ required: false, enum: ['IN', 'US'] })
  @IsOptional()
  @IsIn(['IN', 'US'])
  country?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  emailNotifications?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  smsNotifications?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  payoutDetails?: any;
}

export class UpdatePasswordDto {
  @ApiProperty()
  @IsString()
  @MaxLength(128)
  currentPassword: string;

  @ApiProperty({ example: 'newPassword123' })
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  newPassword: string;
}

/** All identity/session state lives in Supabase Auth. This controller is a
 * thin proxy so the frontend only ever has to talk to vision, never to
 * Supabase directly. */
@ApiTags('Auth')
@Controller('api/auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // AUDIT_REPORT.md SEC-3 — the only other rate limit anywhere is a flat
  // 100 req/min/IP applied to every route; that's far too permissive for
  // credential stuffing against login specifically.
  @Public()
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @ApiOperation({ summary: 'Register a new patient or doctor account' })
  @Post('register')
  async register(
    @Body() body: RegisterDto,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const result = await this.authService.register(body);
    setAuthSessionCookies(res, result?.accessToken, result?.refreshToken);
    return ResponseHelper.success(result, SUCCESS_MESSAGES.USER_REGISTERED);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Log in with email + password' })
  @Post('login')
  async login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const result = await this.authService.login(body.email, body.password);
    setAuthSessionCookies(res, result?.accessToken, result?.refreshToken);
    return ResponseHelper.success(result, SUCCESS_MESSAGES.LOGIN_SUCCESS);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({ summary: 'Send password reset instructions to email' })
  @Post('forgot-password')
  async forgotPassword(@Body() body: ForgotPasswordDto) {
    await this.authService.forgotPassword(body.email);
    return ResponseHelper.success(
      null,
      'Password reset instructions have been sent if the email is registered.',
    );
  }

  @Public()
  @ApiOperation({
    summary: 'Complete password reset using recovery access token',
  })
  @Post('reset-password')
  async resetPassword(@Body() body: ResetPasswordDto) {
    await this.authService.resetPassword(body.accessToken, body.newPassword);
    return ResponseHelper.success(null, SUCCESS_MESSAGES.PASSWORD_UPDATED);
  }

  @Public()
  @ApiOperation({ summary: 'Exchange a refresh token for a new access token' })
  @Post('refresh')
  async refresh(
    @Body() body: RefreshDto,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const cookieRefresh = parseCookieValue(
      req?.headers?.['cookie'],
      HN_REFRESH_COOKIE,
    );
    const refreshToken = body?.refreshToken || cookieRefresh;
    if (!refreshToken) {
      throw new BadRequestException('Refresh token is required');
    }
    const result = await this.authService.refresh(refreshToken);
    setAuthSessionCookies(res, result?.accessToken, result?.refreshToken);
    return ResponseHelper.success(result, SUCCESS_MESSAGES.LOGIN_SUCCESS);
  }

  @ApiOperation({ summary: 'Log out and invalidate session' })
  @Post('logout')
  async logout(
    @Headers('authorization') authHeader?: string,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const bearerToken = authHeader?.replace(/^Bearer\s+/i, '');
    const cookieToken = parseCookieValue(
      req?.headers?.['cookie'],
      HN_ACCESS_COOKIE,
    );
    const token = bearerToken || cookieToken;
    if (token) {
      await this.authService.logout(token);
    }
    clearAuthSessionCookies(res);
    return ResponseHelper.success(null, 'Logged out successfully');
  }

  @ApiOperation({ summary: "Get the caller's own profile" })
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return ResponseHelper.success(this.authService.toAppUser(user));
  }

  @ApiOperation({ summary: "Update the caller's own profile" })
  @Put('me')
  async updateMe(@CurrentUser() user: AuthUser, @Body() body: UpdateMeDto) {
    const result = await this.authService.updateMe(user.id, body);
    return ResponseHelper.success(result, SUCCESS_MESSAGES.PROFILE_UPDATED);
  }

  @ApiOperation({ summary: "Change the caller's password" })
  @Put('password')
  async updatePassword(
    @CurrentUser() user: AuthUser,
    @Body() body: UpdatePasswordDto,
  ) {
    await this.authService.updatePassword(
      user,
      body.currentPassword,
      body.newPassword,
    );
    return ResponseHelper.success(null, SUCCESS_MESSAGES.PASSWORD_UPDATED);
  }

  @ApiOperation({ summary: "Upload the caller's profile photo" })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  @Post('me/avatar')
  async uploadAvatar(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) throw new BadRequestException(ERROR_MESSAGES.BAD_REQUEST);
    // AUDIT_REPORT.md SEC-5 — previously only size-limited; lab report
    // uploads already enforce a mimetype allow-list, avatars didn't.
    if (!ALLOWED_AVATAR_TYPES.includes(file.mimetype))
      throw new BadRequestException(ERROR_MESSAGES.INVALID_IMAGE_TYPE);
    const result = await this.authService.uploadAvatar(user, file);
    return ResponseHelper.success(result, SUCCESS_MESSAGES.PROFILE_UPDATED);
  }

  @ApiOperation({ summary: "Remove the caller's profile photo" })
  @Delete('me/avatar')
  async removeAvatar(@CurrentUser() user: AuthUser) {
    const result = await this.authService.removeAvatar(user);
    return ResponseHelper.success(result, SUCCESS_MESSAGES.PROFILE_UPDATED);
  }
}
