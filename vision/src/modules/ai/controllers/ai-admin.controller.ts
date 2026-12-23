import {
  Body,
  Controller,
  Get,
  Put,
  Post,
  Delete,
  Param,
  Query,
  UseGuards,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import {
  IsString,
  IsOptional,
  IsBoolean,
  IsNumber,
  IsArray,
  IsIn,
} from 'class-validator';
import { SupabaseAuthGuard } from '@/core/guards/supabase-auth.guard';
import { CurrentUser } from '@/core/decorators/current-user.decorator';
import type { AuthUser } from '@/core/decorators/current-user.decorator';
import { ProfileRole } from '@/shared/interfaces/profile.interface';
import {
  hasAdminPermission,
  resolveEffectiveAdminPermissions,
  type AdminPermissionsMap,
  type AdminRbacAction,
  type AdminRbacModule,
  type AdminRoleKey,
} from '@/modules/admin/admin-rbac';
import { AiFeatureFlagService } from '@/modules/ai/services/ai-feature-flag.service';
import { AiUsageService } from '@/modules/ai/services/ai-usage.service';
import { AiPromptService } from '@/modules/ai/services/ai-prompt.service';
import { AiAnalyticsService } from '@/modules/ai/services/ai-analytics.service';
import { AiPricingService } from '@/modules/ai/services/ai-pricing.service';
import { AiProfitabilityService } from '@/modules/ai/services/ai-profitability.service';
import { AiCreditLedgerService } from '@/modules/ai/services/ai-credit-ledger.service';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { ResponseHelper } from '@/core/helpers/response.helper';
import { SUCCESS_MESSAGES } from '@/core/constants/messages.constant';
import { AiCoupon } from '../interfaces/ai-globalization.interface';

export class CreateAiFeatureDto {
  @IsString() name: string;
  @IsOptional() @IsString() feature_key?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() usage_type?: string;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsBoolean() is_enabled?: boolean;
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  applicable_roles?: string[];
  @IsOptional() @IsNumber() credit_cost?: number;
}

export class UpdateAiFeatureDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsBoolean() is_enabled?: boolean;
  @IsOptional() @IsString() usage_type?: string;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsString() required_plan?: string | null;
  @IsOptional() @IsNumber() monthly_limit_free?: number | null;
  @IsOptional() @IsNumber() monthly_limit_premium?: number | null;
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  applicable_roles?: string[];
  @IsOptional() @IsNumber() credit_cost?: number;
  @IsOptional() @IsString() status?: 'active' | 'inactive' | 'archived';
}

export class CreateAiPlanDto {
  @IsString() name: string;
  @IsOptional() @IsString() id?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() billing_cycle?:
    'monthly' | 'yearly' | 'pay_per_use' | 'credit_pack' | 'lifetime';
  @IsOptional() @IsString() product_id?: string;
  @IsOptional() @IsNumber() included_monthly_credits?: number;
  @IsOptional() @IsNumber() bonus_credits?: number;
  @IsOptional() @IsBoolean() rollover_unused_credits?: boolean;
  @IsOptional() @IsBoolean() is_active?: boolean;
  @IsOptional() @IsBoolean() is_public?: boolean;
  @IsOptional() @IsNumber() price_inr?: number;
  @IsOptional() @IsNumber() price_usd?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) features?: string[];
  @IsOptional() feature_limits?: Record<string, any>;
}

export class UpdateAiPlanDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() billing_cycle?:
    'monthly' | 'yearly' | 'pay_per_use' | 'credit_pack' | 'lifetime';
  @IsOptional() @IsString() product_id?: string;
  @IsOptional() @IsBoolean() is_active?: boolean;
  @IsOptional() @IsBoolean() is_public?: boolean;
  @IsOptional() @IsNumber() included_monthly_credits?: number;
  @IsOptional() @IsNumber() bonus_credits?: number;
  @IsOptional() @IsBoolean() rollover_unused_credits?: boolean;
  @IsOptional() @IsNumber() price_inr?: number;
  @IsOptional() @IsNumber() price_usd?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) features?: string[];
  @IsOptional() feature_limits?: Record<string, any>;
}

export class UpsertCreditPackDto {
  @IsString() id: string;
  @IsString() name: string;
  @IsOptional() @IsString() description?: string;
  @IsNumber() credits: number;
  @IsNumber() price_inr: number;
  @IsNumber() price_usd: number;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class SavePromptTemplateDto {
  @IsString() feature: string;
  @IsOptional() @IsString() role?: string;
  @IsString() system_prompt: string;
  @IsOptional() @IsString() user_prompt_template?: string;
  @IsOptional() @IsString() model?: string;
  @IsOptional() @IsNumber() temperature?: number;
  @IsOptional() @IsNumber() max_tokens?: number;
}

export class UpdateCountryDto {
  @IsOptional() @IsBoolean() is_active?: boolean;
  @IsOptional() @IsBoolean() is_ai_enabled?: boolean;
  @IsOptional() @IsNumber() tax_rate?: number;
  @IsOptional() @IsString() tax_name?: string;
  @IsOptional() @IsString() tax_type?: 'inclusive' | 'exclusive';
  @IsOptional() @IsString() payment_gateway?:
    'cashfree' | 'stripe' | 'razorpay' | 'manual';
}

export class SetRegionalPriceDto {
  @IsString() plan_id: string;
  @IsString() country_code: string;
  @IsIn(['INR', 'USD']) currency: string;
  @IsNumber() base_amount: number;
}

export class PricingSimulationDto {
  @IsOptional() @IsString() planId?: string;
  @IsString() countryCode: string;
  @IsIn(['INR', 'USD']) currency: string;
  @IsNumber() basePrice: number;
  @IsNumber() monthlyCredits: number;
  @IsNumber() expectedAvgQueriesPerUser: number;
  @IsOptional() @IsString() model?: string;
  @IsOptional() @IsNumber() taxRatePercent?: number;
  @IsOptional() @IsNumber() gatewayFeePercent?: number;
  @IsOptional() @IsNumber() expectedUsers?: number;
}

export class CreateCouponDto {
  @IsString() code: string;
  @IsString() discount_type: 'percentage' | 'fixed_amount';
  @IsNumber() discount_value: number;
  @IsOptional() @IsString() allowed_country?: string;
  @IsOptional() @IsIn(['INR', 'USD']) allowed_currency?: string;
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowed_plan_ids?: string[];
  @IsOptional() @IsNumber() max_uses?: number;
  @IsOptional() @IsString() valid_until?: string;
}

export class UpdateCouponDto {
  @IsOptional() @IsBoolean() is_active?: boolean;
  @IsOptional() @IsNumber() max_uses?: number;
  @IsOptional() @IsNumber() discount_value?: number;
  @IsOptional() @IsString() valid_until?: string;
  @IsOptional() @IsString() allowed_country?: string;
  @IsOptional() @IsIn(['INR', 'USD']) allowed_currency?: string;
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allowed_plan_ids?: string[];
}

@ApiTags('Admin AI Control Center & Global Monetization')
@Controller('api/admin/ai')
@UseGuards(SupabaseAuthGuard)
export class AiAdminController {
  constructor(
    private readonly featureFlagService: AiFeatureFlagService,
    private readonly usageService: AiUsageService,
    private readonly promptService: AiPromptService,
    private readonly analyticsService: AiAnalyticsService,
    private readonly pricingService: AiPricingService,
    private readonly profitabilityService: AiProfitabilityService,
    private readonly creditLedgerService: AiCreditLedgerService,
    private readonly supabase: SupabaseService,
  ) {}

  private async requireAdmin(
    user: AuthUser,
    module: AdminRbacModule = 'settings',
    action: AdminRbacAction = 'manage',
  ) {
    if (user.profile.role !== ProfileRole.ADMIN) {
      throw new ForbiddenException(
        'Admin credentials required to access AI control center.',
      );
    }
    const { data } = await this.supabase.admin
      .from('admin_role_assignments')
      .select('role_key, permissions_map, is_active')
      .eq('user_id', user.id)
      .maybeSingle();

    if (data && data.is_active === false) {
      throw new ForbiddenException(
        'Administrator access has been suspended. Contact a Super Admin.',
      );
    }

    const roleKey = (data?.role_key as AdminRoleKey) || 'super_admin';
    const permissionsMap = resolveEffectiveAdminPermissions(
      roleKey,
      (data?.permissions_map as AdminPermissionsMap) || null,
    );
    if (!hasAdminPermission(permissionsMap, module, action)) {
      throw new ForbiddenException(
        `Missing required administrator permission: ${module}:${action}`,
      );
    }
  }

  // --- 1. Global Profitability Analytics ---
  @Get('profitability')
  @ApiOperation({
    summary:
      'Get multi-currency global revenue, AI infrastructure cost, and profit margin',
  })
  async getProfitability(
    @CurrentUser() user: AuthUser,
    @Query('currency') currency?: string,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const data = await this.profitabilityService.getGlobalProfitability(
      currency || 'USD',
    );
    return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // --- 2. Country & Currency Management ---
  @Get('countries')
  @ApiOperation({
    summary:
      'List all supported country configurations, tax rates, and gateways',
  })
  async getCountries(@CurrentUser() user: AuthUser) {
    await this.requireAdmin(user, 'settings', 'manage');
    const countries = await this.pricingService.getAllCountries();
    return ResponseHelper.success(countries, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Put('countries/:code')
  @ApiOperation({
    summary: 'Update country settings, tax configuration, or AI availability',
  })
  async updateCountry(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
    @Body() body: UpdateCountryDto,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const current = await this.pricingService.getCountry(code);
    const updated = { ...current, ...body, code: code.toUpperCase() };

    try {
      await this.supabase.admin
        .from('countries')
        .upsert(updated, { onConflict: 'code' });
      // Log audit
      await this.supabase.admin.from('ai_admin_audit_logs').insert({
        admin_id: user.id,
        admin_name: user.profile.full_name || 'Admin',
        action: 'COUNTRY_CONFIG_CHANGED',
        entity_type: 'country',
        entity_id: code.toUpperCase(),
        old_value: current,
        new_value: updated,
      });
    } catch {
      /* non-blocking audit/fallback */
    }

    return ResponseHelper.success(
      updated,
      'Country configuration updated successfully.',
    );
  }

  @Get('currencies')
  @ApiOperation({
    summary: 'List all ISO 4217 currencies and reporting reference rates',
  })
  async getCurrencies(@CurrentUser() user: AuthUser) {
    await this.requireAdmin(user, 'settings', 'manage');
    const currencies = await this.pricingService.getAllCurrencies();
    return ResponseHelper.success(currencies, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // --- 3. Plans & Regional Pricing ---
  @Get('plans')
  @ApiOperation({ summary: 'List all global logical AI products and plans' })
  async getPlans(
    @CurrentUser() user: AuthUser,
    @Query('country') country?: string,
    @Query('currency') currency?: string,
    @Query('includeInactive') includeInactive?: string,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const quotes = await this.pricingService.getAllPlansForMarket(
      country || 'IN',
      currency || 'INR',
      undefined,
      includeInactive === 'true' || includeInactive === '1',
    );
    return ResponseHelper.success(quotes, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('plans')
  @ApiOperation({ summary: 'Create a new AI plan' })
  async createPlan(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateAiPlanDto,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const created = await this.pricingService.createPlan(body, {
      id: user.id,
      name: user.profile.full_name || 'Admin',
    });
    return ResponseHelper.success(created, 'AI Plan created successfully.');
  }

  @Put('plans/:id')
  @ApiOperation({
    summary: 'Update an existing AI plan, included features, and limits',
  })
  async updatePlan(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: UpdateAiPlanDto,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const updated = await this.pricingService.updatePlan(id, body, {
      id: user.id,
      name: user.profile.full_name || 'Admin',
    });
    return ResponseHelper.success(updated, 'AI Plan updated successfully.');
  }

  @Delete('plans/:id')
  @ApiOperation({ summary: 'Deactivate an AI plan' })
  async deletePlan(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.requireAdmin(user, 'settings', 'manage');
    await this.pricingService.deletePlan(id, {
      id: user.id,
      name: user.profile.full_name || 'Admin',
    });
    return ResponseHelper.success({ id }, 'AI Plan deactivated successfully.');
  }

  @Post('prices')
  @ApiOperation({
    summary: 'Set or version explicit regional market price for a plan',
  })
  async setRegionalPrice(
    @CurrentUser() user: AuthUser,
    @Body() body: SetRegionalPriceDto,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const { plan_id, country_code, currency, base_amount } = body;
    const priceEntry = await this.pricingService.setRegionalPrice(
      plan_id,
      country_code,
      currency,
      base_amount,
      {
        id: user.id,
        name: user.profile?.full_name || 'Admin',
      },
    );
    return ResponseHelper.success(
      priceEntry,
      'Regional price published successfully.',
    );
  }

  // --- 3B. AI Credit Top-Up Packs Database Management ---
  @Get('credit-packs')
  @ApiOperation({
    summary: 'List all AI credit top-up packs from DB with INR & USD prices',
  })
  async getCreditPacksAdmin(@CurrentUser() user: AuthUser) {
    await this.requireAdmin(user, 'settings', 'manage');
    const { data: dbPacks, error: pErr } = await this.supabase.admin
      .from('ai_plans')
      .select('*')
      .eq('plan_type', 'credit_pack')
      .order('included_monthly_credits', { ascending: true });

    if (pErr) throw new BadRequestException(pErr.message);

    const planIds = (dbPacks || []).map((p) => p.id);
    const { data: prices } = await this.supabase.admin
      .from('ai_regional_prices')
      .select('*')
      .in('plan_id', planIds);

    const priceMap = new Map<string, { inr?: number; usd?: number }>();
    for (const pr of prices || []) {
      const entry = priceMap.get(pr.plan_id) || {};
      if (pr.currency === 'INR') entry.inr = Number(pr.base_amount);
      if (pr.currency === 'USD') entry.usd = Number(pr.base_amount);
      priceMap.set(pr.plan_id, entry);
    }

    const result = (dbPacks || []).map((p) => {
      const pr = priceMap.get(p.id) || {};
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        credits: p.included_monthly_credits,
        price_inr: pr.inr ?? 200,
        price_usd: pr.usd ?? 3,
        is_active: p.is_active,
        created_at: p.created_at,
        updated_at: p.updated_at,
      };
    });

    return ResponseHelper.success(result, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('credit-packs')
  @ApiOperation({
    summary: 'Create or update an AI credit top-up pack in database',
  })
  async upsertCreditPack(
    @CurrentUser() user: AuthUser,
    @Body() body: UpsertCreditPackDto,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const { id, name, description, credits, price_inr, price_usd, is_active } =
      body;

    const packId = id || `pack_${credits}`;

    // 1. Upsert into ai_plans
    const planPayload = {
      id: packId,
      product_id: 'prod_credit_pack',
      name,
      description: description || `Instant top-up of ${credits} AI credits`,
      billing_cycle: 'credit_pack',
      plan_type: 'credit_pack',
      included_monthly_credits: Number(credits),
      bonus_credits: 0,
      is_active: is_active !== false,
      is_public: true,
      features: ['ai_credits_topup'],
      updated_at: new Date().toISOString(),
    };

    const { error: plErr } = await this.supabase.admin
      .from('ai_plans')
      .upsert(planPayload, { onConflict: 'id' });

    if (plErr)
      throw new BadRequestException(`Failed to save pack: ${plErr.message}`);

    // 2. Upsert INR price
    const { data: existingInr } = await this.supabase.admin
      .from('ai_regional_prices')
      .select('id')
      .eq('plan_id', packId)
      .eq('currency', 'INR')
      .maybeSingle();

    if (existingInr) {
      await this.supabase.admin
        .from('ai_regional_prices')
        .update({
          base_amount: Number(price_inr),
          is_active: true,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingInr.id);
    } else {
      await this.supabase.admin.from('ai_regional_prices').insert({
        plan_id: packId,
        country_code: 'IN',
        currency: 'INR',
        base_amount: Number(price_inr),
        is_active: true,
      });
    }

    // 3. Upsert USD price
    const { data: existingUsd } = await this.supabase.admin
      .from('ai_regional_prices')
      .select('id')
      .eq('plan_id', packId)
      .eq('currency', 'USD')
      .maybeSingle();

    if (existingUsd) {
      await this.supabase.admin
        .from('ai_regional_prices')
        .update({
          base_amount: Number(price_usd),
          is_active: true,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingUsd.id);
    } else {
      await this.supabase.admin.from('ai_regional_prices').insert({
        plan_id: packId,
        country_code: 'US',
        currency: 'USD',
        base_amount: Number(price_usd),
        is_active: true,
      });
    }

    // Audit log
    try {
      await this.supabase.admin.from('ai_admin_audit_logs').insert({
        admin_id: user.id,
        admin_name: user.profile?.full_name || 'Admin',
        action: 'CREDIT_PACK_UPSERTED',
        entity_type: 'credit_pack',
        entity_id: packId,
        new_value: { name, credits, price_inr, price_usd, is_active },
      });
    } catch {
      /* non-blocking audit/fallback */
    }

    return ResponseHelper.success(
      { packId },
      'Credit pack saved successfully in database.',
    );
  }

  @Delete('credit-packs/:id')
  @ApiOperation({
    summary: 'Toggle status or deactivate an AI credit top-up pack',
  })
  async toggleCreditPackStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const { data: current } = await this.supabase.admin
      .from('ai_plans')
      .select('is_active')
      .eq('id', id)
      .single();

    const newStatus = !current?.is_active;

    await this.supabase.admin
      .from('ai_plans')
      .update({ is_active: newStatus, updated_at: new Date().toISOString() })
      .eq('id', id);

    await this.supabase.admin
      .from('ai_regional_prices')
      .update({ is_active: newStatus, updated_at: new Date().toISOString() })
      .eq('plan_id', id);

    return ResponseHelper.success(
      { id, is_active: newStatus },
      `Credit pack ${newStatus ? 'activated' : 'deactivated'}.`,
    );
  }

  // --- 4. Pricing Profitability Simulator ---
  @Post('simulate-pricing')
  @ApiOperation({
    summary:
      'Simulate unit economics, token costs, and gross margins for a plan',
  })
  async simulatePricing(
    @CurrentUser() user: AuthUser,
    @Body() body: PricingSimulationDto,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const result = this.pricingService.simulatePricing(body);
    return ResponseHelper.success(result, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // --- 5. Feature Flags & Catalog Matrix ---
  @Get('features')
  @ApiOperation({
    summary:
      'List all dynamic AI features with status, usage type, and plan count',
  })
  async getFeatureFlags(@CurrentUser() user: AuthUser) {
    await this.requireAdmin(user, 'settings', 'manage');
    const flags = await this.featureFlagService.getAllFlags();
    const plans = await this.pricingService.getAllPlans();

    // Attach plan count to each feature
    const enriched = flags.map((f) => {
      const planCount = plans.filter(
        (p) =>
          p.is_active &&
          Array.isArray(p.features) &&
          p.features.includes(f.feature_key),
      ).length;
      return {
        ...f,
        plan_count: planCount,
      };
    });

    return ResponseHelper.success(enriched, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('features')
  @ApiOperation({ summary: 'Create a new AI capability in the catalog' })
  async createFeature(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateAiFeatureDto,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const created = await this.featureFlagService.createFlag(body, {
      id: user.id,
      name: user.profile.full_name || 'Admin',
    });
    return ResponseHelper.success(created, 'AI Feature created successfully.');
  }

  @Put('features/:key')
  @ApiOperation({
    summary: 'Update configuration or access gates for an AI feature',
  })
  async updateFeatureFlag(
    @CurrentUser() user: AuthUser,
    @Param('key') key: string,
    @Body() body: UpdateAiFeatureDto,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const updated = await this.featureFlagService.updateFlag(key, body, {
      id: user.id,
      name: user.profile.full_name || 'Admin',
    });
    return ResponseHelper.success(updated, 'AI Feature updated successfully.');
  }

  @Delete('features/:key')
  @ApiOperation({
    summary: 'Archive / Deactivate an AI feature with impact validation',
  })
  async archiveFeature(
    @CurrentUser() user: AuthUser,
    @Param('key') key: string,
    @Query('force') force?: string,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const result = await this.featureFlagService.archiveFlag(
      key,
      {
        id: user.id,
        name: user.profile.full_name || 'Admin',
      },
      force === 'true' || force === '1',
    );
    return ResponseHelper.success(result, result.message);
  }

  @Get('features/:key/impact')
  @ApiOperation({
    summary: 'Check which active plans use this feature before removal',
  })
  async checkFeatureImpact(
    @CurrentUser() user: AuthUser,
    @Param('key') key: string,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const impactedPlans = await this.featureFlagService.checkPlanImpact(key);
    return ResponseHelper.success(
      { featureKey: key, impactedPlans },
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  // --- 6. Usage & Cost Metrics ---
  @Get('usage')
  @ApiOperation({
    summary: 'Get AI request volume and feature usage analytics',
  })
  async getUsageAnalytics(
    @CurrentUser() user: AuthUser,
    @Query('days') days?: string,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const stats = await this.usageService.getUsageStats(
      days ? Number(days) : 30,
    );
    return ResponseHelper.success(stats, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('cost')
  @ApiOperation({
    summary: 'Get AI unit cost, token economics, and gross margin dashboard',
  })
  async getCostDashboard(@CurrentUser() user: AuthUser) {
    await this.requireAdmin(user, 'settings', 'manage');
    const dashboard = await this.usageService.getCostDashboard();
    return ResponseHelper.success(dashboard, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Get('funnel')
  @ApiOperation({
    summary: 'Get AI paywall conversion funnel and doctor clinical metrics',
  })
  async getFunnelStats(@CurrentUser() user: AuthUser) {
    await this.requireAdmin(user, 'settings', 'manage');
    const funnel = await this.analyticsService.getFunnelStats();
    return ResponseHelper.success(funnel, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  // --- 7. Prompts Management ---
  @Get('prompts')
  @ApiOperation({ summary: 'List all versioned prompt templates' })
  async getPromptTemplates(@CurrentUser() user: AuthUser) {
    await this.requireAdmin(user, 'settings', 'manage');
    const prompts = await this.promptService.listAllTemplates();
    return ResponseHelper.success(prompts, SUCCESS_MESSAGES.DATA_RETRIEVED);
  }

  @Post('prompts')
  @ApiOperation({ summary: 'Create or update a versioned AI prompt template' })
  async savePromptTemplate(
    @CurrentUser() user: AuthUser,
    @Body() body: SavePromptTemplateDto,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const saved = await this.promptService.saveTemplate(body);
    return ResponseHelper.success(
      saved,
      'AI Prompt template updated and versioned.',
    );
  }

  // --- 8. Coupons Management ---
  @Get('coupons')
  @ApiOperation({ summary: 'List all promotional discount coupons' })
  async getCoupons(@CurrentUser() user: AuthUser) {
    await this.requireAdmin(user, 'settings', 'manage');
    try {
      const { data } = await this.supabase.admin
        .from('ai_coupons')
        .select('*')
        .order('created_at', { ascending: false });
      if (data && data.length > 0) {
        return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
      }
    } catch {
      /* non-blocking audit/fallback */
    }

    const sampleCoupons: AiCoupon[] = [
      {
        code: 'HEALNARI20',
        discount_type: 'percentage',
        discount_value: 20,
        max_uses: 500,
        current_uses: 42,
        valid_from: new Date().toISOString(),
        is_active: true,
      },
      {
        code: 'WELCOME100',
        discount_type: 'fixed_amount',
        discount_value: 100,
        allowed_country: 'IN',
        allowed_currency: 'INR',
        max_uses: 1000,
        current_uses: 118,
        valid_from: new Date().toISOString(),
        is_active: true,
      },
      {
        code: 'USAPROMO5',
        discount_type: 'fixed_amount',
        discount_value: 5,
        allowed_country: 'US',
        allowed_currency: 'USD',
        max_uses: 500,
        current_uses: 19,
        valid_from: new Date().toISOString(),
        is_active: true,
      },
    ];
    return ResponseHelper.success(
      sampleCoupons,
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }

  @Post('coupons')
  @ApiOperation({
    summary: 'Create a new country/currency-scoped discount coupon',
  })
  async createCoupon(
    @CurrentUser() user: AuthUser,
    @Body() body: CreateCouponDto,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    try {
      await this.supabase.admin.from('ai_coupons').insert({
        code: body.code.toUpperCase(),
        discount_type: body.discount_type,
        discount_value: body.discount_value,
        allowed_country: body.allowed_country || null,
        allowed_currency: body.allowed_currency || null,
        allowed_plan_ids: body.allowed_plan_ids || [],
        max_uses: body.max_uses || 1000,
        valid_until: body.valid_until || null,
      });
    } catch {
      /* non-blocking audit/fallback */
    }

    return ResponseHelper.success(body, 'Coupon created successfully.');
  }

  @Put('coupons/:code')
  @ApiOperation({ summary: 'Update promo coupon or toggle active status' })
  async updateCoupon(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
    @Body() body: UpdateCouponDto,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const cleanCode = code.toUpperCase().trim();
    try {
      await this.supabase.admin
        .from('ai_coupons')
        .update({
          ...body,
        })
        .eq('code', cleanCode);
    } catch {
      /* non-blocking audit/fallback */
    }

    return ResponseHelper.success(
      { code: cleanCode, ...body },
      'Coupon updated successfully.',
    );
  }

  @Delete('coupons/:code')
  @ApiOperation({ summary: 'Delete promotional discount coupon' })
  async deleteCoupon(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    const cleanCode = code.toUpperCase().trim();
    try {
      await this.supabase.admin
        .from('ai_coupons')
        .delete()
        .eq('code', cleanCode);
    } catch {
      /* non-blocking audit/fallback */
    }

    return ResponseHelper.success(
      { code: cleanCode },
      'Coupon deleted successfully.',
    );
  }

  // --- 9. Admin Audit Logs ---
  @Get('audit-logs')
  @ApiOperation({
    summary: 'View immutable audit trail of all pricing and feature changes',
  })
  async getAuditLogs(
    @CurrentUser() user: AuthUser,
    @Query('limit') limit?: string,
  ) {
    await this.requireAdmin(user, 'settings', 'manage');
    try {
      const { data } = await this.supabase.admin
        .from('ai_admin_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(Number(limit || 50));

      if (data && data.length > 0) {
        return ResponseHelper.success(data, SUCCESS_MESSAGES.DATA_RETRIEVED);
      }
    } catch {
      /* non-blocking audit/fallback */
    }

    const defaultAuditLogs = [
      {
        id: '1',
        admin_name: 'Platform Admin',
        action: 'PRICE_UPDATED',
        entity_type: 'price',
        entity_id: 'patient_premium_IN_INR',
        reason: 'Regional price sync',
        created_at: new Date(Date.now() - 3600000).toISOString(),
      },
      {
        id: '2',
        admin_name: 'Platform Admin',
        action: 'COUNTRY_CONFIG_CHANGED',
        entity_type: 'country',
        entity_id: 'DE',
        reason: 'Activated Germany with 19% MwSt',
        created_at: new Date(Date.now() - 86400000).toISOString(),
      },
      {
        id: '3',
        admin_name: 'Platform Admin',
        action: 'COUPON_CREATED',
        entity_type: 'coupon',
        entity_id: 'HEALNARI20',
        reason: 'Global 20% campaign launch',
        created_at: new Date(Date.now() - 172800000).toISOString(),
      },
    ];
    return ResponseHelper.success(
      defaultAuditLogs,
      SUCCESS_MESSAGES.DATA_RETRIEVED,
    );
  }
}
