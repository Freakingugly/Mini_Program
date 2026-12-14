-- Immutable root-owner protection for the confirmed Telegram account.
-- Root owner Auth UUID: 9d995594-9afa-4cb7-966b-660b5a15f6e9
-- Telegram ID was verified against auth.users before this migration was authored.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.root_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
alter table private.root_owner enable row level security;
revoke all on table private.root_owner from public, anon, authenticated, service_role;

do $$
begin
  if exists (
    select 1 from private.root_owner
    where user_id <> '9d995594-9afa-4cb7-966b-660b5a15f6e9'::uuid
  ) then
    raise exception 'A different root owner is already configured; refusing to replace it.';
  end if;
  insert into private.root_owner(singleton,user_id)
  values (true,'9d995594-9afa-4cb7-966b-660b5a15f6e9'::uuid)
  on conflict (singleton) do nothing;
end;
$$;

create or replace function private.is_root_owner(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, private
as $$
  select exists(select 1 from private.root_owner where user_id = p_user_id);
$$;
revoke all on function private.is_root_owner(uuid) from public, anon, authenticated, service_role;

-- The owner's role rows cannot be updated or deleted, even by service-role API paths.
create or replace function private.guard_root_owner_roles()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
begin
  if tg_op = 'INSERT' then
    return new;
  end if;
  if private.is_root_owner(old.user_id)
     or (tg_op = 'UPDATE' and private.is_root_owner(new.user_id)) then
    raise exception 'The root owner role assignments are immutable'
      using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_root_owner_roles() from public, anon, authenticated, service_role;
drop trigger if exists guard_root_owner_roles on public.user_roles;
create trigger guard_root_owner_roles
before update or delete on public.user_roles
for each row execute function private.guard_root_owner_roles();

-- The owner's profile cannot be suspended or deleted.
create or replace function private.guard_root_owner_profile()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
begin
  if private.is_root_owner(old.id) then
    if tg_op = 'DELETE' then
      raise exception 'The root owner profile cannot be deleted'
        using errcode = '42501';
    end if;
    if new.id is distinct from old.id
       or (new.status is distinct from old.status and new.status <> 'active') then
      raise exception 'The root owner account cannot be reassigned or suspended'
        using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.guard_root_owner_profile() from public, anon, authenticated, service_role;
drop trigger if exists guard_root_owner_profile on public.profiles;
create trigger guard_root_owner_profile
before update or delete on public.profiles
for each row execute function private.guard_root_owner_profile();

-- Auth Admin API deletion is also blocked, not just deletion from the app.
create or replace function private.guard_root_owner_auth_delete()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
begin
  if private.is_root_owner(old.id) then
    raise exception 'The root owner Auth account cannot be deleted'
      using errcode = '42501';
  end if;
  return old;
end;
$$;
revoke all on function private.guard_root_owner_auth_delete() from public, anon, authenticated, service_role;
drop trigger if exists guard_root_owner_auth_delete on auth.users;
create trigger guard_root_owner_auth_delete
before delete on auth.users
for each row execute function private.guard_root_owner_auth_delete();
