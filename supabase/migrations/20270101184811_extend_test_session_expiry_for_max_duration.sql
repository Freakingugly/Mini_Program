-- Allow the maximum configured 24-hour test limit plus the server-side network grace.
alter table public.test_attempt_sessions
  alter column expires_at set default (now() + interval '25 hours');
