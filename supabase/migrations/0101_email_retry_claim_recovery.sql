-- Track email retry worker claims so a process crash cannot leave a message in
-- RETRYING forever. The dispatcher requeues claims older than its lease window.
alter table public.email_logs
  add column if not exists retry_started_at timestamptz;

create index if not exists idx_email_logs_stale_retry_claims
  on public.email_logs (retry_started_at)
  where status = 'RETRYING';
