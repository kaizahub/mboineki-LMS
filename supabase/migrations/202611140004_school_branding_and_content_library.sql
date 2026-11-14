-- Mboineki LMS: school branding, delegated teacher permissions and content library.
-- Safe additive migration; preserves existing lessons, profiles and classroom records.

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS logo_path text;

CREATE TABLE IF NOT EXISTS public.content_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'GENERAL',
  file_name text NOT NULL,
  storage_path text NOT NULL UNIQUE,
  mime_type text NOT NULL,
  file_size bigint NOT NULL CHECK (file_size > 0),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','ARCHIVED')),
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);

CREATE INDEX IF NOT EXISTS content_resources_school_created_idx
  ON public.content_resources(school_id, created_at DESC);
CREATE INDEX IF NOT EXISTS content_resources_uploader_idx
  ON public.content_resources(uploaded_by, created_at DESC);
CREATE INDEX IF NOT EXISTS content_resources_status_idx
  ON public.content_resources(school_id, status);

ALTER TABLE public.content_resources ENABLE ROW LEVEL SECURITY;

-- A teacher's effective permissions are the intersection of their own grants
-- and the permissions the Master Super Admin delegated to at least one active
-- school administrator. Revoking the administrator's delegation takes effect
-- immediately without rewriting every teacher profile.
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
          AND (
            p.platform_role = 'SCHOOL_ADMIN'
            OR (
              upper(coalesce(p.role,'')) = 'TUTOR'
              AND EXISTS (
                SELECT 1 FROM public.profiles a
                WHERE a.school_id = p.school_id
                  AND a.platform_role = 'SCHOOL_ADMIN'
                  AND upper(coalesce(a.status,'ACTIVE')) = 'ACTIVE'
                  AND coalesce((a.permissions ->> permission_key)::boolean, false)
              )
            )
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.effective_school_permissions()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p.platform_role = 'MASTER_SUPER_ADMIN' THEN coalesce(p.permissions, '{}'::jsonb)
    WHEN upper(coalesce(p.role,'')) = 'TUTOR' THEN coalesce((
      SELECT jsonb_object_agg(k.key, to_jsonb(
        k.value = 'true'
        AND EXISTS (
          SELECT 1 FROM public.profiles a
          WHERE a.school_id = p.school_id
            AND a.platform_role = 'SCHOOL_ADMIN'
            AND upper(coalesce(a.status,'ACTIVE')) = 'ACTIVE'
            AND coalesce((a.permissions ->> k.key)::boolean, false)
        )
      ))
      FROM jsonb_each_text(coalesce(p.permissions, '{}'::jsonb)) AS k(key, value)
    ), '{}'::jsonb)
    ELSE coalesce(p.permissions, '{}'::jsonb)
  END
  FROM public.profiles p
  WHERE p.id = auth.uid()
    AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.has_school_permission(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.effective_school_permissions() TO authenticated;

DROP POLICY IF EXISTS content_resources_read ON public.content_resources;
CREATE POLICY content_resources_read
ON public.content_resources FOR SELECT TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND (
      uploaded_by = auth.uid()
      OR status = 'APPROVED'
      OR public.has_school_permission('viewLessons')
      OR public.has_school_permission('manage_school_content')
      OR public.has_school_permission('approve_content')
      OR public.has_school_permission('upload_content')
    )
  )
);

DROP POLICY IF EXISTS content_resources_insert ON public.content_resources;
CREATE POLICY content_resources_insert
ON public.content_resources FOR INSERT TO authenticated
WITH CHECK (
  uploaded_by = auth.uid()
  AND (storage.foldername(storage_path))[1] = school_id::text
  AND (storage.foldername(storage_path))[2] = uploaded_by::text
  AND (
    status = 'PENDING'
    OR public.is_master_super_admin()
    OR public.has_school_permission('publish_content')
    OR public.has_school_permission('manage_school_content')
  )
  AND (
    (public.is_master_super_admin() AND EXISTS (
      SELECT 1 FROM public.schools s WHERE s.id = content_resources.school_id
    ))
    OR (
      school_id = public.current_user_school_id()
      AND public.is_active_school_member()
      AND public.has_school_permission('upload_content')
    )
  )
);

DROP POLICY IF EXISTS content_resources_update ON public.content_resources;
CREATE POLICY content_resources_update
ON public.content_resources FOR UPDATE TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND (
      (uploaded_by = auth.uid() AND coalesce((auth.jwt() -> 'user_metadata' ->> 'platform_role'),'') = 'MASTER_SUPER_ADMIN')
      OR public.has_school_permission('manage_school_content')
      OR public.has_school_permission('approve_content')
      OR (uploaded_by = auth.uid() AND public.has_school_permission('edit_own_content'))
    )
  )
)
WITH CHECK (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND (
      public.has_school_permission('manage_school_content')
      OR public.has_school_permission('approve_content')
      OR (uploaded_by = auth.uid()
        AND (status = 'PENDING' OR public.has_school_permission('publish_content'))
        AND public.has_school_permission('edit_own_content'))
    )
  )
);

DROP POLICY IF EXISTS content_resources_delete ON public.content_resources;
CREATE POLICY content_resources_delete
ON public.content_resources FOR DELETE TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND (
      public.has_school_permission('manage_school_content')
      OR (uploaded_by = auth.uid() AND public.has_school_permission('delete_own_content'))
    )
  )
);

-- Private learning files; access is restricted by school folder and permission.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'school-content', 'school-content', false, 524288000,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain','text/csv',
    'audio/mpeg','audio/mp3','audio/wav','audio/ogg','audio/mp4','audio/aac',
    'video/mp4','video/webm','video/quicktime','video/x-msvideo',
    'image/jpeg','image/png','image/webp'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS school_content_upload ON storage.objects;
CREATE POLICY school_content_upload
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'school-content'
  AND (
    (public.is_master_super_admin() AND EXISTS (
      SELECT 1 FROM public.schools s WHERE s.id = (storage.foldername(name))[1]::uuid
    ))
    OR (
      (storage.foldername(name))[1] = public.current_user_school_id()::text
      AND (storage.foldername(name))[2] = auth.uid()::text
      AND public.is_active_school_member()
      AND public.has_school_permission('upload_content')
    )
  )
);

DROP POLICY IF EXISTS school_content_read ON storage.objects;
CREATE POLICY school_content_read
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'school-content'
  AND (
    public.is_master_super_admin()
    OR (
      (storage.foldername(name))[1] = public.current_user_school_id()::text
      AND public.is_active_school_member()
      AND (
        public.has_school_permission('viewLessons')
        OR public.has_school_permission('manage_school_content')
        OR public.has_school_permission('approve_content')
        OR (storage.foldername(name))[2] = auth.uid()::text
        OR EXISTS (
          SELECT 1 FROM public.content_resources r
          WHERE r.storage_path = name
            AND r.school_id = public.current_user_school_id()
            AND r.status = 'APPROVED'
        )
      )
    )
  )
);

DROP POLICY IF EXISTS school_content_update ON storage.objects;
CREATE POLICY school_content_update
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'school-content'
  AND (storage.foldername(name))[1] = public.current_user_school_id()::text
  AND (storage.foldername(name))[2] = auth.uid()::text
  AND public.has_school_permission('edit_own_content')
)
WITH CHECK (
  bucket_id = 'school-content'
  AND (storage.foldername(name))[1] = public.current_user_school_id()::text
  AND (storage.foldername(name))[2] = auth.uid()::text
);

DROP POLICY IF EXISTS school_content_delete ON storage.objects;
CREATE POLICY school_content_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'school-content'
  AND (storage.foldername(name))[1] = public.current_user_school_id()::text
  AND (
    public.is_master_super_admin()
    OR public.has_school_permission('manage_school_content')
    OR (
      (storage.foldername(name))[2] = auth.uid()::text
      AND public.has_school_permission('delete_own_content')
    )
  )
);

-- Public logos contain no private data. Only the platform master may upload or replace them.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('school-logos','school-logos',true,5242880,ARRAY['image/png','image/jpeg','image/webp'])
ON CONFLICT (id) DO UPDATE SET public=true,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS school_logo_master_upload ON storage.objects;
CREATE POLICY school_logo_master_upload
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id='school-logos'
  AND public.is_master_super_admin()
  AND EXISTS (SELECT 1 FROM public.schools s WHERE s.id::text=(storage.foldername(name))[1])
);

DROP POLICY IF EXISTS school_logo_master_update ON storage.objects;
CREATE POLICY school_logo_master_update
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id='school-logos' AND public.is_master_super_admin())
WITH CHECK (bucket_id='school-logos' AND public.is_master_super_admin());

DROP POLICY IF EXISTS school_logo_master_delete ON storage.objects;
CREATE POLICY school_logo_master_delete
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id='school-logos' AND public.is_master_super_admin());

DROP POLICY IF EXISTS school_logo_public_read ON storage.objects;
CREATE POLICY school_logo_public_read
ON storage.objects FOR SELECT TO anon, authenticated
USING (bucket_id='school-logos');

GRANT SELECT, INSERT, UPDATE, DELETE ON public.content_resources TO authenticated;
GRANT ALL ON public.content_resources TO service_role;
GRANT SELECT ON public.content_resources TO authenticated;


-- Record upload, review and deletion activity without relying on browser-side audit calls.
CREATE OR REPLACE FUNCTION public.log_school_content_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  action_name text;
  school uuid;
  target uuid;
  actor uuid;
  details_json jsonb;
BEGIN
  actor := auth.uid();
  IF TG_OP = 'INSERT' THEN
    action_name := 'content.uploaded';
    school := NEW.school_id;
    target := NEW.id;
    details_json := jsonb_build_object('title', NEW.title, 'file_name', NEW.file_name, 'status', NEW.status);
    INSERT INTO public.tenant_audit_logs(school_id, actor_id, action, target_id, details)
    VALUES (school, coalesce(actor, NEW.uploaded_by), action_name, target, details_json);
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    action_name := CASE WHEN OLD.status IS DISTINCT FROM NEW.status THEN 'content.reviewed' ELSE 'content.updated' END;
    school := NEW.school_id;
    target := NEW.id;
    details_json := jsonb_build_object('title', NEW.title, 'old_status', OLD.status, 'new_status', NEW.status);
    INSERT INTO public.tenant_audit_logs(school_id, actor_id, action, target_id, details)
    VALUES (school, actor, action_name, target, details_json);
    RETURN NEW;
  ELSE
    school := OLD.school_id;
    target := OLD.id;
    details_json := jsonb_build_object('title', OLD.title, 'file_name', OLD.file_name);
    INSERT INTO public.tenant_audit_logs(school_id, actor_id, action, target_id, details)
    VALUES (school, actor, 'content.deleted', target, details_json);
    RETURN OLD;
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS content_resources_audit_trigger ON public.content_resources;
CREATE TRIGGER content_resources_audit_trigger
AFTER INSERT OR UPDATE OR DELETE ON public.content_resources
FOR EACH ROW EXECUTE FUNCTION public.log_school_content_change();

COMMENT ON TABLE public.content_resources IS 'School-scoped learning resources uploaded by authorised teachers and managed by delegated school administrators.';
COMMENT ON COLUMN public.schools.logo_path IS 'Object path in the public school-logos bucket; only Master Super Admin may change it.';

NOTIFY pgrst, 'reload schema';
