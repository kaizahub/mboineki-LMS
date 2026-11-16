-- Global Master Super Admin school lifecycle controls.
-- DISABLED blocks school access; DELETED is a reversible soft-delete/archive.
-- No school-owned records are physically removed by this migration or its API.

DO $$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.schools'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.schools DROP CONSTRAINT %I', constraint_name);
  END LOOP;

  ALTER TABLE public.schools
    ADD CONSTRAINT schools_status_check
    CHECK (status IN ('ACTIVE', 'DISABLED', 'PAUSED', 'SUSPENDED', 'DELETED'));
END $$;

COMMENT ON COLUMN public.schools.status IS
  'Platform lifecycle state. ACTIVE permits access; DISABLED/PAUSED/SUSPENDED block access; DELETED is a reversible archive that preserves all tenant data.';

NOTIFY pgrst, 'reload schema';
