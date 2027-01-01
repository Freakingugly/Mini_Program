create or replace function public.update_krok_question(
  p_question_id uuid,
  p_prompt text,
  p_options jsonb,
  p_correct_index integer,
  p_topic text,
  p_difficulty text,
  p_explanation text,
  p_image_url text,
  p_is_published boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_prompt is null or length(btrim(p_prompt)) < 1 or length(btrim(p_prompt)) > 5000 then
    raise exception 'Invalid question prompt';
  end if;
  if p_options is null or jsonb_typeof(p_options) <> 'array'
     or jsonb_array_length(p_options) < 2 or jsonb_array_length(p_options) > 8 then
    raise exception 'Invalid answer options';
  end if;
  if p_correct_index is null or p_correct_index < 0 or p_correct_index >= jsonb_array_length(p_options) then
    raise exception 'Invalid correct answer index';
  end if;
  if p_difficulty not in ('easy','medium','hard') then
    raise exception 'Invalid question difficulty';
  end if;
  if p_image_url is not null and p_image_url !~* '^https?://' then
    raise exception 'Image URL must use HTTP or HTTPS';
  end if;

  update public.krok_questions
  set prompt = btrim(p_prompt),
      options = p_options,
      topic = coalesce(p_topic, ''),
      difficulty = p_difficulty,
      explanation = coalesce(p_explanation, ''),
      image_url = p_image_url,
      is_published = coalesce(p_is_published, false),
      updated_at = now()
  where id = p_question_id;

  if not found then
    raise exception 'Question not found';
  end if;

  insert into public.krok_question_keys (question_id, correct_index, updated_at)
  values (p_question_id, p_correct_index, now())
  on conflict (question_id) do update
    set correct_index = excluded.correct_index,
        updated_at = excluded.updated_at;
end;
$$;

revoke all on function public.update_krok_question(uuid,text,jsonb,integer,text,text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.update_krok_question(uuid,text,jsonb,integer,text,text,text,text,boolean) to service_role;
