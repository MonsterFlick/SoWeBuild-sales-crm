-- SoWeBuild Sales CRM (sales.sowebuild.in)
-- Run this migration in the Supabase SQL Editor.
-- Also create a PRIVATE storage bucket named: kyc-documents

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. USERS & SESSIONS (Custom PBKDF2-SHA256 Auth with Instant Revocation)
-- =============================================================================
create table if not exists public.crm_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  username text not null unique,
  password_hash text not null,
  role text not null default 'employee' check (role in ('admin', 'employee')),
  is_active boolean not null default true,
  full_name text not null,
  phone text,
  aadhaar_front_path text,
  aadhaar_back_path text,
  profile_locked boolean not null default false,
  profile_locked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_crm_users_role_active on public.crm_users (role, is_active);

create table if not exists public.crm_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.crm_users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_crm_sessions_user on public.crm_sessions (user_id);
create index if not exists idx_crm_sessions_expires on public.crm_sessions (expires_at);

-- =============================================================================
-- 2. VERTICALS (Seeded from spec.md with priority rates)
-- =============================================================================
create table if not exists public.crm_verticals (
  id serial primary key,
  slug text not null unique,
  name text not null,
  rate integer not null check (rate between 1 and 10),
  keywords text[] not null default '{}',
  created_at timestamptz not null default now()
);

insert into public.crm_verticals (slug, name, rate, keywords) values
  ('real-estate', 'Real Estate', 10, array['real estate', 'property', 'builder', 'developer', 'broker', 'realtor', 'housing', 'apartment', 'villa', 'flat']),
  ('clinics-hospitals', 'Clinics & Hospitals', 8, array['clinic', 'hospital', 'doctor', 'dental', 'dentist', 'medical', 'healthcare', 'diagnostic', 'pathology', 'nursing', 'ortho', 'derma', 'eye', 'pediatric']),
  ('restaurants-cafes', 'Restaurants & Cafes', 8, array['restaurant', 'cafe', 'coffee', 'bakery', 'bistro', 'diner', 'food', 'bar', 'lounge', 'kitchen', 'sweet', 'catering']),
  ('hotels-resorts', 'Hotels & Resorts', 8, array['hotel', 'resort', 'lodge', 'inn', 'hostel', 'homestay', 'villa stay', 'banquet', 'hospitality']),
  ('coaching-institutes', 'Coaching Classes & Institutes', 7, array['coaching', 'institute', 'academy', 'classes', 'tuition', 'training', 'school', 'college', 'education', 'neet', 'jee', 'upsc', 'spoken english']),
  ('interior-designers', 'Interior Designers', 7, array['interior', 'architect', 'design studio', 'modular kitchen', 'furniture', 'home decor', 'renovation']),
  ('manufacturers-factories', 'Manufacturers & Factories', 7, array['manufacturer', 'factory', 'industrial', 'machinery', 'engineering', 'fabrication', 'supplier', 'exporter', 'textile', 'packaging', 'chemical']),
  ('ca-accounting', 'CA & Accounting Firms', 7, array['chartered accountant', 'ca ', 'accounting', 'tax', 'gst', 'audit', 'finance', 'bookkeeping', 'wealth']),
  ('lawyers-law-firms', 'Lawyers & Law Firms', 7, array['lawyer', 'advocate', 'law firm', 'legal', 'attorney', 'notary', 'litigation']),
  ('salons-spas', 'Salons & Spas', 6, array['salon', 'saloon', 'spa', 'beauty', 'parlour', 'parlor', 'hair', 'nail', 'makeup', 'grooming', 'wellness', 'massage']),
  ('gyms-fitness', 'Gyms & Fitness Centres', 6, array['gym', 'fitness', 'yoga', 'crossfit', 'pilates', 'zumba', 'health club', 'workout', 'trainer'])
on conflict (slug) do update set
  name = excluded.name,
  rate = excluded.rate,
  keywords = excluded.keywords;

-- =============================================================================
-- 3. LEADS (Master pool with deduplication on place_id and phone_normalized)
-- =============================================================================
create table if not exists public.crm_leads (
  id uuid primary key default gen_random_uuid(),
  place_id text unique,
  phone_raw text not null,
  phone_normalized text not null unique,
  name text not null,
  description text,
  rating numeric(2,1),
  reviews integer default 0,
  website text,
  has_website boolean not null default false,
  main_category text,
  categories text,
  address text,
  city text not null default 'Unknown',
  vertical_id integer references public.crm_verticals(id) on delete set null,
  workday_timing text,
  is_temporarily_closed boolean not null default false,
  is_spending_on_ads boolean not null default false,
  maps_link text,
  status text not null default 'available' check (
    status in (
      'available',
      'positive',
      'callback',
      'cooldown_no_resp',
      'cooldown_busy',
      'unreachable_archived',
      'negative',
      'wrong_number',
      'do_not_call'
    )
  ),
  retry_count integer not null default 0,
  available_after timestamptz,
  locked_by uuid references public.crm_users(id) on delete set null,
  locked_at timestamptz,
  last_called_at timestamptz,
  last_remark text,
  callback_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_crm_leads_pool on public.crm_leads (status, available_after, vertical_id, city, has_website);
create index if not exists idx_crm_leads_locked_by on public.crm_leads (locked_by) where locked_by is not null;
create index if not exists idx_crm_leads_city on public.crm_leads (city);
create index if not exists idx_crm_leads_vertical on public.crm_leads (vertical_id);
create index if not exists idx_crm_leads_phone on public.crm_leads (phone_normalized);

-- =============================================================================
-- 4. PERSONAL 100-LEAD BATCH & DAILY REFRESH QUOTA (IST)
-- =============================================================================
create table if not exists public.crm_user_batches (
  user_id uuid not null references public.crm_users(id) on delete cascade,
  lead_id uuid not null references public.crm_leads(id) on delete cascade,
  position integer not null default 0,
  assigned_at timestamptz not null default now(),
  primary key (user_id, lead_id)
);

create index if not exists idx_crm_user_batches_user_pos on public.crm_user_batches (user_id, position);

create table if not exists public.crm_refresh_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.crm_users(id) on delete cascade,
  ist_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  filters jsonb not null default '{}'::jsonb,
  loaded_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_crm_refresh_logs_user_date on public.crm_refresh_logs (user_id, ist_date);

-- =============================================================================
-- 5. CALL AUDIT LOG (Immutable record of every claim & disposition)
-- =============================================================================
create table if not exists public.crm_call_logs (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.crm_leads(id) on delete cascade,
  user_id uuid not null references public.crm_users(id) on delete cascade,
  action text not null check (action in ('claim', 'status_update', 'release')),
  status_after text,
  remark text,
  callback_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_crm_call_logs_user_time on public.crm_call_logs (user_id, created_at desc);
create index if not exists idx_crm_call_logs_lead on public.crm_call_logs (lead_id, created_at desc);
create index if not exists idx_crm_call_logs_status on public.crm_call_logs (status_after, created_at desc);

-- =============================================================================
-- 6. POSITIVE DEALS PIPELINE & FOLLOW-UP NOTES
-- =============================================================================
create table if not exists public.crm_deals (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null unique references public.crm_leads(id) on delete cascade,
  owner_id uuid not null references public.crm_users(id) on delete restrict,
  stage text not null default 'new_positive' check (
    stage in (
      'new_positive',
      'follow_up',
      'proposal_sent',
      'negotiation',
      'pending_approval',
      'won',
      'lost'
    )
  ),
  service_package text,
  quoted_amount numeric(12,2),
  advance_amount numeric(12,2),
  next_followup_at timestamptz,
  approved_by uuid references public.crm_users(id) on delete set null,
  approved_at timestamptz,
  admin_note text,
  lost_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_crm_deals_owner_stage on public.crm_deals (owner_id, stage);
create index if not exists idx_crm_deals_stage on public.crm_deals (stage);
create index if not exists idx_crm_deals_followup on public.crm_deals (next_followup_at) where stage not in ('won', 'lost');

create table if not exists public.crm_deal_notes (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.crm_deals(id) on delete cascade,
  author_id uuid not null references public.crm_users(id) on delete cascade,
  note text not null,
  note_type text not null default 'note' check (note_type in ('note', 'stage_change', 'admin_review')),
  created_at timestamptz not null default now()
);

create index if not exists idx_crm_deal_notes_deal on public.crm_deal_notes (deal_id, created_at desc);

-- =============================================================================
-- 7. SETTINGS & IMPORT LOGS
-- =============================================================================
create table if not exists public.crm_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.crm_settings (key, value) values
  ('require_kyc_before_calling', 'false'::jsonb),
  ('whatsapp_templates', '[
    {
      "id": "no_website_intro",
      "label": "No Website Pitch",
      "body": "Hi {{name}} team, this is {{caller}} from SoWeBuild (sowebuild.in). We noticed your business has great reviews in {{city}} but no website yet. We build fast, modern websites that help convert Google visitors into calls & bookings. Can I share a quick sample tailored for you?"
    },
    {
      "id": "redesign_intro",
      "label": "Website Upgrade Pitch",
      "body": "Hi {{name}} team, this is {{caller}} from SoWeBuild (sowebuild.in). We saw your listing in {{city}} and wanted to share a few ideas to modernize your website and boost direct enquiries. Would you be open to a quick 5-minute call?"
    },
    {
      "id": "followup_demo",
      "label": "Follow-up & Proposal",
      "body": "Hi {{name}} team, following up on our call from SoWeBuild. Happy to share our portfolio and a clear website quote for your business. Let us know a good time to connect!"
    }
  ]'::jsonb)
on conflict (key) do nothing;

create table if not exists public.crm_import_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.crm_users(id) on delete set null,
  filename text not null,
  total_rows integer not null default 0,
  inserted_count integer not null default 0,
  updated_count integer not null default 0,
  skipped_count integer not null default 0,
  invalid_count integer not null default 0,
  created_at timestamptz not null default now()
);

-- =============================================================================
-- 8. ATOMIC RPC: CLAIM LEAD ("Call Now")
-- =============================================================================
create or replace function public.claim_lead(p_lead_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_lead public.crm_leads%rowtype;
begin
  select * into v_lead
  from public.crm_leads
  where id = p_lead_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Lead not found', 'status', 404);
  end if;

  -- Already locked by someone else
  if v_lead.locked_by is not null and v_lead.locked_by <> p_user_id then
    return jsonb_build_object('ok', false, 'error', 'This lead is currently assigned to another caller', 'status', 409);
  end if;

  -- Check eligibility if not already locked by this user
  if v_lead.locked_by is null then
    if v_lead.status in ('available') then
      -- eligible
    elsif v_lead.status in ('cooldown_no_resp', 'cooldown_busy') and (v_lead.available_after is null or v_lead.available_after <= now()) then
      -- cooldown expired, eligible
    elsif v_lead.status = 'callback' and exists (
      select 1 from public.crm_call_logs
      where lead_id = p_lead_id and user_id = p_user_id and status_after = 'callback'
    ) then
      -- caller's own callback
    else
      return jsonb_build_object('ok', false, 'error', 'Lead is no longer available to call', 'status', 409);
    end if;
  end if;

  update public.crm_leads
  set locked_by = p_user_id,
      locked_at = coalesce(locked_at, now()),
      updated_at = now()
  where id = p_lead_id;

  -- Log claim only on first lock transition
  if v_lead.locked_by is null then
    insert into public.crm_call_logs (lead_id, user_id, action, status_after, remark)
    values (p_lead_id, p_user_id, 'claim', 'locked', 'Caller clicked Call Now');
  end if;

  return jsonb_build_object(
    'ok', true,
    'lead', jsonb_build_object(
      'id', v_lead.id,
      'name', v_lead.name,
      'phone_raw', v_lead.phone_raw,
      'phone_normalized', v_lead.phone_normalized,
      'city', v_lead.city,
      'has_website', v_lead.has_website,
      'website', v_lead.website,
      'maps_link', v_lead.maps_link
    )
  );
end;
$$;

-- =============================================================================
-- 9. LOCK DOWN TABLES WITH RLS (Access strictly via server-side service role)
-- =============================================================================
alter table public.crm_users enable row level security;
alter table public.crm_sessions enable row level security;
alter table public.crm_verticals enable row level security;
alter table public.crm_leads enable row level security;
alter table public.crm_user_batches enable row level security;
alter table public.crm_refresh_logs enable row level security;
alter table public.crm_call_logs enable row level security;
alter table public.crm_deals enable row level security;
alter table public.crm_deal_notes enable row level security;
alter table public.crm_settings enable row level security;
alter table public.crm_import_logs enable row level security;

-- Grant explicit access to service_role (required for new sb_secret_* keys)
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
