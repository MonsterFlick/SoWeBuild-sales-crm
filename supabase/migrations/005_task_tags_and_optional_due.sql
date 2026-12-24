-- SoWeBuild Sales CRM — Migration 005: Task Tags & Optional Date/Time
-- Run this in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/dbqjvsgqsoifevmdzvtk/sql/new

alter table public.crm_tasks
  add column if not exists tags text[] not null default '{}',
  alter column due_at drop not null;

create index if not exists idx_crm_tasks_tags
  on public.crm_tasks using gin (tags);
