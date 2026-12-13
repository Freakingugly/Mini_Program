-- Idempotent submissions for teacher-created tests.
-- The client generates one UUID per test attempt and reuses it for retries.
alter table public.test_attempts
  add column if not exists submission_id uuid;

create unique index if not exists test_attempts_test_submission_unique
  on public.test_attempts(test_id, submission_id)
  where submission_id is not null;
