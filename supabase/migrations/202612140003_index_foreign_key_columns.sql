-- Add covering indexes for foreign keys flagged by Supabase's database linter.
-- These indexes speed up joins and parent-row updates/deletes without changing data.
create index if not exists custom_tests_moderated_by_idx
  on public.custom_tests (moderated_by);

create index if not exists moderation_audit_actor_id_idx
  on public.moderation_audit (actor_id);
create index if not exists moderation_audit_target_test_id_idx
  on public.moderation_audit (target_test_id);

create index if not exists moderation_cases_reporter_id_idx
  on public.moderation_cases (reporter_id);
create index if not exists moderation_cases_reviewed_by_idx
  on public.moderation_cases (reviewed_by);

create index if not exists preassigned_role_audit_actor_id_idx
  on public.preassigned_role_audit (actor_id);
create index if not exists preassigned_role_audit_assignment_id_idx
  on public.preassigned_role_audit (assignment_id);
create index if not exists preassigned_role_audit_target_user_id_idx
  on public.preassigned_role_audit (target_user_id);

create index if not exists preassigned_roles_claimed_user_id_idx
  on public.preassigned_roles (claimed_user_id);
create index if not exists preassigned_roles_created_by_idx
  on public.preassigned_roles (created_by);
create index if not exists preassigned_roles_revoked_by_idx
  on public.preassigned_roles (revoked_by);

create index if not exists teacher_role_requests_reviewed_by_idx
  on public.teacher_role_requests (reviewed_by);

create index if not exists user_roles_granted_by_idx
  on public.user_roles (granted_by);
