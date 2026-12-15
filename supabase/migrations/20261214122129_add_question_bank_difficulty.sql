-- Keep the applied database migration reproducible in source control.
-- Existing installations already have this column; IF NOT EXISTS makes fresh
-- installs and recovery workflows safe to run against the same schema.
ALTER TABLE public.teacher_question_bank
  ADD COLUMN IF NOT EXISTS difficulty text NOT NULL DEFAULT 'medium';

UPDATE public.teacher_question_bank
SET difficulty = 'medium'
WHERE difficulty IS NULL OR difficulty NOT IN ('easy', 'medium', 'hard');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.teacher_question_bank'::regclass
      AND conname = 'teacher_question_bank_difficulty_check'
  ) THEN
    ALTER TABLE public.teacher_question_bank
      ADD CONSTRAINT teacher_question_bank_difficulty_check
      CHECK (difficulty IN ('easy', 'medium', 'hard'));
  END IF;
END
$$;
