-- SoWeBuild Sales CRM — Migration 003: Multi-Machine Checkpointed Lead Scraper
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/dbqjvsgqsoifevmdzvtk/sql/new

-- 1. Shared Scrape Job Checkpoints (prevents duplicate scraping across multiple PCs)
create table if not exists public.crm_scrape_jobs (
  id uuid primary key default gen_random_uuid(),
  query text not null unique,
  city text not null,
  vertical_slug text not null,
  vertical_rate integer not null default 5,
  keyword text not null,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed', 'failed')),
  machine_id text,
  fetched_count integer not null default 0,
  inserted_count integer not null default 0,
  skipped_count integer not null default 0,
  invalid_count integer not null default 0,
  attempts integer not null default 0,
  error_message text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_crm_scrape_jobs_pick
  on public.crm_scrape_jobs (status, vertical_rate desc, city asc, created_at asc);

-- 2. Atomic Claim RPC (FOR UPDATE SKIP LOCKED guarantees 2 machines never grab the same job)
create or replace function public.claim_next_scrape_job(
  p_machine_id text,
  p_city text default null,
  p_vertical_slug text default null,
  p_stale_minutes integer default 30
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_job public.crm_scrape_jobs%rowtype;
begin
  select * into v_job
  from public.crm_scrape_jobs
  where (
    status = 'pending'
    or (
      status = 'in_progress'
      and started_at < now() - make_interval(mins => p_stale_minutes)
    )
  )
    and (p_city is null or lower(city) = lower(p_city))
    and (p_vertical_slug is null or vertical_slug = p_vertical_slug)
  order by vertical_rate desc, city asc, created_at asc
  limit 1
  for update skip locked;

  if not found then
    return jsonb_build_object('ok', false, 'job', null);
  end if;

  update public.crm_scrape_jobs
  set status = 'in_progress',
      machine_id = p_machine_id,
      attempts = attempts + 1,
      started_at = now(),
      error_message = null,
      updated_at = now()
  where id = v_job.id
  returning * into v_job;

  return jsonb_build_object('ok', true, 'job', to_jsonb(v_job));
end;
$$;

-- 3. RLS + explicit service_role grants (required for sb_secret_* keys)
alter table public.crm_scrape_jobs enable row level security;

grant usage on schema public to service_role;
grant all privileges on table public.crm_scrape_jobs to service_role;
grant execute on function public.claim_next_scrape_job(text, text, text, integer) to service_role;
