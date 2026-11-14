-- Mboineki LMS: align application persistence with the existing production schema.
-- This migration is additive: it does not rename/drop tables, weaken RLS, or
-- alter the existing curriculum foreign keys.

ALTER TABLE public.platform_config
  ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS content text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS price numeric(12,2) NOT NULL DEFAULT 0;

-- Preserve older lesson material when moving the frontend to the dedicated
-- content column. Existing notes and paste_content columns remain untouched.
UPDATE public.lessons
SET content = COALESCE(
  NULLIF(content, ''),
  NULLIF(paste_content, ''),
  NULLIF(notes, ''),
  ''
)
WHERE content = '';

-- Reject negative prices without changing any existing access settings.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'lessons_price_nonnegative'
      AND conrelid = 'public.lessons'::regclass
  ) THEN
    ALTER TABLE public.lessons
      ADD CONSTRAINT lessons_price_nonnegative CHECK (price >= 0);
  END IF;
END
$$;

COMMENT ON COLUMN public.platform_config.settings IS
  'JSON configuration used by the LMS portal; existing phone and email columns are retained.';
COMMENT ON COLUMN public.lessons.content IS
  'Lesson introduction and structured lesson content serialized by the LMS.';
COMMENT ON COLUMN public.lessons.price IS
  'Lesson price in USD; does not itself authorize paid access.';

-- The application exposes lesson authoring to administrators as well as tutors.
-- Keep the existing tutor policy and grant the separate admin role its own
-- explicitly restricted policy; do not make lesson writes public.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'lessons'
      AND policyname = 'lessons_admin_write'
  ) THEN
    CREATE POLICY lessons_admin_write
      ON public.lessons
      FOR ALL
      TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;
END
$$;
