
drop policy if exists "KROK answer keys restricted to staff" on public.krok_question_keys;
drop policy if exists "KROK staff manage answer keys" on public.krok_question_keys;

create policy "KROK answer keys restricted to owners and admins"
on public.krok_question_keys for select to authenticated
using (
  (select is_active_user())
  and (
    (select has_role('admin'::text))
    or (
      (select has_role('teacher'::text))
      and exists (
        select 1 from public.krok_questions q
        where q.id = question_id and q.created_by = (select auth.uid())
      )
    )
  )
);

create policy "KROK staff manage owned answer keys"
on public.krok_question_keys for all to authenticated
using (
  (select is_active_user())
  and (
    (select has_role('admin'::text))
    or (
      (select has_role('teacher'::text))
      and exists (
        select 1 from public.krok_questions q
        where q.id = question_id and q.created_by = (select auth.uid())
      )
    )
  )
)
with check (
  (select is_active_user())
  and (
    (select has_role('admin'::text))
    or (
      (select has_role('teacher'::text))
      and exists (
        select 1 from public.krok_questions q
        where q.id = question_id and q.created_by = (select auth.uid())
      )
    )
  )
);
