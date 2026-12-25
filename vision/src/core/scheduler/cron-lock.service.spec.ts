import { CronLockService } from './cron-lock.service';
import { createSupabaseMock } from '@/test-utils/supabase-mock';

describe('CronLockService — Distributed PostgreSQL Advisory Locking', () => {
  let cronLockService: CronLockService;
  let supabaseMock: any;

  beforeEach(() => {
    const { supabase } = createSupabaseMock({});
    supabaseMock = supabase;
    // Mock RPC calls for durable cron leases
    supabaseMock.admin.rpc = jest.fn().mockImplementation((fnName: string) => {
      if (fnName === 'claim_cron_job_lease') {
        return Promise.resolve({ data: true, error: null });
      }
      if (fnName === 'release_cron_job_lease') {
        return Promise.resolve({ data: true, error: null });
      }
      if (fnName === 'renew_cron_job_lease') {
        return Promise.resolve({ data: true, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });

    cronLockService = new CronLockService(supabaseMock);
  });

  it('successfully acquires lock and executes task when lock is available', async () => {
    let taskExecuted = false;
    const result = await cronLockService.runWithLock('test_job', () => {
      taskExecuted = true;
      return Promise.resolve('done');
    });

    expect(result.executed).toBe(true);
    expect(taskExecuted).toBe(true);
    expect(supabaseMock.admin.rpc).toHaveBeenCalledWith(
      'claim_cron_job_lease',
      expect.objectContaining({
        p_job_name: 'test_job',
        p_lease_owner: expect.any(String),
        p_lease_seconds: 120,
      }),
    );
    expect(supabaseMock.admin.rpc).toHaveBeenCalledWith(
      'release_cron_job_lease',
      expect.objectContaining({
        p_job_name: 'test_job',
        p_lease_owner: expect.any(String),
      }),
    );
  });

  it('prevents overlapping local executions if same job is already running on this instance', async () => {
    let slowTaskFinish: () => void = () => {};
    const slowTask = new Promise<void>((resolve) => {
      slowTaskFinish = resolve;
    });

    // Launch first execution that takes time
    const firstRunPromise = cronLockService.runWithLock(
      'concurrent_job',
      async () => {
        await slowTask;
        return 'first_done';
      },
    );

    // Concurrently try running the same job name immediately
    const secondRunResult = await cronLockService.runWithLock(
      'concurrent_job',
      () => Promise.resolve('second_done'),
    );

    // Second run should be skipped due to local in-flight lock
    expect(secondRunResult.executed).toBe(false);

    // Complete the first run
    slowTaskFinish();
    await firstRunPromise;
  });

  it('skips execution if another instance owns the distributed lease', async () => {
    // Simulate remote node holding lock
    supabaseMock.admin.rpc = jest.fn().mockImplementation((fnName: string) => {
      if (fnName === 'claim_cron_job_lease') {
        return Promise.resolve({ data: false, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    });

    let taskExecuted = false;
    const result = await cronLockService.runWithLock('remote_held_job', () => {
      taskExecuted = true;
      return Promise.resolve();
    });

    expect(result.executed).toBe(false);
    expect(taskExecuted).toBe(false);
  });

  it('fails closed when the distributed lease RPC is unavailable', async () => {
    supabaseMock.admin.rpc = jest.fn().mockResolvedValue({
      data: null,
      error: { message: 'missing migration' },
    });

    const task = jest.fn().mockResolvedValue('must-not-run');
    const result = await cronLockService.runWithLock('lease_unavailable', task);

    expect(result.executed).toBe(false);
    expect(result.error?.message).toBe('missing migration');
    expect(task).not.toHaveBeenCalled();
  });

  it('reuses the manual execution lease for the job callback lock', async () => {
    const nestedTask = jest.fn().mockResolvedValue('completed');
    const result = await cronLockService.runManually('manual_job', async () => {
      const nested = await cronLockService.runWithLock(
        'manual_job',
        nestedTask,
      );
      expect(nested.executed).toBe(true);
      return nested.result;
    });

    expect(result.executed).toBe(true);
    expect(result.result).toBe('completed');
    expect(nestedTask).toHaveBeenCalledTimes(1);
    expect(
      supabaseMock.admin.rpc.mock.calls.filter(
        ([name]) => name === 'claim_cron_job_lease',
      ),
    ).toHaveLength(1);
  });

  it('releases lock and logs audit even when task throws an error', async () => {
    const errorTask = () =>
      Promise.reject(new Error('Test intentional failure'));

    const result = await cronLockService.runWithLock('failing_job', errorTask);

    expect(result.executed).toBe(true);
    expect(result.error).toBeDefined();
    expect(result.error?.message).toBe('Test intentional failure');

    // Released lock
    expect(supabaseMock.admin.rpc).toHaveBeenCalledWith(
      'release_cron_job_lease',
      expect.any(Object),
    );
  });

  it('clears localRunningJobs when distributed lease claim fails so subsequent runs succeed', async () => {
    supabaseMock.admin.rpc
      .mockResolvedValueOnce({ data: null, error: { message: 'RPC timeout' } })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: true, error: null });

    const task = jest.fn().mockResolvedValue('ok');

    const first = await cronLockService.runWithLock('flaky_lease_job', task);
    expect(first.executed).toBe(false);
    expect(task).not.toHaveBeenCalled();

    const second = await cronLockService.runWithLock('flaky_lease_job', task);
    expect(second.executed).toBe(true);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('clears localRunningJobs when distributed lease is held by another node', async () => {
    supabaseMock.admin.rpc
      .mockResolvedValueOnce({ data: false, error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: true, error: null });

    const task = jest.fn().mockResolvedValue('ok');

    const first = await cronLockService.runWithLock('busy_lease_job', task);
    expect(first.executed).toBe(false);
    expect(task).not.toHaveBeenCalled();

    const second = await cronLockService.runWithLock('busy_lease_job', task);
    expect(second.executed).toBe(true);
    expect(task).toHaveBeenCalledTimes(1);
  });
});
