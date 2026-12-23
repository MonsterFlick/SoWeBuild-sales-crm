-- SoWeBuild Sales CRM — Migration 002: Founder Role, Daily Target & Founder Tasks
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/dbqjvsgqsoifevmdzvtk/sql/new

-- 1. Expand role constraint to support 'founder' > 'admin' > 'employee'
alter table public.crm_users drop constraint if exists crm_users_role_check;
alter table public.crm_users
  add constraint crm_users_role_check check (role in ('founder', 'admin', 'employee'));

-- Promote Om Thakur to Founder
update public.crm_users
set role = 'founder', updated_at = now()
where lower(email) = 'omthakur@sowebuild.in';

-- 2. Founder-only Tasks table
create table if not exists public.crm_tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.crm_users(id) on delete cascade,
  title text not null,
  description text,
  due_at timestamptz not null,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'done', 'cancelled')),
  reminder_preset text not null default 'none' check (
    reminder_preset in ('none', 'at_time', '10m_before', '30m_before', '1h_before', '1d_before', 'custom')
  ),
  reminder_at timestamptz,
  reminder_sent_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_crm_tasks_owner_due on public.crm_tasks (owner_id, due_at asc);
create index if not exists idx_crm_tasks_status on public.crm_tasks (status);
create index if not exists idx_crm_tasks_pending_reminders
  on public.crm_tasks (reminder_at)
  where reminder_at is not null and reminder_sent_at is null and status not in ('done', 'cancelled');

-- 4. Subtasks checklist table
create table if not exists public.crm_task_subtasks (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.crm_tasks(id) on delete cascade,
  title text not null,
  is_done boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_crm_task_subtasks_task on public.crm_task_subtasks (task_id, position asc);

-- 5. Enable RLS and grant explicit service_role permissions (required for sb_secret_* keys)
alter table public.crm_tasks enable row level security;
alter table public.crm_task_subtasks enable row level security;

grant usage on schema public to service_role;
grant all privileges on table public.crm_tasks to service_role;
grant all privileges on table public.crm_task_subtasks to service_role;
grant all privileges on all sequences in schema public to service_role;
