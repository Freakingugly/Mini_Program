-- Remove unnecessary anonymous Data API privileges.
-- The teacher bank is available only to authenticated teachers/admins via RLS.
REVOKE ALL PRIVILEGES ON TABLE public.teacher_question_bank FROM anon;
