-- Enforce class-name uniqueness across the entire LMS, not per education level.
-- Existing duplicate rows are deliberately preserved so administrators can review
-- and remove them safely; this trigger prevents any new duplicates.
CREATE OR REPLACE FUNCTION public.prevent_duplicate_class_names()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  normalized_name text;
BEGIN
  normalized_name := lower(regexp_replace(btrim(NEW.name), '\s+', ' ', 'g'));

  -- Avoid blocking harmless updates to other fields on a pre-existing duplicate.
  IF TG_OP = 'UPDATE'
     AND normalized_name = lower(regexp_replace(btrim(OLD.name), '\s+', ' ', 'g')) THEN
    RETURN NEW;
  END IF;

  -- Serialize concurrent inserts/renames so two requests cannot create the same name.
  PERFORM pg_advisory_xact_lock(74201926114);

  IF EXISTS (
    SELECT 1
    FROM public.classes AS existing
    WHERE (TG_OP <> 'UPDATE' OR existing.id <> NEW.id)
      AND lower(regexp_replace(btrim(existing.name), '\s+', ' ', 'g')) = normalized_name
  ) THEN
    RAISE EXCEPTION 'A class named "%" already exists. Class names must be unique across all education levels.', NEW.name
      USING ERRCODE = '23505',
            CONSTRAINT = 'classes_name_global_unique';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS classes_prevent_duplicate_names ON public.classes;

CREATE TRIGGER classes_prevent_duplicate_names
BEFORE INSERT OR UPDATE OF name
ON public.classes
FOR EACH ROW
EXECUTE FUNCTION public.prevent_duplicate_class_names();
