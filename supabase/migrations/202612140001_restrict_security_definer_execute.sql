-- Restrict SECURITY DEFINER helper and trigger functions to the roles that need them.
-- Trigger/event-trigger functions are invoked by PostgreSQL and do not need direct API EXECUTE grants.
revoke execute on function public.guard_profile_status() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.prevent_test_owner_change() from public, anon, authenticated;
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

-- These helpers are referenced by authenticated RLS policies and trigger logic.
-- Keep authenticated access, but do not expose direct calls to unauthenticated users.
revoke execute on function public.has_permission(text) from public, anon;
revoke execute on function public.has_role(text) from public, anon;
revoke execute on function public.is_active_user() from public, anon;
