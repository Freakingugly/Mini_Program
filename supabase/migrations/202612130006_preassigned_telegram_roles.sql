-- Preassign admin/moderator roles by phone, then claim only after Telegram contact sharing.
create table if not exists public.preassigned_roles (
  id uuid primary key default gen_random_uuid(),
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  role text not null check (role in ('admin','moderator')),
  status text not null default 'pending' check (status in ('pending','claimed','revoked')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  claimed_user_id uuid references auth.users(id) on delete set null,
  claimed_telegram_id bigint,
  claimed_at timestamptz,
  revoked_by uuid references auth.users(id),
  revoked_at timestamptz
);
create unique index if not exists preassigned_roles_one_pending_per_phone
  on public.preassigned_roles(phone_e164) where status = 'pending';
create index if not exists preassigned_roles_status_created_idx
  on public.preassigned_roles(status, created_at desc);

create table if not exists public.telegram_phone_verifications (
  telegram_id bigint primary key,
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  verified_at timestamptz not null default now()
);
create index if not exists telegram_phone_verifications_phone_idx
  on public.telegram_phone_verifications(phone_e164);

create table if not exists public.preassigned_role_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  assignment_id uuid references public.preassigned_roles(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists preassigned_role_audit_created_idx
  on public.preassigned_role_audit(created_at desc);

alter table public.preassigned_roles enable row level security;
alter table public.telegram_phone_verifications enable row level security;
alter table public.preassigned_role_audit enable row level security;
revoke all on public.preassigned_roles from anon, authenticated;
revoke all on public.telegram_phone_verifications from anon, authenticated;
revoke all on public.preassigned_role_audit from anon, authenticated;

-- Atomically match the verified Telegram contact to a pending assignment and grant its role.
create or replace function public.claim_preassigned_role(p_telegram_id bigint, p_auth_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_assignment public.preassigned_roles%rowtype;
begin
  if not exists (
    select 1 from public.telegram_identities
    where telegram_id = p_telegram_id and auth_user_id = p_auth_user_id
  ) then
    raise exception 'Telegram identity does not match authenticated account';
  end if;

  select phone_e164 into v_phone
  from public.telegram_phone_verifications
  where telegram_id = p_telegram_id
    and verified_at > now() - interval '10 minutes';

  if v_phone is null then
    return jsonb_build_object('claimed', false, 'reason', 'phone_not_verified');
  end if;

  select * into v_assignment
  from public.preassigned_roles
  where phone_e164 = v_phone and status = 'pending'
  for update;

  if not found then
    return jsonb_build_object('claimed', false, 'reason', 'no_pending_assignment');
  end if;

  insert into public.user_roles(user_id, role, granted_by)
  values (p_auth_user_id, v_assignment.role, v_assignment.created_by)
  on conflict (user_id, role) do nothing;

  update public.preassigned_roles
  set status = 'claimed',
      claimed_user_id = p_auth_user_id,
      claimed_telegram_id = p_telegram_id,
      claimed_at = now()
  where id = v_assignment.id and status = 'pending';

  insert into public.preassigned_role_audit(actor_id, target_user_id, assignment_id, action, details)
  values (v_assignment.created_by, p_auth_user_id, v_assignment.id, 'role.claimed',
          jsonb_build_object('role', v_assignment.role, 'telegram_id', p_telegram_id));

  return jsonb_build_object('claimed', true, 'role', v_assignment.role);
end;
$$;
revoke all on function public.claim_preassigned_role(bigint, uuid) from public, anon, authenticated;
grant execute on function public.claim_preassigned_role(bigint, uuid) to service_role;
