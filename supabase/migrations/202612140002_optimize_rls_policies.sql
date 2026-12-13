-- Cache auth.uid() and authorization helper results once per statement in RLS policies.
-- This avoids per-row function evaluation and preserves the existing access rules.

drop policy if exists "owner or moderator deletes tests" on public.custom_tests;
create policy "owner or moderator deletes tests" on public.custom_tests
for delete to authenticated
using (owner_id = (select auth.uid()) or (select public.has_permission('test.moderate')));

drop policy if exists "owner or moderator updates tests" on public.custom_tests;
create policy "owner or moderator updates tests" on public.custom_tests
for update to authenticated
using (owner_id = (select auth.uid()) or (select public.has_permission('test.moderate')))
with check (owner_id = (select auth.uid()) or (select public.has_permission('test.moderate')));

drop policy if exists "teacher creates own tests" on public.custom_tests;
create policy "teacher creates own tests" on public.custom_tests
for insert to authenticated
with check (owner_id = (select auth.uid()) and (select public.has_role('teacher')) and (select public.is_active_user()));

drop policy if exists "admins add shared or users add personal documents" on public.library_documents;
create policy "admins add shared or users add personal documents" on public.library_documents
for insert to authenticated
with check (
  (select public.is_active_user()) and (
    (visibility = 'shared' and (select public.has_role('admin')) and owner_id = (select auth.uid()))
    or (visibility = 'personal' and owner_id = (select auth.uid()))
  )
);

drop policy if exists "admins or owners delete library documents" on public.library_documents;
create policy "admins or owners delete library documents" on public.library_documents
for delete to authenticated
using (
  (select public.is_active_user()) and (
    (visibility = 'shared' and (select public.has_role('admin')))
    or (visibility = 'personal' and owner_id = (select auth.uid()))
  )
);

drop policy if exists "admins or owners update library documents" on public.library_documents;
create policy "admins or owners update library documents" on public.library_documents
for update to authenticated
using (
  (select public.is_active_user()) and (
    (visibility = 'shared' and (select public.has_role('admin')))
    or (visibility = 'personal' and owner_id = (select auth.uid()))
  )
)
with check (
  (select public.is_active_user()) and (
    (visibility = 'shared' and (select public.has_role('admin')) and owner_id = (select auth.uid()))
    or (visibility = 'personal' and owner_id = (select auth.uid()))
  )
);

drop policy if exists "library documents readable by audience" on public.library_documents;
create policy "library documents readable by audience" on public.library_documents
for select to authenticated
using ((select public.is_active_user()) and (visibility = 'shared' or owner_id = (select auth.uid())));

drop policy if exists "profile self or authorized read" on public.profiles;
create policy "profile self or authorized read" on public.profiles
for select to authenticated
using (id = (select auth.uid()) or (select public.has_permission('profile.read_all')));

drop policy if exists "users add own active quiz attempts" on public.quiz_attempts;
create policy "users add own active quiz attempts" on public.quiz_attempts
for insert to authenticated
with check (user_id = (select auth.uid()) and (select public.is_active_user()));

drop policy if exists "users read own active quiz attempts" on public.quiz_attempts;
create policy "users read own active quiz attempts" on public.quiz_attempts
for select to authenticated
using (user_id = (select auth.uid()) and (select public.is_active_user()));

drop policy if exists "users delete own active quiz progress" on public.quiz_progress;
create policy "users delete own active quiz progress" on public.quiz_progress
for delete to authenticated
using (user_id = (select auth.uid()) and (select public.is_active_user()));

drop policy if exists "users read own active quiz progress" on public.quiz_progress;
create policy "users read own active quiz progress" on public.quiz_progress
for select to authenticated
using (user_id = (select auth.uid()) and (select public.is_active_user()));

drop policy if exists "users save own active quiz progress" on public.quiz_progress;
create policy "users save own active quiz progress" on public.quiz_progress
for insert to authenticated
with check (user_id = (select auth.uid()) and (select public.is_active_user()));

drop policy if exists "users update own active quiz progress" on public.quiz_progress;
create policy "users update own active quiz progress" on public.quiz_progress
for update to authenticated
using (user_id = (select auth.uid()) and (select public.is_active_user()))
with check (user_id = (select auth.uid()) and (select public.is_active_user()));

drop policy if exists "users read own teacher requests" on public.teacher_role_requests;
create policy "users read own teacher requests" on public.teacher_role_requests
for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role('admin')));

drop policy if exists "student teacher or moderator reads attempts" on public.test_attempts;
create policy "student teacher or moderator reads attempts" on public.test_attempts
for select to authenticated
using (
  student_user_id = (select auth.uid())
  or exists (
    select 1 from public.custom_tests t
    where t.id = test_attempts.test_id and t.owner_id = (select auth.uid())
  )
  or (select public.has_permission('attempt.read_all'))
);

-- Split the old ALL policy into write-only policies so SELECT has a single permissive path.
drop policy if exists "admin role management" on public.user_roles;
create policy "admin inserts roles" on public.user_roles
for insert to authenticated
with check ((select public.has_role('admin')));

create policy "admin updates roles" on public.user_roles
for update to authenticated
using ((select public.has_role('admin')))
with check ((select public.has_role('admin')));

create policy "admin deletes roles" on public.user_roles
for delete to authenticated
using ((select public.has_role('admin')));

drop policy if exists "read own roles or admin" on public.user_roles;
create policy "read own roles or admin" on public.user_roles
for select to authenticated
using (user_id = (select auth.uid()) or (select public.has_role('admin')));
