
create table if not exists public.krok_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null references public.krok_questions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
alter table public.krok_favorites enable row level security;
create policy "Users manage own KROK favorites" on public.krok_favorites
for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, delete on public.krok_favorites to authenticated;
