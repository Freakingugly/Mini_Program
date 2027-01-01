
create table if not exists public.krok_directions (
  id text primary key,
  title text not null,
  subtitle text not null default '',
  description text not null default '',
  sort_order integer not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint krok_directions_id_check check (id in ('krok1','krok2','krok_m','krok_v'))
);

create table if not exists public.krok_questions (
  id uuid primary key default gen_random_uuid(),
  direction_id text not null references public.krok_directions(id) on delete restrict,
  prompt text not null check (length(btrim(prompt)) between 1 and 5000),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 8),
  topic text not null default '',
  difficulty text not null default 'medium' check (difficulty in ('easy','medium','hard')),
  explanation text not null default '',
  image_url text,
  source_label text not null default '',
  is_published boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.krok_question_keys (
  question_id uuid primary key references public.krok_questions(id) on delete cascade,
  correct_index integer not null check (correct_index >= 0 and correct_index <= 7),
  updated_at timestamptz not null default now()
);

create table if not exists public.krok_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  direction_id text not null references public.krok_directions(id) on delete restrict,
  mode text not null check (mode in ('training','exam')),
  total_count integer not null check (total_count between 1 and 500),
  correct_count integer not null default 0 check (correct_count between 0 and total_count),
  score integer not null default 0 check (score between 0 and 100),
  elapsed_seconds integer not null default 0 check (elapsed_seconds between 0 and 86400),
  started_at timestamptz not null default now(),
  completed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.krok_attempt_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.krok_attempts(id) on delete cascade,
  question_id uuid not null references public.krok_questions(id) on delete restrict,
  selected_index integer check (selected_index between 0 and 7),
  is_correct boolean not null,
  created_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

create index if not exists krok_questions_direction_published_idx on public.krok_questions(direction_id, is_published, created_at desc);
create index if not exists krok_questions_topic_idx on public.krok_questions(direction_id, topic);
create index if not exists krok_attempts_user_direction_date_idx on public.krok_attempts(user_id, direction_id, completed_at desc);
create index if not exists krok_attempt_answers_attempt_idx on public.krok_attempt_answers(attempt_id);

insert into public.krok_directions (id, title, subtitle, description, sort_order)
values
 ('krok1','КРОК 1','Майбутні лікарі','Підготовка до першого етапу професійного іспиту.',1),
 ('krok2','КРОК 2','Майбутні лікарі','Підготовка до другого етапу професійного іспиту.',2),
 ('krok_m','КРОК М','Медсестринство та суміжні спеціальності','Для медичних сестер, фельдшерів та акушерів.',3),
 ('krok_v','КРОК В','Бакалаврські спеціальності','Фізична терапія, реабілітація, лабораторна діагностика та інші напрями.',4)
on conflict (id) do update set title=excluded.title,subtitle=excluded.subtitle,description=excluded.description,sort_order=excluded.sort_order;

alter table public.krok_directions enable row level security;
alter table public.krok_questions enable row level security;
alter table public.krok_question_keys enable row level security;
alter table public.krok_attempts enable row level security;
alter table public.krok_attempt_answers enable row level security;

create policy "KROK directions are visible to everyone" on public.krok_directions
for select to anon, authenticated using (is_active = true or (select has_role('admin'::text)));
create policy "Admins manage KROK directions" on public.krok_directions
for all to authenticated using ((select has_role('admin'::text)) and (select is_active_user()))
with check ((select has_role('admin'::text)) and (select is_active_user()));

create policy "Published KROK questions are visible" on public.krok_questions
for select to anon, authenticated using (
 is_published = true
 or (created_by = (select auth.uid()) and (select has_role('teacher'::text) or has_role('admin'::text)))
 or (select has_role('admin'::text))
);
create policy "Teachers create own KROK questions" on public.krok_questions
for insert to authenticated with check (
 created_by = (select auth.uid())
 and (select has_role('teacher'::text) or has_role('admin'::text))
 and (select is_active_user())
);
create policy "Teachers update own KROK questions" on public.krok_questions
for update to authenticated using (
 (created_by = (select auth.uid()) and (select has_role('teacher'::text) or has_role('admin'::text)))
 or (select has_role('admin'::text))
) with check (
 (created_by = (select auth.uid()) and (select has_role('teacher'::text) or has_role('admin'::text)))
 or (select has_role('admin'::text))
);
create policy "Teachers delete own KROK questions" on public.krok_questions
for delete to authenticated using (
 (created_by = (select auth.uid()) and (select has_role('teacher'::text) or has_role('admin'::text)))
 or (select has_role('admin'::text))
);

create policy "KROK answer keys restricted to staff" on public.krok_question_keys
for select to authenticated using ((select has_role('teacher'::text) or has_role('admin'::text)) and (select is_active_user()));
create policy "KROK staff manage answer keys" on public.krok_question_keys
for all to authenticated using ((select has_role('teacher'::text) or has_role('admin'::text)) and (select is_active_user()))
with check ((select has_role('teacher'::text) or has_role('admin'::text)) and (select is_active_user()));

create policy "Users read own KROK attempts" on public.krok_attempts
for select to authenticated using (user_id = (select auth.uid()));
create policy "Users read own KROK attempt answers" on public.krok_attempt_answers
for select to authenticated using (
 exists (select 1 from public.krok_attempts a where a.id = attempt_id and a.user_id = (select auth.uid()))
);

grant select on public.krok_directions to anon, authenticated;
grant select, insert, update, delete on public.krok_directions to authenticated;
grant select on public.krok_questions to anon, authenticated;
grant insert, update, delete on public.krok_questions to authenticated;
grant select, insert, update, delete on public.krok_question_keys to authenticated;
grant select on public.krok_attempts, public.krok_attempt_answers to authenticated;
