-- Mboineki LMS multi-tenant foundation.
-- Additive migration: preserve existing curriculum, lessons, profiles and classroom data.
-- The current single-school installation becomes the initial legacy tenant.

CREATE TABLE IF NOT EXISTS public.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  contact_email text,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAUSED','SUSPENDED')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS school_id uuid,
  ADD COLUMN IF NOT EXISTS platform_role text NOT NULL DEFAULT 'MEMBER',
  ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_platform_role_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_platform_role_check
      CHECK (platform_role IN ('MASTER_SUPER_ADMIN','SCHOOL_ADMIN','MEMBER'));
  END IF;
END $$;

INSERT INTO public.schools (name, slug, status)
VALUES ('Mboineki LMS — Existing School', 'mboineki-lms-existing', 'ACTIVE')
ON CONFLICT (slug) DO NOTHING;

DO $$
DECLARE
  legacy_school uuid;
BEGIN
  SELECT id INTO legacy_school
  FROM public.schools
  WHERE slug = 'mboineki-lms-existing';

  -- The existing owner account remains the sole platform master.
  UPDATE public.profiles
  SET role = 'ADMIN',
      platform_role = 'MASTER_SUPER_ADMIN',
      school_id = NULL,
      permissions = '{}'::jsonb,
      status = 'ACTIVE'
  WHERE lower(coalesce(email,'')) = 'julius.kaiza@gmail.com';

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE lower(coalesce(email,'')) = 'julius.kaiza@gmail.com'
      AND platform_role = 'MASTER_SUPER_ADMIN'
  ) THEN
    RAISE EXCEPTION 'The configured Master Super Admin profile julius.kaiza@gmail.com was not found. Check the existing profiles.email value before applying this migration.';
  END IF;

  -- Existing non-master accounts are retained in the initial tenant.
  UPDATE public.profiles
  SET school_id = legacy_school,
      platform_role = CASE
        WHEN upper(coalesce(role,'')) = 'ADMIN' THEN 'SCHOOL_ADMIN'
        ELSE 'MEMBER'
      END,
      permissions = CASE
        WHEN upper(coalesce(role,'')) = 'ADMIN' AND coalesce(permissions,'{}'::jsonb) = '{}'::jsonb THEN
          '{
            "manage_learners": true,
            "admit_learners": true,
            "manage_teachers": true,
            "manage_content": true,
            "grant_content_access": true,
            "liveStudio": true,
            "camera": true,
            "microphone": true,
            "screen": true,
            "chat": true,
            "whiteboard": true,
            "sharePlatform": true,
            "view_reports": true,
            "viewDashboard": true,
            "viewCurriculum": true,
            "viewLessons": true,
            "viewPaidLessons": true,
            "changePassword": true,
            "viewNotifications": true,
            "manage_school_settings": false
          }'::jsonb
        WHEN upper(coalesce(role,'')) = 'TUTOR' AND coalesce(permissions,'{}'::jsonb) = '{}'::jsonb THEN
          '{
            "viewCurriculum": true, "viewLessons": true, "viewPaidLessons": true,
            "createLessons": true, "editLessons": true, "deleteLessons": true,
            "liveStudio": true, "camera": true, "microphone": true,
            "screen": true, "chat": true, "whiteboard": true,
            "sharePlatform": true, "changePassword": true, "viewNotifications": true
          }'::jsonb
        ELSE coalesce(permissions,'{}'::jsonb)
      END
  WHERE lower(coalesce(email,'')) <> 'julius.kaiza@gmail.com'
     OR email IS NULL;

  UPDATE public.profiles SET permissions = '{}'::jsonb WHERE permissions IS NULL;
  ALTER TABLE public.profiles ALTER COLUMN permissions SET DEFAULT '{}'::jsonb;
  ALTER TABLE public.profiles ALTER COLUMN permissions SET NOT NULL;

  -- Tenant ownership for all existing lesson records.
  ALTER TABLE public.lessons
    ADD COLUMN IF NOT EXISTS school_id uuid;
  UPDATE public.lessons SET school_id = legacy_school WHERE school_id IS NULL;
END $$;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_school_id_fkey
  FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS profiles_school_id_idx ON public.profiles(school_id);
CREATE INDEX IF NOT EXISTS profiles_platform_role_idx ON public.profiles(platform_role);
CREATE INDEX IF NOT EXISTS lessons_school_id_idx ON public.lessons(school_id);

ALTER TABLE public.lessons
  ALTER COLUMN school_id SET NOT NULL;

ALTER TABLE public.lessons
  ADD CONSTRAINT lessons_school_id_fkey
  FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;

-- Existing classroom tables remain in place; add tenant ownership without
-- changing their existing columns or records.
DO $$
DECLARE
  table_name text;
  legacy_school uuid;
BEGIN
  SELECT id INTO legacy_school FROM public.schools WHERE slug='mboineki-lms-existing';
  FOREACH table_name IN ARRAY ARRAY['messages','lesson_hands'] LOOP
    IF to_regclass('public.' || table_name) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS school_id uuid', table_name);
      EXECUTE format('UPDATE public.%I SET school_id = $1 WHERE school_id IS NULL', table_name)
        USING legacy_school;
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN school_id SET NOT NULL', table_name);
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT',
        table_name, table_name || '_school_id_fkey'
      );
      EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(school_id)', table_name || '_school_id_idx', table_name);
    END IF;
  END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS public.learner_lesson_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  learner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (learner_id, lesson_id)
);

CREATE INDEX IF NOT EXISTS learner_lesson_access_school_idx
  ON public.learner_lesson_access(school_id, learner_id);

CREATE TABLE IF NOT EXISTS public.tenant_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tenant_audit_logs_school_created_idx
  ON public.tenant_audit_logs(school_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.is_master_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.platform_role = 'MASTER_SUPER_ADMIN'
      AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_school_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p.school_id
  FROM public.profiles p
  WHERE p.id = auth.uid()
    AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_school_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    LEFT JOIN public.schools s ON s.id = p.school_id
    WHERE p.id = auth.uid()
      AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
      AND (
        p.platform_role = 'MASTER_SUPER_ADMIN'
        OR (p.school_id IS NOT NULL AND upper(coalesce(s.status,'SUSPENDED')) = 'ACTIVE')
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.has_school_permission(permission_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    LEFT JOIN public.schools s ON s.id = p.school_id
    WHERE p.id = auth.uid()
      AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
      AND (
        p.platform_role = 'MASTER_SUPER_ADMIN'
        OR (
          p.school_id IS NOT NULL
          AND upper(coalesce(s.status,'SUSPENDED')) = 'ACTIVE'
          AND coalesce((p.permissions ->> permission_key)::boolean, false)
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.assign_current_school_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_school uuid;
  legacy_school uuid;
  master_actor boolean;
BEGIN
  SELECT school_id, platform_role = 'MASTER_SUPER_ADMIN'
    INTO actor_school, master_actor
  FROM public.profiles
  WHERE id = auth.uid();

  IF master_actor THEN
    IF NEW.school_id IS NULL THEN
      SELECT id INTO legacy_school FROM public.schools WHERE slug='mboineki-lms-existing';
      NEW.school_id := legacy_school;
    END IF;
  ELSE
    IF actor_school IS NULL THEN
      RAISE EXCEPTION 'Your account is not assigned to a school.';
    END IF;
    IF NEW.school_id IS NOT NULL AND NEW.school_id <> actor_school THEN
      RAISE EXCEPTION 'You cannot create or move records into another school.';
    END IF;
    NEW.school_id := actor_school;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lessons_assign_school_id ON public.lessons;
CREATE TRIGGER lessons_assign_school_id
BEFORE INSERT ON public.lessons
FOR EACH ROW EXECUTE FUNCTION public.assign_current_school_id();

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['messages','lesson_hands'] LOOP
    IF to_regclass('public.' || table_name) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', table_name || '_assign_school_id', table_name);
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.assign_current_school_id()',
        table_name || '_assign_school_id', table_name
      );
    END IF;
  END LOOP;
END $$;

-- Rebuild tenant-sensitive policies. Existing permissive policies must not
-- remain in place because PostgreSQL combines permissive policies with OR.
DO $$
DECLARE
  table_name text;
  policy_row record;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'profiles','schools','lessons','messages','lesson_hands','platform_config',
    'learner_lesson_access','tenant_audit_logs',
    'education_levels','classes','subjects'
  ] LOOP
    IF to_regclass('public.' || table_name) IS NOT NULL THEN
      FOR policy_row IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname='public' AND tablename=table_name
      LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', policy_row.policyname, table_name);
      END LOOP;
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    END IF;
  END LOOP;
END $$;

-- Profiles are readable only by their owner, the platform master, or authorised
-- managers inside the same school. Profile writes go through the Edge Function.
CREATE POLICY profiles_tenant_select
ON public.profiles FOR SELECT TO authenticated
USING (
  id = auth.uid()
  OR public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND (
      public.has_school_permission('manage_learners')
      OR public.has_school_permission('manage_teachers')
      OR public.has_school_permission('admit_learners')
      OR public.has_school_permission('grant_content_access')
    )
  )
);

CREATE POLICY platform_config_public_read
ON public.platform_config FOR SELECT TO anon, authenticated
USING (true);

CREATE POLICY platform_config_master_write
ON public.platform_config FOR ALL TO authenticated
USING (public.is_master_super_admin())
WITH CHECK (public.is_master_super_admin());

CREATE POLICY schools_tenant_select
ON public.schools FOR SELECT TO authenticated
USING (
  public.is_master_super_admin()
  OR (id = public.current_user_school_id() AND public.is_active_school_member())
);

-- Global curriculum remains shared and centrally managed by the Master Super Admin.
DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['education_levels','classes','subjects'] LOOP
    IF to_regclass('public.' || table_name) IS NOT NULL THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_active_school_member() OR public.is_master_super_admin())',
        table_name || '_authenticated_read', table_name
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.is_master_super_admin()) WITH CHECK (public.is_master_super_admin())',
        table_name || '_master_write', table_name
      );
    END IF;
  END LOOP;
END $$;

CREATE POLICY lessons_tenant_read
ON public.lessons FOR SELECT TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND (
      upper(coalesce(access,'FREE')) <> 'PAID'
      OR public.has_school_permission('manage_content')
      OR public.has_school_permission('viewPaidLessons')
      OR public.has_school_permission('grant_content_access')
      OR EXISTS (
        SELECT 1
        FROM public.learner_lesson_access a
        WHERE a.lesson_id = lessons.id
          AND a.learner_id = auth.uid()
          AND a.school_id = lessons.school_id
          AND a.enabled = true
      )
    )
  )
);

CREATE POLICY lessons_tenant_insert
ON public.lessons FOR INSERT TO authenticated
WITH CHECK (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND (
      public.has_school_permission('manage_content')
      OR public.has_school_permission('createLessons')
    )
  )
);

CREATE POLICY lessons_tenant_update
ON public.lessons FOR UPDATE TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND (public.has_school_permission('manage_content') OR public.has_school_permission('editLessons'))
  )
)
WITH CHECK (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND (public.has_school_permission('manage_content') OR public.has_school_permission('editLessons'))
  )
);

CREATE POLICY lessons_tenant_delete
ON public.lessons FOR DELETE TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND (public.has_school_permission('manage_content') OR public.has_school_permission('deleteLessons'))
  )
);

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['messages','lesson_hands'] LOOP
    IF to_regclass('public.' || table_name) IS NOT NULL THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_master_super_admin() OR (school_id = public.current_user_school_id() AND public.is_active_school_member()))',
        table_name || '_tenant_read', table_name
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_master_super_admin() OR (school_id = public.current_user_school_id() AND public.is_active_school_member()))',
        table_name || '_tenant_insert', table_name
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.is_master_super_admin() OR (school_id = public.current_user_school_id() AND public.is_active_school_member())) WITH CHECK (public.is_master_super_admin() OR (school_id = public.current_user_school_id() AND public.is_active_school_member()))',
        table_name || '_tenant_update', table_name
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_master_super_admin() OR (school_id = public.current_user_school_id() AND public.is_active_school_member()))',
        table_name || '_tenant_delete', table_name
      );
    END IF;
  END LOOP;
END $$;

ALTER TABLE public.learner_lesson_access ENABLE ROW LEVEL SECURITY;

CREATE POLICY learner_lesson_access_read
ON public.learner_lesson_access FOR SELECT TO authenticated
USING (
  public.is_master_super_admin()
  OR learner_id = auth.uid()
  OR (
    school_id = public.current_user_school_id()
    AND public.has_school_permission('grant_content_access')
  )
);

CREATE POLICY learner_lesson_access_insert
ON public.learner_lesson_access FOR INSERT TO authenticated
WITH CHECK (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.has_school_permission('grant_content_access')
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = learner_lesson_access.learner_id
        AND p.school_id = learner_lesson_access.school_id
        AND upper(coalesce(p.role,'')) IN ('STUDENT','STUDENT_FREE')
    )
    AND EXISTS (
      SELECT 1 FROM public.lessons l
      WHERE l.id = learner_lesson_access.lesson_id AND l.school_id = learner_lesson_access.school_id
    )
  )
);

CREATE POLICY learner_lesson_access_update
ON public.learner_lesson_access FOR UPDATE TO authenticated
USING (
  public.is_master_super_admin()
  OR (school_id = public.current_user_school_id() AND public.has_school_permission('grant_content_access'))
)
WITH CHECK (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.has_school_permission('grant_content_access')
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = learner_lesson_access.learner_id AND p.school_id = learner_lesson_access.school_id AND upper(coalesce(p.role,'')) IN ('STUDENT','STUDENT_FREE'))
    AND EXISTS (SELECT 1 FROM public.lessons l WHERE l.id = learner_lesson_access.lesson_id AND l.school_id = learner_lesson_access.school_id)
  )
);

CREATE POLICY learner_lesson_access_delete
ON public.learner_lesson_access FOR DELETE TO authenticated
USING (
  public.is_master_super_admin()
  OR (school_id = public.current_user_school_id() AND public.has_school_permission('grant_content_access'))
);

CREATE POLICY tenant_audit_logs_read
ON public.tenant_audit_logs FOR SELECT TO authenticated
USING (
  public.is_master_super_admin()
  OR (school_id = public.current_user_school_id() AND public.has_school_permission('view_reports'))
);

-- Private Realtime topics are tenant-scoped. The permissive policy grants
-- the channel operations; the restrictive guard prevents any older broad
-- permissive policy from crossing school boundaries.
CREATE OR REPLACE FUNCTION public.can_access_mboineki_realtime_topic()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT (
    (
      realtime.topic() LIKE 'lms-chat-%'
      OR realtime.topic() LIKE 'lms-media-%'
    )
    AND (
      public.is_master_super_admin()
      OR EXISTS (
        SELECT 1
        FROM public.profiles p
        JOIN public.schools s ON s.id = p.school_id
        WHERE p.id = auth.uid()
          AND p.school_id IS NOT NULL
          AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
          AND upper(coalesce(s.status,'SUSPENDED')) = 'ACTIVE'
          AND (
            realtime.topic() LIKE ('lms-chat-' || p.school_id::text || '-%')
            OR realtime.topic() LIKE ('lms-media-' || p.school_id::text || '-%')
          )
      )
    )
  );
$$;

ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mboineki_realtime_tenant_allow ON realtime.messages;
DROP POLICY IF EXISTS mboineki_realtime_tenant_guard ON realtime.messages;
DROP POLICY IF EXISTS mboineki_realtime_deny_anon ON realtime.messages;

CREATE POLICY mboineki_realtime_tenant_allow
ON realtime.messages AS PERMISSIVE
FOR ALL TO authenticated
USING (public.can_access_mboineki_realtime_topic())
WITH CHECK (public.can_access_mboineki_realtime_topic());

CREATE POLICY mboineki_realtime_tenant_guard
ON realtime.messages AS RESTRICTIVE
FOR ALL TO authenticated
USING (
  CASE
    WHEN realtime.topic() LIKE 'lms-chat-%' OR realtime.topic() LIKE 'lms-media-%'
      THEN public.can_access_mboineki_realtime_topic()
    ELSE true
  END
)
WITH CHECK (
  CASE
    WHEN realtime.topic() LIKE 'lms-chat-%' OR realtime.topic() LIKE 'lms-media-%'
      THEN public.can_access_mboineki_realtime_topic()
    ELSE true
  END
);

CREATE POLICY mboineki_realtime_deny_anon
ON realtime.messages AS RESTRICTIVE
FOR ALL TO anon
USING (
  NOT (realtime.topic() LIKE 'lms-chat-%' OR realtime.topic() LIKE 'lms-media-%')
)
WITH CHECK (
  NOT (realtime.topic() LIKE 'lms-chat-%' OR realtime.topic() LIKE 'lms-media-%')
);

GRANT SELECT, INSERT ON realtime.messages TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_mboineki_realtime_topic() TO authenticated;

-- Storage files use the school UUID as their first folder. The old global folder
-- remains accessible only to the original tenant to preserve existing assets.
DROP POLICY IF EXISTS "Authenticated users can upload classroom assets" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can read classroom assets" ON storage.objects;

CREATE POLICY classroom_assets_tenant_upload
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'classroom-assets'
  AND (
    public.is_master_super_admin()
    OR (
      (storage.foldername(name))[1] = public.current_user_school_id()::text
      AND public.is_active_school_member()
    )
    OR (
      (storage.foldername(name))[1] = 'global-classroom'
      AND public.current_user_school_id() = (SELECT id FROM public.schools WHERE slug='mboineki-lms-existing')
      AND public.is_active_school_member()
    )
  )
);

CREATE POLICY classroom_assets_tenant_read
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'classroom-assets'
  AND (
    public.is_master_super_admin()
    OR (
      (storage.foldername(name))[1] = public.current_user_school_id()::text
      AND public.is_active_school_member()
    )
    OR (
      (storage.foldername(name))[1] = 'global-classroom'
      AND public.current_user_school_id() = (SELECT id FROM public.schools WHERE slug='mboineki-lms-existing')
      AND public.is_active_school_member()
    )
  )
);

-- Explicit API privileges for the new tenant tables. RLS remains the authority boundary.
GRANT SELECT ON public.schools TO authenticated;
GRANT ALL ON public.schools, public.tenant_audit_logs, public.learner_lesson_access, public.profiles TO service_role;
GRANT SELECT ON public.tenant_audit_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learner_lesson_access TO authenticated;
GRANT SELECT ON public.platform_config TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_master_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_school_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_school_member() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_school_permission(text) TO authenticated;

COMMENT ON TABLE public.schools IS 'Independent tenant schools managed by the Mboineki LMS platform master.';
COMMENT ON COLUMN public.profiles.platform_role IS 'Platform hierarchy role: MASTER_SUPER_ADMIN, SCHOOL_ADMIN or MEMBER. The existing role column remains the LMS role.';
COMMENT ON COLUMN public.profiles.permissions IS 'Per-account permissions. School-admin permissions are granted only by the platform master.';

NOTIFY pgrst, 'reload schema';
