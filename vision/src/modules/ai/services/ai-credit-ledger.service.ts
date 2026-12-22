import {
  Injectable,
  Logger,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';
import { SupabaseService } from '@/core/supabase/supabase.service';
import { AiCreditLedgerEntry } from '../interfaces/ai-globalization.interface';

@Injectable()
export class AiCreditLedgerService {
  private readonly logger = new Logger(AiCreditLedgerService.name);

  constructor(private readonly supabase: SupabaseService) {}

  /**
   * Gets current user credit balance and account totals
   */
  async getAccount(userId: string): Promise<{
    balance: number;
    lifetimeGranted: number;
    lifetimeConsumed: number;
  }> {
    try {
      const { data, error } = await this.supabase.admin
        .from('ai_credit_accounts')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) throw error;
      if (data) {
        return {
          balance: data.balance,
          lifetimeGranted: data.lifetime_granted,
          lifetimeConsumed: data.lifetime_consumed,
        };
      }
      return { balance: 5, lifetimeGranted: 5, lifetimeConsumed: 0 };
    } catch (err: any) {
      this.logger.error(
        `Failed to read AI credit account for ${userId}: ${err?.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to verify AI credit balance. Please retry.',
      );
    }
  }

  /**
   * Grants credits to user account (Subscription activation, pack purchase, bonus)
   */
  async grantCredits(
    userId: string,
    amount: number,
    reason: string,
    referenceId?: string,
    entryType: 'GRANT' | 'BONUS' | 'REFUND' = 'GRANT',
    metadata?: Record<string, any>,
  ): Promise<{ balance: number }> {
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new BadRequestException(
        'Credit grant amount must be a positive integer.',
      );
    }
    try {
      const { data, error } = await this.supabase.admin.rpc(
        'apply_ai_credit_delta',
        {
          p_user_id: userId,
          p_amount: amount,
          p_entry_type: entryType,
          p_feature: null,
          p_reference_id: referenceId || null,
          p_reason: reason,
          p_metadata: metadata || {},
        },
      );
      if (error || !data?.success)
        throw error || new Error('Credit grant rejected');
      return { balance: data.balance };
    } catch (err: any) {
      this.logger.error(
        `AI credit grant failed for ${userId}: ${err?.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to apply AI credits. Please retry.',
      );
    }
  }

  /**
   * Consumes credits from user account for an AI invocation
   */
  async consumeCredits(
    userId: string,
    amount = 1,
    featureKey: string,
    referenceId?: string,
    metadata?: Record<string, any>,
  ): Promise<{ balance: number; success: boolean }> {
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new BadRequestException(
        'Credit consumption amount must be a positive integer.',
      );
    }
    try {
      const { data, error } = await this.supabase.admin.rpc(
        'apply_ai_credit_delta',
        {
          p_user_id: userId,
          p_amount: -amount,
          p_entry_type: 'CONSUME',
          p_feature: featureKey,
          p_reference_id: referenceId || null,
          p_reason: `AI Invocation: ${featureKey}`,
          p_metadata: metadata || {},
        },
      );
      if (error) throw error;
      return {
        balance: Number(data?.balance || 0),
        success: Boolean(data?.success),
      };
    } catch (err: any) {
      this.logger.error(
        `AI credit consumption failed for ${userId}: ${err?.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to verify or consume AI credits. Please retry.',
      );
    }
  }

  /**
   * Fetches auditable ledger history for user or admin
   */
  async getLedgerHistory(
    userId: string,
    limit = 50,
  ): Promise<AiCreditLedgerEntry[]> {
    try {
      const { data, error } = await this.supabase.admin
        .from('ai_credit_ledger')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) throw error;
      if (data) {
        return data as AiCreditLedgerEntry[];
      }
    } catch (err: any) {
      this.logger.error(
        `Failed to read AI credit ledger for ${userId}: ${err?.message}`,
      );
      throw new InternalServerErrorException(
        'Unable to load AI credit history. Please retry.',
      );
    }
    return [];
  }
}
