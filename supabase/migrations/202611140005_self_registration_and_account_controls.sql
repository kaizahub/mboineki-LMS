-- Mboineki LMS: learner self-registration with central and school-level controls.
-- Additive migration. Existing schools, users, lessons and classroom data are retained.

-- Active school names are visible on the public registration form only.
-- Column privileges intentionally prevent public access to contact details or other school fields.
DROP POLICY IF EXISTS schools_public_active_registration_read ON public.schools;
CREATE POLICY schools_public_active_registration_read
ON public.schools FOR SELECT TO anon
USING (status = 'ACTIVE');

GRANT SELECT (id, name, status) ON public.schools TO anon;

-- Ensure the central platform settings record can persist the Master Super Admin's
-- registration switch. Existing settings are preserved.
ALTER TABLE public.platform_config
  ADD COLUMN IF NOT EXISTS settings jsonb;
UPDATE public.platform_config SET settings = '{}'::jsonb WHERE settings IS NULL;
ALTER TABLE public.platform_config
  ALTER COLUMN settings SET DEFAULT '{}'::jsonb,
  ALTER COLUMN settings SET NOT NULL;

-- Self-registration always creates a learner in PENDING state.
-- The existing auth.users profile trigger may create the first profile row;
-- this later-named trigger safely upserts the strict learner-only tenant values.
CREATE OR REPLACE FUNCTION public.handle_mboineki_self_registration()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  requested_school_text text;
  requested_school_id uuid;
  requested_school_name text;
  learner_name text;
  registration_enabled boolean := true;
BEGIN
  IF coalesce(NEW.raw_user_meta_data ->> 'registration_source', '') <> 'self' THEN
    RETURN NEW;
  END IF;

  -- Enforce the Master Super Admin's registration switch in the database,
  -- not only in the browser, so direct Auth API calls cannot bypass it.
  SELECT coalesce((settings ->> 'allowSignups')::boolean, true)
    INTO registration_enabled
  FROM public.platform_config
  WHERE id = 1;

  IF NOT coalesce(registration_enabled, true) THEN
    RAISE EXCEPTION 'New learner registrations are currently disabled by the platform administrator.';
  END IF;

  requested_school_text := coalesce(NEW.raw_user_meta_data ->> 'school_id', '');
  IF requested_school_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Choose a valid school before registering.';
  END IF;
  requested_school_id := requested_school_text::uuid;

  SELECT name INTO requested_school_name
  FROM public.schools
  WHERE id = requested_school_id AND status = 'ACTIVE';

  IF requested_school_name IS NULL THEN
    RAISE EXCEPTION 'The selected school is not active or is not accepting registrations.';
  END IF;

  learner_name := left(trim(coalesce(NEW.raw_user_meta_data ->> 'name', '')), 160);
  IF length(learner_name) < 2 THEN
    RAISE EXCEPTION 'Enter your full name.';
  END IF;

  INSERT INTO public.profiles (
    id, email, name, role, platform_role, school_id, status, permissions
  )
  VALUES (
    NEW.id,
    lower(coalesce(NEW.email, '')),
    learner_name,
    'STUDENT',
    'MEMBER',
    requested_school_id,
    'PENDING',
    '{}'::jsonb
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      name = EXCLUDED.name,
      role = 'STUDENT',
      platform_role = 'MEMBER',
      school_id = EXCLUDED.school_id,
      status = 'PENDING',
      permissions = '{}'::jsonb;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS zz_mboineki_self_registration_profile ON auth.users;
CREATE TRIGGER zz_mboineki_self_registration_profile
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_mboineki_self_registration();

-- An explicit per-learner decision overrides the default free/paid rule:
-- no row means free content is open and paid content is closed;
-- enabled=true grants either type; enabled=false denies either type.
DROP POLICY IF EXISTS lessons_tenant_read ON public.lessons;
CREATE POLICY lessons_tenant_read
ON public.lessons FOR SELECT TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND (
      EXISTS (
        SELECT 1
        FROM public.profiles manager_profile
        WHERE manager_profile.id = auth.uid()
          AND upper(coalesce(manager_profile.role, '')) IN ('ADMIN', 'TUTOR')
          AND (
            public.has_school_permission('viewLessons')
            OR public.has_school_permission('manage_content')
            OR public.has_school_permission('viewPaidLessons')
            OR public.has_school_permission('grant_content_access')
          )
      )
      OR EXISTS (
        SELECT 1
        FROM public.learner_lesson_access access_row
        WHERE access_row.lesson_id = lessons.id
          AND access_row.learner_id = auth.uid()
          AND access_row.school_id = lessons.school_id
          AND access_row.enabled = true
      )
      OR (
        upper(coalesce(access, 'FREE')) <> 'PAID'
        AND NOT EXISTS (
          SELECT 1
          FROM public.learner_lesson_access access_row
          WHERE access_row.lesson_id = lessons.id
            AND access_row.learner_id = auth.uid()
            AND access_row.school_id = lessons.school_id
        )
      )
    )
  )
);

GRANT EXECUTE ON FUNCTION public.handle_mboineki_self_registration() TO service_role;

COMMENT ON FUNCTION public.handle_mboineki_self_registration() IS
'Creates self-registered users as PENDING learners in one active school. School administrators or the platform master must activate them.';
