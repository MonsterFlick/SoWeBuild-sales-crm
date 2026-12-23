-- SoWeBuild Sales CRM — Migration 004: Recurring Founder Tasks
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/dbqjvsgqsoifevmdzvtk/sql/new

alter table public.crm_tasks
  add column if not exists recurrence_type text not null default 'none'
    check (recurrence_type in ('none', 'daily', 'weekly')),
  add column if not exists recurrence_days integer[] not null default '{}',
  add column if not exists recurrence_parent_id uuid references public.crm_tasks(id) on delete set null;

create index if not exists idx_crm_tasks_recurrence
  on public.crm_tasks (owner_id, recurrence_type)
  where recurrence_type <> 'none';
