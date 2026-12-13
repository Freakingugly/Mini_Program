-- Remove broad table-level grants that are not needed by the browser client.
-- RLS does not protect TRUNCATE, so never grant it to anon/authenticated.

revoke all privileges on table public.profiles from anon;
revoke all privileges on table public.profiles from authenticated;
grant select on table public.profiles to authenticated;

revoke all privileges on table public.moderation_audit from anon;
revoke all privileges on table public.moderation_audit from authenticated;
grant select on table public.moderation_audit to authenticated;

revoke all privileges on table public.role_permissions from anon;
revoke all privileges on table public.role_permissions from authenticated;
grant select on table public.role_permissions to authenticated;

revoke all privileges on table public.user_roles from anon;
revoke all privileges on table public.user_roles from authenticated;
grant select, insert, update, delete on table public.user_roles to authenticated;

revoke all privileges on table public.library_documents from anon;
revoke all privileges on table public.library_documents from authenticated;
grant select, insert, update, delete on table public.library_documents to authenticated;
