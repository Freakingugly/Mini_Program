create extension if not exists pgcrypto;
create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default '',
 status text not null default 'active' check (status in ('active','suspended')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.user_roles (
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check (role in ('student','teacher','moderator','admin')),
 granted_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(), primary key(user_id,role)
);
create table if not exists public.role_permissions (
 role text not null check (role in ('student','teacher','moderator','admin')),
 permission text not null, primary key(role,permission)
);
insert into public.role_permissions(role,permission) values
 ('student','profile.read_self'),('student','attempt.create_self'),('student','attempt.read_self'),
 ('teacher','test.create'),('teacher','test.manage_own'),('teacher','attempt.read_own_tests'),
 ('moderator','profile.read_all'),('moderator','profile.suspend'),('moderator','test.moderate'),
 ('moderator','attempt.read_all'),('moderator','audit.read'),('admin','*') on conflict do nothing;
create table if not exists public.custom_tests (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete restrict,
 title text not null check(char_length(title) between 1 and 160),
 description text not null default '', questions jsonb not null default '[]'::jsonb check(jsonb_typeof(questions)='array'),
 share_token text not null unique default encode(gen_random_bytes(24),'hex'),
 is_published boolean not null default false, allow_guest boolean not null default true,
 allow_account boolean not null default true,
 time_limit_seconds integer check(time_limit_seconds is null or time_limit_seconds between 1 and 86400),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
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
 on public.test_attempt_sessions(test_id,started_at desc);
create index if not exists test_attempt_sessions_student_started_idx
 on public.test_attempt_sessions(student_user_id,started_at desc);
create table if not exists public.test_attempts (
 id uuid primary key default gen_random_uuid(),
 test_id uuid not null references public.custom_tests(id) on delete cascade,
 student_user_id uuid references auth.users(id) on delete set null,
 guest_name text, guest_group text,
 attempt_session_id uuid unique references public.test_attempt_sessions(id) on delete set null,
 score_percent numeric(5,2) not null check(score_percent between 0 and 100),
 correct_count integer not null check(correct_count>=0),
 total_count integer not null check(total_count>=0 and correct_count<=total_count),
 elapsed_seconds integer not null check(elapsed_seconds>=0),
 answers jsonb not null default '[]'::jsonb, submitted_at timestamptz not null default now(),
 constraint attempt_has_identity check(student_user_id is not null or nullif(trim(guest_name),'') is not null)
);
create table if not exists public.teacher_question_bank (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 prompt text not null check (char_length(btrim(prompt)) between 1 and 2000),
 options jsonb not null check (jsonb_typeof(options)='array' and jsonb_array_length(options) between 2 and 8),
 correct_index integer not null check (correct_index >= 0 and correct_index < jsonb_array_length(options)),
 subject text not null default '',
 topic text not null default '',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 difficulty text not null default 'medium' check (difficulty in ('easy','medium','hard'))
);
create index if not exists teacher_question_bank_owner_updated_idx
 on public.teacher_question_bank(owner_id,updated_at desc);
create table if not exists public.moderation_audit (
 id bigint generated always as identity primary key,
 actor_id uuid references auth.users(id) on delete set null,
 action text not null, target_user_id uuid references auth.users(id) on delete set null,
 target_test_id uuid references public.custom_tests(id) on delete set null,
 details jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists custom_tests_owner_idx on public.custom_tests(owner_id);
create index if not exists test_attempts_test_idx on public.test_attempts(test_id);
create index if not exists test_attempts_student_idx on public.test_attempts(student_user_id);
create index if not exists moderation_audit_target_idx on public.moderation_audit(target_user_id,created_at desc);

create or replace function public.has_role(r text) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.user_roles where user_id=auth.uid() and role=r);
$$;
create or replace function public.has_permission(p text) returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.user_roles ur join public.role_permissions rp on rp.role=ur.role
 where ur.user_id=auth.uid() and (rp.permission='*' or rp.permission=p));
$$;
create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.profiles where id=auth.uid() and status='active');
$$;
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path=public as $$
begin
 insert into public.profiles(id,display_name) values(new.id,coalesce(new.raw_user_meta_data->>'display_name',''));
 insert into public.user_roles(user_id,role) values(new.id,'student');
 return new;
end;
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.custom_tests enable row level security;
alter table public.test_attempts enable row level security;
alter table public.test_attempt_sessions enable row level security;
alter table public.teacher_question_bank enable row level security;
alter table public.moderation_audit enable row level security;

drop policy if exists "profile self or authorized read" on public.profiles;
create policy "profile self or authorized read" on public.profiles for select to authenticated
using(id=auth.uid() or public.has_permission('profile.read_all'));
drop policy if exists "profile self or moderator update" on public.profiles;
drop policy if exists "read own roles or admin" on public.user_roles;
create policy "read own roles or admin" on public.user_roles for select to authenticated
using(user_id=auth.uid() or public.has_role('admin'));
drop policy if exists "admin role management" on public.user_roles;
create policy "admin role management" on public.user_roles for all to authenticated
using(public.has_role('admin')) with check(public.has_role('admin'));
create policy "signed in can read permission catalog" on public.role_permissions for select to authenticated using(true);

drop policy if exists "published owner or moderator reads tests" on public.custom_tests;
drop policy if exists "teacher creates own tests" on public.custom_tests;
create policy "teacher creates own tests" on public.custom_tests for insert to authenticated
with check(owner_id=auth.uid() and public.has_role('teacher') and public.is_active_user());
drop policy if exists "owner or moderator updates tests" on public.custom_tests;
create policy "owner or moderator updates tests" on public.custom_tests for update to authenticated
using(owner_id=auth.uid() or public.has_permission('test.moderate'))
with check(owner_id=auth.uid() or public.has_permission('test.moderate'));
drop policy if exists "owner or moderator deletes tests" on public.custom_tests;
create policy "owner or moderator deletes tests" on public.custom_tests for delete to authenticated
using(owner_id=auth.uid() or public.has_permission('test.moderate'));

drop policy if exists "student teacher or moderator reads attempts" on public.test_attempts;
create policy "student teacher or moderator reads attempts" on public.test_attempts for select to authenticated
using(student_user_id=auth.uid()
 or exists(select 1 from public.custom_tests t where t.id=test_id and t.owner_id=auth.uid())
 or public.has_permission('attempt.read_all'));
drop policy if exists "signed in student submits own attempt" on public.test_attempts;
-- Guest submissions and account deletion must go through privileged Edge Functions.
-- Do not grant anonymous INSERT or place the service_role key in frontend code.
drop policy if exists "authorized staff reads audit" on public.moderation_audit;
create policy "authorized staff reads audit" on public.moderation_audit for select to authenticated
using(public.has_permission('audit.read'));
drop policy if exists "authorized staff writes audit" on public.moderation_audit;

-- After creating your own account, obtain its UUID from Authentication > Users.
-- Run this separately in SQL Editor, replacing the placeholder with YOUR UUID:
-- insert into public.user_roles(user_id,role) values ('YOUR-USER-UUID','admin');

-- Prevent users from changing their own moderation status through profile updates.
create or replace function public.guard_profile_status()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if new.status is distinct from old.status
    and not public.has_permission('profile.suspend') then
   raise exception 'Insufficient permission to change profile status';
 end if;
 return new;
end;
$$;
drop trigger if exists guard_profile_status_trigger on public.profiles;
create trigger guard_profile_status_trigger before update on public.profiles
for each row execute procedure public.guard_profile_status();

-- Security hardening: sensitive data is served only through trusted server functions.
-- Direct browser reads of custom_tests are disabled because questions contain answer keys.
revoke all on public.custom_tests from anon, authenticated;
revoke all on public.test_attempts from anon, authenticated;
revoke all on public.test_attempt_sessions from public, anon, authenticated;
grant all on public.test_attempt_sessions to service_role;
revoke all on public.teacher_question_bank from public, anon, authenticated;
grant all on public.teacher_question_bank to service_role;
revoke insert, update, delete on public.profiles from anon, authenticated;
revoke insert on public.moderation_audit from anon, authenticated;

-- Students receive only prompt/options via this RPC; answer keys and explanations never leave the server.
-- Custom question JSON contract: each item is an object with "prompt" (string)
-- and "options" (array of strings). Correct answers are stored separately as
-- "correct_index" but are never returned by this function.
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
    and ((auth.uid() is null and t.allow_guest = true)
      or (auth.uid() is not null and t.allow_account = true));
$$;
revoke all on function public.get_published_test(text) from public;
grant execute on function public.get_published_test(text) to anon, authenticated;

-- A test's owner cannot be reassigned through ordinary updates.
create or replace function public.prevent_test_owner_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.owner_id is distinct from old.owner_id
     and coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and not public.has_role('admin') then
    raise exception 'Test owner cannot be changed';
  end if;
  return new;
end;
$$;
drop trigger if exists prevent_test_owner_change_trigger on public.custom_tests;
create trigger prevent_test_owner_change_trigger
before update on public.custom_tests
for each row execute procedure public.prevent_test_owner_change();

-- Profile status changes, result submissions, audit writes, account deletion,
-- and role grants must be performed by trusted Edge Functions with service-side
-- authorization and audit logging. Never expose service_role in browser code.


-- Ordinary learning quiz history and resumable progress (also tracked as an incremental migration).
-- Store ordinary learning quiz history and resumable progress per authenticated user.
-- Historical browser data is imported by the client after authentication; no data is deleted here.

create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_attempt_id text not null check (char_length(client_attempt_id) between 1 and 80),
  subject_id text not null check (char_length(subject_id) between 1 and 80),
  subject text not null check (char_length(subject) between 1 and 160),
  difficulty_id text not null check (char_length(difficulty_id) between 1 and 80),
  difficulty text not null check (char_length(difficulty) between 1 and 80),
  score integer not null check (score between 0 and 100),
  points integer not null check (points >= 0),
  correct_count integer not null check (correct_count >= 0),
  total_count integer not null check (
    total_count > 0 and correct_count <= total_count
    and score = round(correct_count * 100.0 / total_count)
    and points = correct_count * 10
  ),
  elapsed_seconds integer not null check (elapsed_seconds between 0 and 86400),
  mistakes jsonb not null default '[]'::jsonb check (jsonb_typeof(mistakes) = 'array'),
  completed_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint quiz_attempts_user_client_id_unique unique (user_id, client_attempt_id)
);

create index if not exists quiz_attempts_user_completed_idx
  on public.quiz_attempts(user_id, completed_at desc);

create table if not exists public.quiz_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
   snapshot jsonb not null check (
    case
      when jsonb_typeof(snapshot) = 'object'
        and snapshot->>'version' = '1'
        and jsonb_typeof(snapshot->'questions') = 'array'
        and jsonb_typeof(snapshot->'currentIndex') = 'number'
      then
        jsonb_array_length(snapshot->'questions') between 1 and 100
        and (snapshot->>'currentIndex')::numeric = trunc((snapshot->>'currentIndex')::numeric)
        and (snapshot->>'currentIndex')::numeric >= 0
        and (snapshot->>'currentIndex')::numeric < jsonb_array_length(snapshot->'questions')
        and pg_column_size(snapshot) <= 262144
      else false
    end
  ),
  updated_at timestamptz not null default now()
);

create index if not exists quiz_progress_updated_idx
  on public.quiz_progress(updated_at desc);

alter table public.quiz_attempts enable row level security;
alter table public.quiz_progress enable row level security;

revoke all on public.quiz_attempts from anon, authenticated;
revoke all on public.quiz_progress from anon, authenticated;
grant select, insert on public.quiz_attempts to authenticated;
grant select, insert, update, delete on public.quiz_progress to authenticated;

drop policy if exists "users read own active quiz attempts" on public.quiz_attempts;
create policy "users read own active quiz attempts"
  on public.quiz_attempts for select to authenticated
  using (user_id = auth.uid() and public.is_active_user());

drop policy if exists "users add own active quiz attempts" on public.quiz_attempts;
create policy "users add own active quiz attempts"
  on public.quiz_attempts for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_user());

drop policy if exists "users read own active quiz progress" on public.quiz_progress;
create policy "users read own active quiz progress"
  on public.quiz_progress for select to authenticated
  using (user_id = auth.uid() and public.is_active_user());

drop policy if exists "users save own active quiz progress" on public.quiz_progress;
create policy "users save own active quiz progress"
  on public.quiz_progress for insert to authenticated
  with check (user_id = auth.uid() and public.is_active_user());

drop policy if exists "users update own active quiz progress" on public.quiz_progress;
create policy "users update own active quiz progress"
  on public.quiz_progress for update to authenticated
  using (user_id = auth.uid() and public.is_active_user())
  with check (user_id = auth.uid() and public.is_active_user());

drop policy if exists "users delete own active quiz progress" on public.quiz_progress;
create policy "users delete own active quiz progress"
  on public.quiz_progress for delete to authenticated
  using (user_id = auth.uid() and public.is_active_user());
