-- Telegram identity mapping. Only the trusted Edge Function (service role) may access this table.
create table if not exists public.telegram_accounts (
  telegram_user_id text primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  username text,
  first_name text not null default '',
  last_name text not null default '',
  photo_url text,
  telegram_auth_date timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.telegram_accounts enable row level security;
revoke all on table public.telegram_accounts from anon, authenticated;
-- Deliberately create no client-facing policies. Edge Functions use service_role.
