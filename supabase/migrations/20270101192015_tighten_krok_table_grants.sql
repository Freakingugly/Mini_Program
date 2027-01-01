
revoke all privileges on table
  public.krok_directions,
  public.krok_questions,
  public.krok_question_keys,
  public.krok_attempts,
  public.krok_attempt_answers,
  public.krok_favorites
from public, anon, authenticated;

grant select on public.krok_directions to anon, authenticated;
grant select, insert, update, delete on public.krok_directions to authenticated;
grant select on public.krok_questions to anon, authenticated;
grant insert, update, delete on public.krok_questions to authenticated;
grant select, insert, update, delete on public.krok_question_keys to authenticated;
grant select on public.krok_attempts, public.krok_attempt_answers to authenticated;
grant select, insert, delete on public.krok_favorites to authenticated;
grant all privileges on table
  public.krok_directions,
  public.krok_questions,
  public.krok_question_keys,
  public.krok_attempts,
  public.krok_attempt_answers,
  public.krok_favorites
to service_role;
