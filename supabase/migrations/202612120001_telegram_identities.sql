-- Telegram identity mapping for the secure Telegram Mini App login.
-- Run once in Supabase SQL Editor after reviewing this migration.
create table if not exists public.telegram_identities (
  telegram_id bigint primary key,
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  telegram_username text,
  first_name text not null default '',
  last_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.telegram_identities enable row level security;
revoke all on public.telegram_identities from anon, authenticated;
