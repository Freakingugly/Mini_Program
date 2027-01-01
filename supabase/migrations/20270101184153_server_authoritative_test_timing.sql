-- Server-issued test sessions prevent clients from forging elapsed time.
create table if not exists public.test_attempt_sessions (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.custom_tests(id) on delete cascade,
  student_user_id uuid references auth.users(id) on delete set null,
  guest_name text,
  guest_group text,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now(),
  constraint test_attempt_sessions_identity_check check (
    (student_user_id is not null and guest_name is null)
    or (student_user_id is null and nullif(btrim(guest_name),'') is not null)
  ),
  constraint test_attempt_sessions_guest_fields_check check (
    (guest_name is null or char_length(guest_name) <= 120)
    and (guest_group is null or char_length(guest_group) <= 120)
  )
);

create index if not exists test_attempt_sessions_test_started_idx
  on public.test_attempt_sessions(test_id, started_at desc);

alter table public.test_attempt_sessions enable row level security;
revoke all privileges on table public.test_attempt_sessions from public, anon, authenticated;
grant all privileges on table public.test_attempt_sessions to service_role;

alter table public.test_attempts
  add column if not exists attempt_session_id uuid
  references public.test_attempt_sessions(id) on delete set null;

create unique index if not exists test_attempts_attempt_session_id_uidx
  on public.test_attempts(attempt_session_id)
  where attempt_session_id is not null;
