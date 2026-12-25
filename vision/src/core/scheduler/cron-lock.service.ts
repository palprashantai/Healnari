import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '@/core/supabase/supabase.service';

export interface RunWithLockResult<T = any> {
  executed: boolean;
  result?: T;
  durationMs?: number;
  error?: Error;
}

@Injectable()
export class CronLockService {
  private readonly logger = new Logger(CronLockService.name);
  private readonly localRunningJobs = new Set<string>();
  private readonly leaseSeconds = 120;
  private readonly renewalIntervalMs = 30_000;
  private readonly manualExecution = new AsyncLocalStorage<string>();

  constructor(private readonly supabase: SupabaseService) {}

  /**
   * Uses a durable, expiring database lease. Session advisory locks are not a
   * safe fit for HTTP RPC pools because acquire and release can use different
   * PostgreSQL sessions.
   */
  async runWithLock<T = any>(
    jobName: string,
    jobFn: () => Promise<T>,
    _options: {
      category?: string;
      displayName?: string;
    } = {},
  ): Promise<RunWithLockResult<T>> {
    if (this.manualExecution.getStore() === jobName) {
      try {
        return { executed: true, result: await jobFn() };
      } catch (error: any) {
        throw error;
      }
    }

    if (this.localRunningJobs.has(jobName)) {
      this.logger.warn(
        `[${jobName}] Skipped: Previous local execution is still in progress.`,
      );
      return { executed: false };
    }

    this.localRunningJobs.add(jobName);
    const leaseOwner = randomUUID();
    let leaseAcquired = false;
    let leaseLost = false;
    let renewalInFlight = false;
    let renewalTimer: NodeJS.Timeout | undefined;

    try {
      try {
        const { data, error } = await this.supabase.admin.rpc(
          'claim_cron_job_lease',
          {
            p_job_name: jobName,
            p_lease_owner: leaseOwner,
            p_lease_seconds: this.leaseSeconds,
          },
        );

        if (error) {
          this.logger.error(
            `[${jobName}] Could not claim distributed lease: ${error.message}`,
          );
          return { executed: false, error: new Error(error.message) };
        }
        if (data !== true) {
          this.logger.debug(
            `[${jobName}] Skipped: Distributed lease is held by another cluster instance.`,
          );
          return { executed: false };
        }
        leaseAcquired = true;
      } catch (err: any) {
        this.logger.error(
          `[${jobName}] Distributed lease unavailable; refusing unsafe local-only execution: ${err?.message}`,
        );
        return { executed: false, error: err };
      }

      const startTime = Date.now();
      this.logger.log(`[${jobName}] Started execution...`);
      renewalTimer = setInterval(async () => {
        if (renewalInFlight || !leaseAcquired) return;
        renewalInFlight = true;
        try {
          const { data, error } = await this.supabase.admin.rpc(
            'renew_cron_job_lease',
            {
              p_job_name: jobName,
              p_lease_owner: leaseOwner,
              p_lease_seconds: this.leaseSeconds,
            },
          );
          if (error || data !== true) {
            leaseLost = true;
            this.logger.error(
              `[${jobName}] Distributed lease renewal failed${error?.message ? `: ${error.message}` : '.'}`,
            );
          }
        } catch (err: any) {
          leaseLost = true;
          this.logger.error(
            `[${jobName}] Distributed lease renewal failed: ${err?.message}`,
          );
        } finally {
          renewalInFlight = false;
        }
      }, this.renewalIntervalMs);
      renewalTimer.unref?.();

      const result = await jobFn();
      const durationMs = Date.now() - startTime;
      if (leaseLost) {
        const error = new Error(
          'Distributed cron lease was lost during execution.',
        );
        this.logExecution({
          job_name: jobName,
          status: 'FAILED',
          triggered_by: 'SCHEDULE',
          duration_ms: durationMs,
          error_message: error.message,
        }).catch(() => {});
        return { executed: true, error, durationMs };
      }

      this.logger.log(
        `[${jobName}] Completed successfully in ${durationMs}ms.`,
      );
      this.logExecution({
        job_name: jobName,
        status: 'SUCCESS',
        triggered_by: 'SCHEDULE',
        duration_ms: durationMs,
        items_processed:
          typeof result === 'number'
            ? result
            : Array.isArray(result)
              ? result.length
              : undefined,
      }).catch(() => {});
      this.updateLastRunAt(jobName).catch(() => {});
      return { executed: true, result, durationMs };
    } catch (err: any) {
      const durationMs = 0;
      this.logger.error(
        `[${jobName}] Failed: ${err?.message}`,
        err?.stack,
      );
      this.logExecution({
        job_name: jobName,
        status: 'FAILED',
        triggered_by: 'SCHEDULE',
        duration_ms: durationMs,
        error_message: err?.message || 'Unknown execution error',
      }).catch(() => {});
      return { executed: true, error: err, durationMs };
    } finally {
      if (renewalTimer) clearInterval(renewalTimer);
      this.localRunningJobs.delete(jobName);
      if (leaseAcquired) {
        try {
          const { error } = await this.supabase.admin.rpc(
            'release_cron_job_lease',
            { p_job_name: jobName, p_lease_owner: leaseOwner },
          );
          if (error) {
            this.logger.error(
              `[${jobName}] Failed to release distributed lease: ${error.message}`,
            );
          }
        } catch (err: any) {
          this.logger.error(
            `[${jobName}] Failed to release distributed lease: ${err?.message}`,
          );
        }
      }
    }
  }

  /** Run a scheduler callback under its normal distributed lease. Any nested
   * executeLocked call for the same job inherits that lease instead of
   * deadlocking against itself. */
  runManually<T = any>(jobName: string, jobFn: () => Promise<T>) {
    return this.runWithLock(jobName, () =>
      this.manualExecution.run(jobName, jobFn),
    );
  }

  private async logExecution(log: {
    job_name: string;
    status: 'SUCCESS' | 'FAILED';
    triggered_by: 'SCHEDULE' | 'MANUAL_ADMIN';
    duration_ms?: number;
    items_processed?: number;
    error_message?: string;
    details?: any;
  }) {
    try {
      await this.supabase.admin.from('cron_execution_logs').insert({
        job_name: log.job_name,
        status: log.status,
        triggered_by: log.triggered_by,
        duration_ms: log.duration_ms || 0,
        items_processed: log.items_processed || 0,
        error_message: log.error_message || null,
        details: log.details || {},
        created_at: new Date().toISOString(),
      });
    } catch {
      this.logger.warn(`[${log.job_name}] Could not persist execution log.`);
    }
  }

  private async updateLastRunAt(name: string) {
    try {
      await this.supabase.admin
        .from('cron_configurations')
        .update({ last_run_at: new Date().toISOString() })
        .eq('name', name);
    } catch {
      this.logger.warn(`[${name}] Could not persist last-run timestamp.`);
    }
  }
}
