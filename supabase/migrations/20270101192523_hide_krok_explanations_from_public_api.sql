revoke select on table public.krok_questions from public, anon, authenticated;
grant select (
  id,
  direction_id,
  prompt,
  options,
  topic,
  difficulty,
  image_url,
  is_published,
  created_at,
  updated_at
) on table public.krok_questions to anon, authenticated;
