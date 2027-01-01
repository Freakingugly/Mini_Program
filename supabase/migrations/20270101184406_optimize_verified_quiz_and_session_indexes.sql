-- Keep the new session lookup indexed and cache auth helper calls in the verified-attempt RLS policy.
create index if not exists test_attempt_sessions_student_started_idx
  on public.test_attempt_sessions(student_user_id, started_at desc);

drop policy if exists "users read own verified quiz attempts" on public.verified_quiz_attempts;
create policy "users read own verified quiz attempts"
  on public.verified_quiz_attempts
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and (select public.is_active_user())
  );
