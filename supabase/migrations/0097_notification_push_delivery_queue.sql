-- Durable, privacy-safe delivery state for Web Push. Payloads are already
-- sanitized by NotificationsService before they enter this table.
do $$
begin
  if exists (
    select 1
    from public.push_subscriptions
    group by endpoint
    having count(*) > 1
  ) then
    raise exception 'Duplicate push endpoints exist. Reconcile device ownership before applying migration 0097.';
  end if;
end;
$$;

-- A browser endpoint belongs to one account at a time. This prevents a shared
-- browser profile from receiving notifications for a previously signed-in user.
create unique index if not exists uq_push_subscriptions_endpoint
  on public.push_subscriptions (endpoint);

create table if not exists public.notification_push_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  subscription_id uuid references public.push_subscriptions(id) on delete set null,
  payload jsonb not null,
  status text not null default 'queued'
    check (status in ('queued', 'delivered', 'failed', 'expired')),
  attempt_count smallint not null default 0 check (attempt_count >= 0),
  max_attempts smallint not null default 5 check (max_attempts > 0),
  next_attempt_at timestamptz not null default now(),
  last_error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivered_at timestamptz,
  unique (notification_id, subscription_id)
);

create index if not exists notification_push_deliveries_retry_idx
  on public.notification_push_deliveries (next_attempt_at, created_at)
  where status = 'queued';

create index if not exists notification_push_deliveries_user_idx
  on public.notification_push_deliveries (user_id, created_at desc);

alter table public.notification_push_deliveries enable row level security;

-- Delivery payloads contain routing identifiers and privacy-safe copy. Keep
-- them server-only; no authenticated client policy is granted.
revoke all on public.notification_push_deliveries from anon, authenticated;
grant all on public.notification_push_deliveries to service_role;
