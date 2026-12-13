-- Teacher applications are separate from granted roles. A user can never grant this role to themselves.
create table if not exists public.teacher_role_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  message text not null default '' check (char_length(message) <= 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_note text not null default '' check (char_length(review_note) <= 1000)
);
create unique index if not exists teacher_role_one_pending_per_user
  on public.teacher_role_requests(user_id) where status='pending';
create index if not exists teacher_role_requests_status_date
  on public.teacher_role_requests(status,requested_at desc);
alter table public.teacher_role_requests enable row level security;
drop policy if exists "users read own teacher requests" on public.teacher_role_requests;
create policy "users read own teacher requests" on public.teacher_role_requests
  for select to authenticated using(user_id=auth.uid() or public.has_role('admin'));
revoke all on public.teacher_role_requests from anon,authenticated;
-- Access is intentionally only through the teacher-role Edge Function.
