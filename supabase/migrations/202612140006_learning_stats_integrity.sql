-- Tighten personal learning history and resume-progress integrity.
-- quiz_attempts remains user-owned self-reported history; this migration validates
-- structure and arithmetic but does not claim to verify answers against a trusted bank.

alter table public.quiz_attempts
  add constraint quiz_attempts_total_count_limit_check
  check (total_count between 1 and 500) not valid;
alter table public.quiz_attempts
  validate constraint quiz_attempts_total_count_limit_check;

alter table public.quiz_attempts
  add constraint quiz_attempts_mistakes_limit_check
  check (
    jsonb_typeof(mistakes) = 'array'
    and jsonb_array_length(mistakes) <= total_count
    and pg_column_size(mistakes) <= 262144
  ) not valid;
alter table public.quiz_attempts
  validate constraint quiz_attempts_mistakes_limit_check;

-- Attempts are append-only for normal users. A user can read and add their own
-- attempts, but cannot rewrite or erase their submitted history through PostgREST.
revoke update, delete on table public.quiz_attempts from anon, authenticated;

-- Keep resume snapshots bounded and structurally valid.
alter table public.quiz_progress
  add constraint quiz_progress_snapshot_size_check
  check (
    jsonb_typeof(snapshot) = 'object'
    and pg_column_size(snapshot) <= 2097152
  ) not valid;
alter table public.quiz_progress
  validate constraint quiz_progress_snapshot_size_check;

create or replace function public.validate_quiz_progress_snapshot()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  question_count integer;
  saved_at_ms numeric;
  current_index numeric;
begin
  if jsonb_typeof(new.snapshot) is distinct from 'object'
     or new.snapshot->>'version' is distinct from '1'
     or jsonb_typeof(new.snapshot->'questions') is distinct from 'array'
     or jsonb_typeof(new.snapshot->'savedAt') is distinct from 'number'
     or jsonb_typeof(new.snapshot->'currentIndex') is distinct from 'number' then
    raise exception 'Invalid learning progress snapshot'
      using errcode = '22023';
  end if;

  question_count := jsonb_array_length(new.snapshot->'questions');
  saved_at_ms := (new.snapshot->>'savedAt')::numeric;
  current_index := (new.snapshot->>'currentIndex')::numeric;

  if question_count < 1 or question_count > 500
     or current_index <> trunc(current_index)
     or current_index < 0 or current_index >= question_count
     or saved_at_ms <= 0
     or saved_at_ms > extract(epoch from (statement_timestamp() + interval '5 minutes')) * 1000 then
    raise exception 'Learning progress values are outside allowed bounds'
      using errcode = '22023';
  end if;

  new.updated_at := statement_timestamp();
  return new;
end;
$$;

drop trigger if exists validate_quiz_progress_snapshot on public.quiz_progress;
create trigger validate_quiz_progress_snapshot
before insert or update on public.quiz_progress
for each row execute function public.validate_quiz_progress_snapshot();

-- Prevent timestamps in the future from taking over cross-device sync ordering.
create or replace function public.validate_quiz_attempt_timestamp()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.completed_at > statement_timestamp() + interval '5 minutes' then
    raise exception 'Quiz attempt completion time cannot be in the future'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_quiz_attempt_timestamp on public.quiz_attempts;
create trigger validate_quiz_attempt_timestamp
before insert on public.quiz_attempts
for each row execute function public.validate_quiz_attempt_timestamp();

comment on table public.quiz_attempts is
  'Personal, user-owned self-reported learning history. Numeric consistency is enforced, but correctness is not server-verified against a protected question bank.';
