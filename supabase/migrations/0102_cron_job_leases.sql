-- Durable distributed cron coordination for pooled PostgREST connections.
-- Expired leases can be reclaimed after a worker crash; active leases renew.
create table if not exists public.cron_job_leases (
  job_name text primary key,
  lease_owner uuid not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.cron_job_leases enable row level security;
revoke all on public.cron_job_leases from anon, authenticated;
grant all on public.cron_job_leases to service_role;

create or replace function public.claim_cron_job_lease(
  p_job_name text,
  p_lease_owner uuid,
  p_lease_seconds integer default 120
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed boolean := false;
begin
  if p_job_name is null or length(trim(p_job_name)) = 0
     or p_lease_seconds < 30 or p_lease_seconds > 3600 then
    raise exception 'Invalid cron lease arguments';
  end if;

  insert into public.cron_job_leases (job_name, lease_owner, expires_at, updated_at)
  values (p_job_name, p_lease_owner, now() + make_interval(secs => p_lease_seconds), now())
  on conflict (job_name) do update
    set lease_owner = excluded.lease_owner,
        expires_at = excluded.expires_at,
        updated_at = now()
    where public.cron_job_leases.expires_at <= now()
  returning true into claimed;

  return coalesce(claimed, false);
end;
$$;

create or replace function public.renew_cron_job_lease(
  p_job_name text,
  p_lease_owner uuid,
  p_lease_seconds integer default 120
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_lease_seconds < 30 or p_lease_seconds > 3600 then
    raise exception 'Invalid cron lease duration';
  end if;

  update public.cron_job_leases
  set expires_at = now() + make_interval(secs => p_lease_seconds),
      updated_at = now()
  where job_name = p_job_name
    and lease_owner = p_lease_owner
    and expires_at > now();
  return found;
end;
$$;

create or replace function public.release_cron_job_lease(
  p_job_name text,
  p_lease_owner uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.cron_job_leases
  where job_name = p_job_name and lease_owner = p_lease_owner;
  return found;
end;
$$;

revoke all on function public.claim_cron_job_lease(text, uuid, integer) from public, anon, authenticated;
revoke all on function public.renew_cron_job_lease(text, uuid, integer) from public, anon, authenticated;
revoke all on function public.release_cron_job_lease(text, uuid) from public, anon, authenticated;
grant execute on function public.claim_cron_job_lease(text, uuid, integer) to service_role;
grant execute on function public.renew_cron_job_lease(text, uuid, integer) to service_role;
grant execute on function public.release_cron_job_lease(text, uuid) to service_role;
