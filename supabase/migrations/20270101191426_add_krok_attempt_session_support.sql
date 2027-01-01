
alter table public.krok_attempts
  add column if not exists question_ids uuid[] not null default '{}',
  add column if not exists time_limit_seconds integer not null default 0,
  add column if not exists answer_review text not null default 'after_finish',
  add column if not exists status text not null default 'completed';

alter table public.krok_attempts alter column completed_at drop not null, alter column completed_at drop default;
alter table public.krok_attempts
  drop constraint if exists krok_attempts_status_check,
  add constraint krok_attempts_status_check check (status in ('in_progress','completed','expired')),
  drop constraint if exists krok_attempts_time_limit_check,
  add constraint krok_attempts_time_limit_check check (time_limit_seconds between 0 and 86400),
  drop constraint if exists krok_attempts_answer_review_check,
  add constraint krok_attempts_answer_review_check check (answer_review in ('after_each','after_finish'));

alter table public.krok_attempt_answers alter column is_correct set default false;
create index if not exists krok_attempts_active_user_idx on public.krok_attempts(user_id, status, started_at desc);
