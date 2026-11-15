-- Reconcile the two historical 202611150001 migrations and harden account integrity.
-- The old subject hierarchy migration shared its version with the school-logo
-- migration. This idempotent reconciliation migration reapplies BOTH feature
-- sets so a remote migration history that recorded either old file is safe.

-- Subject -> Topic -> Subtopic hierarchy for the global curriculum.
-- Existing subjects remain unchanged and automatically appear in the manager.
-- Topics and subtopics are created only when an authorised user adds them.

CREATE TABLE IF NOT EXISTS public.subject_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.subject_subtopics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.subject_topics(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Attach new lessons to the subject-level hierarchy without altering existing lesson records.
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS topic_id uuid REFERENCES public.subject_topics(id) ON DELETE SET NULL;
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS subtopic_id uuid REFERENCES public.subject_subtopics(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS lessons_topic_id_idx ON public.lessons(topic_id);
CREATE INDEX IF NOT EXISTS lessons_subtopic_id_idx ON public.lessons(subtopic_id);

CREATE INDEX IF NOT EXISTS subject_topics_subject_order_idx
  ON public.subject_topics(subject_id, sort_order, title);
CREATE INDEX IF NOT EXISTS subject_subtopics_topic_order_idx
  ON public.subject_subtopics(topic_id, sort_order, title);

CREATE UNIQUE INDEX IF NOT EXISTS subject_topics_unique_title
  ON public.subject_topics(subject_id, lower(regexp_replace(btrim(title), '\s+', ' ', 'g')));
CREATE UNIQUE INDEX IF NOT EXISTS subject_subtopics_unique_title
  ON public.subject_subtopics(topic_id, lower(regexp_replace(btrim(title), '\s+', ' ', 'g')));

ALTER TABLE public.subject_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subject_subtopics ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.subject_topics, public.subject_subtopics TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.subject_topics, public.subject_subtopics TO authenticated;

DROP POLICY IF EXISTS subject_topics_authenticated_read ON public.subject_topics;
CREATE POLICY subject_topics_authenticated_read
  ON public.subject_topics FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS subject_subtopics_authenticated_read ON public.subject_subtopics;
CREATE POLICY subject_subtopics_authenticated_read
  ON public.subject_subtopics FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS subject_topics_master_manage ON public.subject_topics;
CREATE POLICY subject_topics_master_manage
  ON public.subject_topics FOR ALL TO authenticated
  USING (public.is_master_super_admin())
  WITH CHECK (public.is_master_super_admin());

DROP POLICY IF EXISTS subject_subtopics_master_manage ON public.subject_subtopics;
CREATE POLICY subject_subtopics_master_manage
  ON public.subject_subtopics FOR ALL TO authenticated
  USING (public.is_master_super_admin())
  WITH CHECK (public.is_master_super_admin());

CREATE OR REPLACE FUNCTION public.set_subject_hierarchy_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS subject_topics_updated_at ON public.subject_topics;
CREATE TRIGGER subject_topics_updated_at
BEFORE UPDATE ON public.subject_topics
FOR EACH ROW EXECUTE FUNCTION public.set_subject_hierarchy_updated_at();

DROP TRIGGER IF EXISTS subject_subtopics_updated_at ON public.subject_subtopics;
CREATE TRIGGER subject_subtopics_updated_at
BEFORE UPDATE ON public.subject_subtopics
FOR EACH ROW EXECUTE FUNCTION public.set_subject_hierarchy_updated_at();

-- Allow only the Master Super Admin to upload or manage school logos.
-- Public logo reads are intentional so school branding can appear before login.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'school-logos',
  'school-logos',
  true,
  5242880,
  ARRAY['image/png','image/jpeg','image/webp','image/svg+xml']::text[]
)
ON CONFLICT (id) DO UPDATE
SET public = true,
    file_size_limit = 5242880,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS school_logos_public_read ON storage.objects;
DROP POLICY IF EXISTS school_logos_master_insert ON storage.objects;
DROP POLICY IF EXISTS school_logos_master_insert_guard ON storage.objects;
DROP POLICY IF EXISTS school_logos_master_update ON storage.objects;
DROP POLICY IF EXISTS school_logos_master_update_guard ON storage.objects;
DROP POLICY IF EXISTS school_logos_master_delete ON storage.objects;
DROP POLICY IF EXISTS school_logos_master_delete_guard ON storage.objects;

-- Logos are public branding assets. This policy grants read access only
-- to objects in the school-logos bucket.
CREATE POLICY school_logos_public_read
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (bucket_id = 'school-logos');

-- Upload permission: Master Super Admin only, and the first folder must
-- identify a real school. The restrictive guard prevents older broad
-- permissive Storage policies from bypassing this bucket's protection.
CREATE POLICY school_logos_master_insert
ON storage.objects
AS PERMISSIVE
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'school-logos'
  AND public.is_master_super_admin()
  AND EXISTS (
    SELECT 1
    FROM public.schools s
    WHERE s.id::text = (storage.foldername(name))[1]
  )
);

CREATE POLICY school_logos_master_insert_guard
ON storage.objects
AS RESTRICTIVE
FOR INSERT
TO authenticated
WITH CHECK (
  CASE
    WHEN bucket_id = 'school-logos' THEN
      public.is_master_super_admin()
      AND EXISTS (
        SELECT 1
        FROM public.schools s
        WHERE s.id::text = (storage.foldername(name))[1]
      )
    ELSE true
  END
);

CREATE POLICY school_logos_master_update
ON storage.objects
AS PERMISSIVE
FOR UPDATE
TO authenticated
USING (bucket_id = 'school-logos' AND public.is_master_super_admin())
WITH CHECK (bucket_id = 'school-logos' AND public.is_master_super_admin());

CREATE POLICY school_logos_master_update_guard
ON storage.objects
AS RESTRICTIVE
FOR UPDATE
TO authenticated
USING (
  CASE WHEN bucket_id = 'school-logos'
    THEN public.is_master_super_admin()
    ELSE true
  END
)
WITH CHECK (
  CASE WHEN bucket_id = 'school-logos'
    THEN public.is_master_super_admin()
    ELSE true
  END
);

CREATE POLICY school_logos_master_delete
ON storage.objects
AS PERMISSIVE
FOR DELETE
TO authenticated
USING (bucket_id = 'school-logos' AND public.is_master_super_admin());

CREATE POLICY school_logos_master_delete_guard
ON storage.objects
AS RESTRICTIVE
FOR DELETE
TO authenticated
USING (
  CASE WHEN bucket_id = 'school-logos'
    THEN public.is_master_super_admin()
    ELSE true
  END
);

NOTIFY pgrst, 'reload schema';

-- Account statuses used by the application. PENDING is learner approval;
-- SUSPENDED is an administrator-imposed access block.
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_status_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_status_check
  CHECK (status IN ('ACTIVE', 'DISABLED', 'PENDING', 'SUSPENDED'));

-- A platform master is a platform-level administrator, never a school tenant.
-- Repair existing master profile fields before enforcing the invariant.
UPDATE public.profiles
SET role = 'ADMIN',
    status = 'ACTIVE',
    school_id = NULL,
    permissions = '{}'::jsonb
WHERE platform_role = 'MASTER_SUPER_ADMIN';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_master_super_admin_identity_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_master_super_admin_identity_check
      CHECK (
        platform_role <> 'MASTER_SUPER_ADMIN'
        OR (role = 'ADMIN' AND status = 'ACTIVE' AND school_id IS NULL)
      );
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
