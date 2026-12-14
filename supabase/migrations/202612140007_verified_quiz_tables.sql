-- Server-verified standard quiz bank and attempt storage.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;
create table if not exists private.quiz_question_banks (
 subject_id text primary key check (subject_id in ('anatomy','biochemistry','microbiology','pathology','pharmacology','physiology','surgery','therapy')),
 questions jsonb not null check (jsonb_typeof(questions) = 'object')
);
revoke all on table private.quiz_question_banks from public, anon, authenticated;
grant all on table private.quiz_question_banks to service_role;
create table if not exists private.quiz_sessions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid references auth.users(id) on delete cascade,
 subject_id text not null,
 difficulty_id text not null,
 question_indices integer[] not null check (cardinality(question_indices) between 1 and 500),
 started_at timestamptz not null default statement_timestamp(),
 expires_at timestamptz not null default (statement_timestamp() + interval '3 hours'),
 completed_at timestamptz,
 result jsonb
);
create index if not exists quiz_sessions_user_started_idx on private.quiz_sessions(user_id, started_at desc);
revoke all on table private.quiz_sessions from public, anon, authenticated;
grant all on table private.quiz_sessions to service_role;
create table if not exists public.verified_quiz_attempts (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null unique references private.quiz_sessions(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 subject_id text not null, subject text not null,
 difficulty_id text not null, difficulty text not null,
 score integer not null check (score between 0 and 100),
 points integer not null check (points >= 0),
 correct_count integer not null check (correct_count >= 0),
 total_count integer not null check (total_count between 1 and 500 and correct_count <= total_count and score = round(correct_count * 100.0 / total_count) and points = correct_count * 10),
 elapsed_seconds integer not null check (elapsed_seconds between 0 and 10800),
 mistakes jsonb not null default '[]'::jsonb check (jsonb_typeof(mistakes) = 'array' and pg_column_size(mistakes) <= 262144),
 completed_at timestamptz not null default statement_timestamp(),
 created_at timestamptz not null default statement_timestamp()
);
create index if not exists verified_quiz_attempts_user_completed_idx on public.verified_quiz_attempts(user_id, completed_at desc);
alter table public.verified_quiz_attempts enable row level security;
revoke all on table public.verified_quiz_attempts from public, anon, authenticated;
grant select on table public.verified_quiz_attempts to authenticated;
grant all on table public.verified_quiz_attempts to service_role;
drop policy if exists "users read own verified quiz attempts" on public.verified_quiz_attempts;
create policy "users read own verified quiz attempts" on public.verified_quiz_attempts
 for select to authenticated using (user_id = auth.uid() and public.is_active_user());
comment on table public.verified_quiz_attempts is
 'Server-graded standard quiz attempts. Browser clients may read their own results but cannot insert or modify scores.';
