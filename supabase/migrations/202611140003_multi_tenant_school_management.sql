-- Mboineki LMS multi-tenant foundation.
-- Additive to existing curriculum and classroom tables; no existing lessons or users are deleted.

CREATE TABLE IF NOT EXISTS public.platform_super_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.platform_super_admins (user_id)
SELECT id FROM auth.users WHERE lower(email) = 'julius.kaiza@gmail.com'
ON CONFLICT (user_id) DO NOTHING;

DO $
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.platform_super_admins) THEN
    RAISE EXCEPTION 'The configured master administrator julius.kaiza@gmail.com was not found in Supabase Auth. Create or verify that account before applying this migration.';
  END IF;
END $;

CREATE TABLE IF NOT EXISTS public.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','ARCHIVED')),
  contact_email text,
  contact_phone text,
  address text,
  admin_permissions jsonb NOT NULL DEFAULT '{
    "can_invite_learners": true,
    "can_invite_teachers": false,
    "can_manage_learners": true,
    "can_manage_content_access": true,
    "can_manage_lessons": true,
    "can_manage_curriculum": false,
    "can_view_reports": true,
    "can_view_curriculum": true,
    "can_view_lessons": true,
    "can_view_paid_lessons": true,
    "can_change_password": true,
    "can_use_live_studio": false,
    "can_use_camera": false,
    "can_use_microphone": false,
    "can_share_screen": false,
    "can_use_whiteboard": false,
    "can_use_chat": false,
    "can_share_platform": false
  }'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.schools (id,name,slug,status)
VALUES ('00000000-0000-4000-8000-000000000001','Mboineki LMS - Existing Accounts','mboineki-existing-accounts','ACTIVE')
ON CONFLICT (id) DO NOTHING;

UPDATE public.schools
SET admin_permissions = '{
  "can_invite_learners": true,
  "can_invite_teachers": false,
  "can_manage_learners": true,
  "can_manage_content_access": true,
  "can_manage_lessons": true,
  "can_manage_curriculum": false,
  "can_view_reports": true,
  "can_view_curriculum": true,
  "can_view_lessons": true,
  "can_view_paid_lessons": true,
  "can_change_password": true,
  "can_use_live_studio": false,
  "can_use_camera": false,
  "can_use_microphone": false,
  "can_share_screen": false,
  "can_use_whiteboard": false,
  "can_use_chat": false,
  "can_share_platform": false
}'::jsonb || admin_permissions;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS school_id uuid REFERENCES public.schools(id),
  ADD COLUMN IF NOT EXISTS content_access_enabled boolean NOT NULL DEFAULT true;

UPDATE public.profiles p
SET school_id = '00000000-0000-4000-8000-000000000001'
WHERE p.school_id IS NULL
  AND lower(coalesce(p.email,'')) <> 'julius.kaiza@gmail.com';

UPDATE public.profiles SET school_id = NULL WHERE lower(coalesce(email,'')) = 'julius.kaiza@gmail.com';

ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS school_id uuid REFERENCES public.schools(id);
CREATE INDEX IF NOT EXISTS profiles_school_id_idx ON public.profiles(school_id);
CREATE INDEX IF NOT EXISTS lessons_school_id_idx ON public.lessons(school_id);
-- Existing lessons remain global/shared learning resources. New lessons can be school-owned.

CREATE TABLE IF NOT EXISTS public.school_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.is_platform_super_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, auth
AS $$
  SELECT EXISTS (SELECT 1 FROM public.platform_super_admins sa WHERE sa.user_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.current_school_id()
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT p.school_id FROM public.profiles p WHERE p.id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_school_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
    AND upper(coalesce(p.role,'')) = 'ADMIN'
    AND p.school_id IS NOT NULL
    AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE');
$$;

CREATE OR REPLACE FUNCTION public.is_active_school_member()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    LEFT JOIN public.schools s ON s.id = p.school_id
    WHERE p.id = auth.uid()
      AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
      AND (p.school_id IS NULL OR s.status = 'ACTIVE')
  );
$;

CREATE OR REPLACE FUNCTION public.has_school_permission(permission_key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_platform_super_admin() OR EXISTS (
    SELECT 1 FROM public.profiles p JOIN public.schools s ON s.id = p.school_id
    WHERE p.id = auth.uid() AND upper(coalesce(p.role,'')) = 'ADMIN'
      AND p.school_id IS NOT NULL
      AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE' AND s.status = 'ACTIVE'
      AND coalesce((s.admin_permissions ->> permission_key)::boolean, false)
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_lesson(target_lesson_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_platform_super_admin() OR EXISTS (
    SELECT 1 FROM public.lessons l JOIN public.profiles p ON p.id = auth.uid()
    LEFT JOIN public.schools s ON s.id = p.school_id
    WHERE l.id = target_lesson_id AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
      AND (p.school_id IS NULL OR s.status = 'ACTIVE')
      AND (l.school_id IS NULL OR l.school_id = p.school_id)
      AND (upper(coalesce(p.role,'')) <> 'STUDENT' OR p.content_access_enabled = true)
  );
$$;

CREATE OR REPLACE FUNCTION public.guard_profile_tenant_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF coalesce(current_setting('request.jwt.claim.role', true),'') = 'service_role'
     OR public.is_platform_super_admin() THEN
    RETURN NEW;
  END IF;
  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.school_id IS DISTINCT FROM OLD.school_id
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.content_access_enabled IS DISTINCT FROM OLD.content_access_enabled THEN
    RAISE EXCEPTION 'Role, school membership, account status and learning access must be changed through an authorized school-management action.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_guard_tenant_fields ON public.profiles;
CREATE TRIGGER profiles_guard_tenant_fields BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_profile_tenant_fields();

ALTER TABLE public.platform_super_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS platform_super_admin_self_read ON public.platform_super_admins;
CREATE POLICY platform_super_admin_self_read ON public.platform_super_admins
FOR SELECT TO authenticated USING (user_id = auth.uid());

DO $$
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='schools'
  LOOP EXECUTE format('DROP POLICY IF EXISTS %I ON public.schools', pol.policyname); END LOOP;
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='profiles'
  LOOP EXECUTE format('DROP POLICY IF EXISTS %I ON public.profiles', pol.policyname); END LOOP;
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='lessons'
  LOOP EXECUTE format('DROP POLICY IF EXISTS %I ON public.lessons', pol.policyname); END LOOP;
END $$;

CREATE POLICY schools_read_scoped ON public.schools FOR SELECT TO authenticated
USING (public.is_platform_super_admin() OR id = public.current_school_id());
CREATE POLICY schools_root_manage ON public.schools FOR ALL TO authenticated
USING (public.is_platform_super_admin()) WITH CHECK (public.is_platform_super_admin());

CREATE POLICY profiles_read_scoped ON public.profiles FOR SELECT TO authenticated
USING (id = auth.uid() OR public.is_platform_super_admin()
  OR (public.is_school_admin() AND school_id = public.current_school_id()));
CREATE POLICY profiles_update_self ON public.profiles FOR UPDATE TO authenticated
USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY profiles_root_manage ON public.profiles FOR ALL TO authenticated
USING (public.is_platform_super_admin()) WITH CHECK (public.is_platform_super_admin());

-- Global platform settings are visible for initial branding/configuration,
-- but only the platform super administrator may change them.
DO $
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='platform_config'
  LOOP EXECUTE format('DROP POLICY IF EXISTS %I ON public.platform_config', pol.policyname); END LOOP;
END $;
CREATE POLICY platform_config_public_read ON public.platform_config
FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY platform_config_root_insert ON public.platform_config
FOR INSERT TO authenticated WITH CHECK (public.is_platform_super_admin());
CREATE POLICY platform_config_root_update ON public.platform_config
FOR UPDATE TO authenticated USING (public.is_platform_super_admin())
WITH CHECK (public.is_platform_super_admin());
CREATE POLICY platform_config_root_delete ON public.platform_config
FOR DELETE TO authenticated USING (public.is_platform_super_admin());

CREATE POLICY lessons_read_tenant ON public.lessons FOR SELECT TO authenticated
USING (public.is_platform_super_admin() OR (
  (school_id IS NULL OR school_id = public.current_school_id())
  AND EXISTS (SELECT 1 FROM public.profiles p LEFT JOIN public.schools s ON s.id = p.school_id
    WHERE p.id = auth.uid()
    AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
    AND (p.school_id IS NULL OR s.status = 'ACTIVE')
    AND (upper(coalesce(p.role,'')) <> 'STUDENT' OR p.content_access_enabled = true)
  )
));

CREATE POLICY lessons_insert_tenant ON public.lessons FOR INSERT TO authenticated
WITH CHECK (public.is_platform_super_admin() OR (
  school_id = public.current_school_id()
  AND (public.has_school_permission('can_manage_lessons')
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
      AND upper(coalesce(p.role,'')) = 'TUTOR' AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'))
));

CREATE POLICY lessons_update_tenant ON public.lessons FOR UPDATE TO authenticated
USING (public.is_platform_super_admin() OR (
  school_id = public.current_school_id()
  AND (public.has_school_permission('can_manage_lessons')
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
      AND upper(coalesce(p.role,'')) = 'TUTOR' AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'))
))
WITH CHECK (public.is_platform_super_admin() OR (
  school_id = public.current_school_id()
  AND (public.has_school_permission('can_manage_lessons')
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
      AND upper(coalesce(p.role,'')) = 'TUTOR' AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'))
));

CREATE POLICY lessons_delete_tenant ON public.lessons FOR DELETE TO authenticated
USING (public.is_platform_super_admin() OR (
  school_id = public.current_school_id()
  AND (public.has_school_permission('can_manage_lessons')
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid()
      AND upper(coalesce(p.role,'')) = 'TUTOR' AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'))
));

DO $$
DECLARE pol record;
BEGIN
  IF to_regclass('public.messages') IS NOT NULL THEN
    ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='messages'
    LOOP EXECUTE format('DROP POLICY IF EXISTS %I ON public.messages', pol.policyname); END LOOP;
    CREATE POLICY messages_read_tenant ON public.messages FOR SELECT TO authenticated
      USING (public.is_platform_super_admin() OR public.can_access_lesson(lesson_id));
    CREATE POLICY messages_insert_tenant ON public.messages FOR INSERT TO authenticated
      WITH CHECK (public.can_access_lesson(lesson_id));
    CREATE POLICY messages_delete_root ON public.messages FOR DELETE TO authenticated
      USING (public.is_platform_super_admin());
  END IF;
  IF to_regclass('public.lesson_hands') IS NOT NULL THEN
    ALTER TABLE public.lesson_hands ENABLE ROW LEVEL SECURITY;
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename='lesson_hands'
    LOOP EXECUTE format('DROP POLICY IF EXISTS %I ON public.lesson_hands', pol.policyname); END LOOP;
    CREATE POLICY lesson_hands_read_tenant ON public.lesson_hands FOR SELECT TO authenticated
      USING (public.is_platform_super_admin() OR public.can_access_lesson(lesson_id));
    CREATE POLICY lesson_hands_insert_tenant ON public.lesson_hands FOR INSERT TO authenticated
      WITH CHECK (public.can_access_lesson(lesson_id));
    CREATE POLICY lesson_hands_delete_root ON public.lesson_hands FOR DELETE TO authenticated
      USING (public.is_platform_super_admin());
  END IF;
END $$;

-- Curriculum remains shared across tenants. School administrators can modify it
-- only when the platform super administrator explicitly grants that permission.
DO $$
DECLARE t text; pol record;
BEGIN
  FOREACH t IN ARRAY ARRAY['education_levels','classes','subjects'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t
    LOOP EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, t); END LOOP;
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)', t || '_read_authenticated', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_platform_super_admin() OR public.has_school_permission(''can_manage_curriculum''))', t || '_insert_managers', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.is_platform_super_admin() OR public.has_school_permission(''can_manage_curriculum'')) WITH CHECK (public.is_platform_super_admin() OR public.has_school_permission(''can_manage_curriculum''))', t || '_update_managers', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_platform_super_admin() OR public.has_school_permission(''can_manage_curriculum''))', t || '_delete_managers', t);
  END LOOP;
END $$;

DROP POLICY IF EXISTS school_audit_read_scoped ON public.school_audit_logs;
CREATE POLICY school_audit_read_scoped ON public.school_audit_logs FOR SELECT TO authenticated
USING (public.is_platform_super_admin() OR school_id = public.current_school_id());

-- Realtime broadcasts and presence are private and scoped to a single school.
ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
DO $
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='realtime' AND tablename='messages'
  LOOP EXECUTE format('DROP POLICY IF EXISTS %I ON realtime.messages', pol.policyname); END LOOP;
END $;
CREATE POLICY lms_realtime_school_read ON realtime.messages
FOR SELECT TO authenticated
USING (
  public.is_platform_super_admin()
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN public.schools s ON s.id = p.school_id
    WHERE p.id = auth.uid()
      AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
      AND s.status = 'ACTIVE'
      AND (
        topic LIKE 'lms-chat-s' || replace(p.school_id::text,'-','') || '-%'
        OR topic LIKE 'lms-media-s' || replace(p.school_id::text,'-','') || '-%'
      )
  )
);
CREATE POLICY lms_realtime_school_write ON realtime.messages
FOR INSERT TO authenticated
WITH CHECK (
  public.is_platform_super_admin()
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN public.schools s ON s.id = p.school_id
    WHERE p.id = auth.uid()
      AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
      AND s.status = 'ACTIVE'
      AND (
        topic LIKE 'lms-chat-s' || replace(p.school_id::text,'-','') || '-%'
        OR topic LIKE 'lms-media-s' || replace(p.school_id::text,'-','') || '-%'
      )
  )
);

GRANT SELECT ON public.schools, public.profiles, public.platform_super_admins, public.school_audit_logs TO authenticated;
GRANT SELECT, INSERT ON realtime.messages TO authenticated;
GRANT SELECT ON public.platform_config TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.platform_config TO authenticated;

COMMENT ON TABLE public.schools IS 'Tenant organizations managed by the Mboineki LMS platform super administrator.';
COMMENT ON COLUMN public.profiles.school_id IS 'The tenant school that owns this account; NULL is reserved for platform-level accounts.';
COMMENT ON COLUMN public.profiles.content_access_enabled IS 'School-controlled switch for learner access to lessons and learning content.';
