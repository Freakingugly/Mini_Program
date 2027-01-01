-- Reproducible creation and server-only access for the teacher question bank.
create table if not exists public.teacher_question_bank (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  prompt text not null check (char_length(btrim(prompt)) between 1 and 2000),
  options jsonb not null check (
    jsonb_typeof(options) = 'array'
    and jsonb_array_length(options) between 2 and 8
  ),
  correct_index integer not null check (
    correct_index >= 0 and correct_index < jsonb_array_length(options)
  ),
  subject text not null default '',
  topic text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  difficulty text not null default 'medium'
    check (difficulty in ('easy','medium','hard'))
);

create index if not exists teacher_question_bank_owner_updated_idx
  on public.teacher_question_bank(owner_id, updated_at desc);

alter table public.teacher_question_bank enable row level security;
revoke all privileges on table public.teacher_question_bank from public, anon, authenticated;
grant all privileges on table public.teacher_question_bank to service_role;

comment on table public.teacher_question_bank is
  'Private teacher question bank. Access is restricted to trusted Edge Functions using service_role.';
