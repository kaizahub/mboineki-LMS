-- Global/local learning resources and permanent, role-aware deletion controls.
-- Existing school resources and links are retained. A NULL school_id denotes a
-- Master Super Admin-owned global resource shared only through authorised spaces.

ALTER TABLE public.content_resources
  ALTER COLUMN school_id DROP NOT NULL;

ALTER TABLE public.learning_space_links
  ALTER COLUMN school_id DROP NOT NULL;

-- Owner markers let the UI explain why Master-owned uploads are protected.
-- The trigger, not the browser, determines ownership from the trusted profile.
ALTER TABLE public.content_resources
  ADD COLUMN IF NOT EXISTS uploaded_by_master boolean NOT NULL DEFAULT false;
ALTER TABLE public.learning_space_links
  ADD COLUMN IF NOT EXISTS created_by_master boolean NOT NULL DEFAULT false;

UPDATE public.content_resources r
SET uploaded_by_master = EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = r.uploaded_by AND p.platform_role = 'MASTER_SUPER_ADMIN'
);
UPDATE public.learning_space_links l
SET created_by_master = EXISTS (
  SELECT 1 FROM public.profiles p
  WHERE p.id = l.created_by AND p.platform_role = 'MASTER_SUPER_ADMIN'
);

CREATE OR REPLACE FUNCTION public.mark_learning_resource_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $
BEGIN
  NEW.uploaded_by_master := EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = NEW.uploaded_by AND p.platform_role = 'MASTER_SUPER_ADMIN'
  );
  RETURN NEW;
END;
$;

CREATE OR REPLACE FUNCTION public.mark_learning_link_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $
BEGIN
  NEW.created_by_master := EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = NEW.created_by AND p.platform_role = 'MASTER_SUPER_ADMIN'
  );
  RETURN NEW;
END;
$;

DROP TRIGGER IF EXISTS content_resources_owner_marker ON public.content_resources;
CREATE TRIGGER content_resources_owner_marker
BEFORE INSERT OR UPDATE OF uploaded_by ON public.content_resources
FOR EACH ROW EXECUTE FUNCTION public.mark_learning_resource_owner();

DROP TRIGGER IF EXISTS learning_space_links_owner_marker ON public.learning_space_links;
CREATE TRIGGER learning_space_links_owner_marker
BEFORE INSERT OR UPDATE OF created_by ON public.learning_space_links
FOR EACH ROW EXECUTE FUNCTION public.mark_learning_link_owner();

-- Prevent a school deletion from silently cascading away its curated links.
ALTER TABLE public.learning_space_links
  DROP CONSTRAINT IF EXISTS learning_space_links_school_id_fkey;
ALTER TABLE public.learning_space_links
  ADD CONSTRAINT learning_space_links_school_id_fkey
  FOREIGN KEY (school_id) REFERENCES public.schools(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS content_resources_global_space_idx
  ON public.content_resources(space_id, status, created_at DESC)
  WHERE school_id IS NULL;
CREATE INDEX IF NOT EXISTS learning_space_links_global_space_idx
  ON public.learning_space_links(space_id, status, created_at DESC)
  WHERE school_id IS NULL;

-- Uploaded files: global rows are visible to active members of schools that
-- have been authorised to use the global learning space.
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
      OR public.has_school_permission('view_school_spaces')
    )
    AND (space_id IS NULL OR public.can_access_learning_space(space_id, 'view'))
  )
  OR (
    school_id IS NULL
    AND status = 'APPROVED'
    AND space_id IS NOT NULL
    AND public.is_active_school_member()
    AND public.can_access_learning_space(space_id, 'view')
  )
);

DROP POLICY IF EXISTS content_resources_insert ON public.content_resources;
CREATE POLICY content_resources_insert
ON public.content_resources FOR INSERT TO authenticated
WITH CHECK (
  uploaded_by = auth.uid()
  AND (storage.foldername(storage_path))[2] = uploaded_by::text
  AND (
    (
      school_id IS NULL
      AND public.is_master_super_admin()
      AND (storage.foldername(storage_path))[1] = 'global'
      AND EXISTS (
        SELECT 1 FROM public.global_learning_spaces g
        WHERE g.id = space_id AND g.school_id IS NULL
      )
    )
    OR (
      school_id IS NOT NULL
      AND (storage.foldername(storage_path))[1] = school_id::text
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
    )
  )
  AND (space_id IS NULL OR public.can_access_learning_space(space_id, 'upload'))
);

-- Only a School Admin with explicit manage_school_content permission may
-- delete another user's school-local resource. Teacher/self-delete grants do
-- not bypass the administrator-only retention rule. Master uploads are locked
-- against every non-master deletion, including inside a school.
DROP POLICY IF EXISTS content_resources_delete ON public.content_resources;
CREATE POLICY content_resources_delete
ON public.content_resources FOR DELETE TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND EXISTS (
      SELECT 1 FROM public.profiles actor
      WHERE actor.id = auth.uid()
        AND actor.platform_role = 'SCHOOL_ADMIN'
        AND upper(coalesce(actor.role,'')) = 'ADMIN'
        AND upper(coalesce(actor.status,'ACTIVE')) = 'ACTIVE'
        AND coalesce((actor.permissions ->> 'manage_school_content')::boolean,false)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles owner_profile
      WHERE owner_profile.id = content_resources.uploaded_by
        AND owner_profile.platform_role = 'MASTER_SUPER_ADMIN'
    )
  )
);

-- Links are content too: retain them until an authorised administrator
-- explicitly removes them. Global links can only be created by the Master.
DROP POLICY IF EXISTS learning_space_links_read ON public.learning_space_links;
CREATE POLICY learning_space_links_read
ON public.learning_space_links FOR SELECT TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND public.can_access_learning_space(space_id, 'view')
    AND (
      status = 'APPROVED'
      OR created_by = auth.uid()
      OR public.has_school_permission('manage_school_content')
      OR public.has_school_permission('approve_content')
    )
  )
  OR (
    school_id IS NULL
    AND status = 'APPROVED'
    AND public.is_active_school_member()
    AND public.can_access_learning_space(space_id, 'view')
  )
);

DROP POLICY IF EXISTS learning_space_links_insert ON public.learning_space_links;
CREATE POLICY learning_space_links_insert
ON public.learning_space_links FOR INSERT TO authenticated
WITH CHECK (
  created_by = auth.uid()
  AND public.can_access_learning_space(space_id, 'upload')
  AND (
    (
      school_id IS NULL
      AND public.is_master_super_admin()
      AND EXISTS (
        SELECT 1 FROM public.global_learning_spaces g
        WHERE g.id = space_id AND g.school_id IS NULL
      )
    )
    OR (
      school_id = public.current_user_school_id()
      AND public.is_active_school_member()
      AND EXISTS (
        SELECT 1 FROM public.global_learning_spaces g
        WHERE g.id = space_id
          AND (g.school_id IS NULL OR g.school_id = school_id)
      )
    )
  )
);

DROP POLICY IF EXISTS learning_space_links_delete ON public.learning_space_links;
CREATE POLICY learning_space_links_delete
ON public.learning_space_links FOR DELETE TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND EXISTS (
      SELECT 1 FROM public.profiles actor
      WHERE actor.id = auth.uid()
        AND actor.platform_role = 'SCHOOL_ADMIN'
        AND upper(coalesce(actor.role,'')) = 'ADMIN'
        AND upper(coalesce(actor.status,'ACTIVE')) = 'ACTIVE'
        AND coalesce((actor.permissions ->> 'manage_school_content')::boolean,false)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles owner_profile
      WHERE owner_profile.id = learning_space_links.created_by
        AND owner_profile.platform_role = 'MASTER_SUPER_ADMIN'
    )
  )
);

-- Private physical file storage: allow the Master to upload either to a
-- school folder or the shared global folder. School admins cannot delete
-- Master-owned objects, regardless of which folder contains them.
DROP POLICY IF EXISTS school_content_upload ON storage.objects;
CREATE POLICY school_content_upload
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'school-content'
  AND (
    (
      public.is_master_super_admin()
      AND (
        (storage.foldername(name))[1] = 'global'
        OR EXISTS (
          SELECT 1 FROM public.schools s
          WHERE s.id::text = (storage.foldername(name))[1]
        )
      )
      AND (storage.foldername(name))[2] = auth.uid()::text
    )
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
    OR (
      (storage.foldername(name))[1] = 'global'
      AND public.is_active_school_member()
      AND EXISTS (
        SELECT 1 FROM public.content_resources r
        WHERE r.storage_path = name
          AND r.school_id IS NULL
          AND r.status = 'APPROVED'
          AND r.space_id IS NOT NULL
          AND public.can_access_learning_space(r.space_id, 'view')
      )
    )
  )
);

DROP POLICY IF EXISTS school_content_delete ON storage.objects;
CREATE POLICY school_content_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'school-content'
  AND (
    public.is_master_super_admin()
    OR (
      (storage.foldername(name))[1] = public.current_user_school_id()::text
      AND public.is_active_school_member()
      AND EXISTS (
        SELECT 1 FROM public.profiles actor
        WHERE actor.id = auth.uid()
          AND actor.platform_role = 'SCHOOL_ADMIN'
          AND upper(coalesce(actor.role,'')) = 'ADMIN'
          AND upper(coalesce(actor.status,'ACTIVE')) = 'ACTIVE'
          AND coalesce((actor.permissions ->> 'manage_school_content')::boolean,false)
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.profiles owner_profile
        WHERE owner_profile.id::text = (storage.foldername(name))[2]
          AND owner_profile.platform_role = 'MASTER_SUPER_ADMIN'
      )
    )
  )
);

COMMENT ON TABLE public.content_resources IS
  'Learning resources retained until explicit deletion by an authorised School Admin or the Master Super Admin. NULL school_id denotes a Master-owned global resource.';
COMMENT ON TABLE public.learning_space_links IS
  'Curated external learning links retained until explicit deletion by an authorised School Admin or the Master Super Admin. NULL school_id denotes a Master-owned global link.';

NOTIFY pgrst, 'reload schema';
