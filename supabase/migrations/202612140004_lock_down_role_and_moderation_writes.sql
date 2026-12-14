-- Role assignments are security-sensitive and must only be changed by trusted
-- server-side functions using the service_role key. Direct browser writes bypass
-- moderation-admin's authorization and audit checks.
revoke insert, update, delete on table public.user_roles from public, anon, authenticated;

drop policy if exists "admin inserts roles" on public.user_roles;
drop policy if exists "admin updates roles" on public.user_roles;
drop policy if exists "admin deletes roles" on public.user_roles;

-- Defense in depth: moderation and publication state may only be changed by
-- trusted server-side code. This remains effective if table grants change later.
create or replace function public.guard_custom_test_moderation_fields()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and (
       new.moderation_status is distinct from old.moderation_status
       or new.moderation_reason is distinct from old.moderation_reason
       or new.moderated_by is distinct from old.moderated_by
       or new.moderated_at is distinct from old.moderated_at
       or new.is_published is distinct from old.is_published
     ) then
    raise exception 'Moderation and publication fields can only be changed by trusted server-side functions'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_custom_test_moderation_fields() from public, anon, authenticated;

drop trigger if exists guard_custom_test_moderation_fields on public.custom_tests;
create trigger guard_custom_test_moderation_fields
before update on public.custom_tests
for each row execute function public.guard_custom_test_moderation_fields();
