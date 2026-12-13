-- Unified administration and moderation foundation.
-- Run after the existing base schema and migrations.

alter table public.custom_tests
  add column if not exists moderation_status text not null default 'active'
    check (moderation_status in ('active','hidden','removed')),
  add column if not exists moderation_reason text not null default '',
  add column if not exists moderated_by uuid references auth.users(id) on delete set null,
  add column if not exists moderated_at timestamptz;

create index if not exists custom_tests_moderation_status_idx
  on public.custom_tests(moderation_status, updated_at desc);

create table if not exists public.moderation_cases (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  target_type text not null check (target_type in ('user','test')),
  target_id uuid not null,
  reason text not null check (char_length(trim(reason)) between 3 and 120),
  details text not null default '' check (char_length(details) <= 2000),
  status text not null default 'pending'
    check (status in ('pending','reviewing','resolved','dismissed')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  resolution_note text not null default '' check (char_length(resolution_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists moderation_cases_status_created_idx
  on public.moderation_cases(status, created_at desc);
create index if not exists moderation_cases_target_idx
  on public.moderation_cases(target_type, target_id, created_at desc);
create index if not exists moderation_audit_created_idx
  on public.moderation_audit(created_at desc);

alter table public.moderation_cases enable row level security;
revoke all on public.moderation_cases from anon, authenticated;
revoke insert, update, delete on public.moderation_audit from anon, authenticated;

-- The browser cannot directly alter moderation state or read the full user directory.
-- All such operations are routed through the moderation-admin Edge Function.

-- Keep the existing permission catalogue explicit and idempotent.
insert into public.role_permissions(role, permission) values
  ('moderator','profile.read_all'),
  ('moderator','profile.suspend'),
  ('moderator','test.moderate'),
  ('moderator','attempt.read_all'),
  ('moderator','audit.read')
on conflict (role, permission) do nothing;

-- Trusted Edge Functions use the service_role JWT and are the only callers allowed
-- to change account status after the browser-facing table privileges are revoked.
create or replace function public.guard_profile_status()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status is distinct from old.status
     and coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and not public.has_permission('profile.suspend') then
    raise exception 'Insufficient permission to change profile status';
  end if;
  return new;
end;
$$;

-- A moderated test must never be delivered to students, even if an old client
-- or another server path accidentally attempts to publish it again.
create or replace function public.get_published_test(p_share_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', t.id,
    'title', t.title,
    'description', t.description,
    'time_limit_seconds', t.time_limit_seconds,
    'questions', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'prompt', q.value->'prompt',
          'options', q.value->'options'
        ) order by q.ordinality
      )
      from jsonb_array_elements(t.questions) with ordinality as q(value, ordinality)
    ), '[]'::jsonb)
  )
  from public.custom_tests t
  where t.share_token = p_share_token
    and t.is_published = true
    and t.moderation_status = 'active'
    and ((auth.uid() is null and t.allow_guest = true)
      or (auth.uid() is not null and t.allow_account = true));
$$;
revoke all on function public.get_published_test(text) from public;
grant execute on function public.get_published_test(text) to anon, authenticated;
