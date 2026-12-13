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
