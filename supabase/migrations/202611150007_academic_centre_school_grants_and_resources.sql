-- Mboineki LMS: explicit Master Super Admin control of the Academic Centre and private weekly resources.
-- Schools are disabled by default. Existing academic records are preserved.
CREATE TABLE IF NOT EXISTS public.school_academic_centre_access (
  school_id uuid PRIMARY KEY REFERENCES public.schools(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  granted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.school_academic_centre_access ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS academic_centre_access_master_all ON public.school_academic_centre_access;
CREATE POLICY academic_centre_access_master_all ON public.school_academic_centre_access
  FOR ALL TO authenticated USING (public.is_master_super_admin())
  WITH CHECK (public.is_master_super_admin());
DROP POLICY IF EXISTS academic_centre_access_school_read ON public.school_academic_centre_access;
CREATE POLICY academic_centre_access_school_read ON public.school_academic_centre_access
  FOR SELECT TO authenticated USING (
    enabled AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id=auth.uid() AND p.school_id=school_academic_centre_access.school_id
        AND upper(coalesce(p.status,'ACTIVE'))='ACTIVE'
    )
  );

CREATE OR REPLACE FUNCTION public.academic_school_enabled(p_school_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
  SELECT public.is_master_super_admin() OR EXISTS (
    SELECT 1 FROM public.school_academic_centre_access a
    JOIN public.schools s ON s.id=a.school_id AND s.status='ACTIVE'
    WHERE a.school_id=p_school_id AND a.enabled=true
  );
$$;

CREATE OR REPLACE FUNCTION public.academic_can_manage(p_school_id uuid, p_permission text DEFAULT 'manage_academic_terms')
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
  SELECT public.is_master_super_admin() OR (
    public.academic_school_enabled(p_school_id) AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id=auth.uid() AND p.school_id=p_school_id
        AND upper(coalesce(p.status,'ACTIVE'))='ACTIVE'
        AND (
          (p.platform_role='SCHOOL_ADMIN' AND p.role='ADMIN' AND coalesce((p.permissions->>p_permission)::boolean,false))
          OR (p.role='TUTOR' AND coalesce((p.permissions->>p_permission)::boolean,false))
        )
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.academic_is_school_member(p_school_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=public,pg_temp AS $$
  SELECT public.is_master_super_admin() OR (
    public.academic_school_enabled(p_school_id) AND EXISTS (
      SELECT 1 FROM public.profiles p
      JOIN public.schools s ON s.id=p.school_id AND s.status='ACTIVE'
      WHERE p.id=auth.uid() AND p.school_id=p_school_id
        AND upper(coalesce(p.status,'ACTIVE'))='ACTIVE'
    )
  );
$$;

-- Private files attached to weekly learning divisions (documents, audio, video, images).
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('academic-weekly-resources','academic-weekly-resources',false,104857600,ARRAY[
  'application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain','text/html','text/csv','application/octet-stream','image/png','image/jpeg','image/webp','audio/mpeg','audio/mp4','audio/ogg',
  'video/mp4','video/webm','video/ogg'
])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=104857600,allowed_mime_types=EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS academic_weekly_resource_upload ON storage.objects;
CREATE POLICY academic_weekly_resource_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id='academic-weekly-resources' AND (
    (storage.foldername(name))[1]='global' AND public.is_master_super_admin()
    OR public.is_master_super_admin()
    OR (storage.foldername(name))[1]=public.current_user_school_id()::text
       AND public.academic_can_manage(public.current_user_school_id(),'manage_weekly_content')
  )
);
DROP POLICY IF EXISTS academic_weekly_resource_read ON storage.objects;
CREATE POLICY academic_weekly_resource_read ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id='academic-weekly-resources' AND (
    public.is_master_super_admin()
    OR ((storage.foldername(name))[1]='global' AND public.academic_is_school_member(public.current_user_school_id()))
    OR (storage.foldername(name))[1]=public.current_user_school_id()::text
       AND public.academic_is_school_member(public.current_user_school_id())
  )
);
DROP POLICY IF EXISTS academic_weekly_resource_delete ON storage.objects;
CREATE POLICY academic_weekly_resource_delete ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id='academic-weekly-resources' AND (
    public.is_master_super_admin()
    OR (storage.foldername(name))[1]=public.current_user_school_id()::text
       AND public.academic_can_manage(public.current_user_school_id(),'manage_weekly_content')
  )
);

-- Reapply the global catalogue policies so non-enabled schools cannot enumerate
-- academic content through the API before the Master Super Admin grants access.
DROP POLICY IF EXISTS academic_terms_read ON public.academic_terms;
CREATE POLICY academic_terms_read ON public.academic_terms FOR SELECT TO authenticated
USING (public.is_master_super_admin() OR (
  status='PUBLISHED' AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id=auth.uid() AND public.academic_school_enabled(p.school_id)
  )
));
DROP POLICY IF EXISTS academic_term_weeks_read ON public.academic_term_weeks;
CREATE POLICY academic_term_weeks_read ON public.academic_term_weeks FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.academic_terms t
  WHERE t.id=term_id AND (
    public.is_master_super_admin() OR (
      t.status='PUBLISHED' AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id=auth.uid() AND public.academic_school_enabled(p.school_id)
      )
    )
  )
));
DROP POLICY IF EXISTS academic_week_items_read ON public.academic_week_items;
CREATE POLICY academic_week_items_read ON public.academic_week_items FOR SELECT TO authenticated
USING (is_published AND EXISTS (
  SELECT 1 FROM public.academic_term_weeks w
  JOIN public.academic_terms t ON t.id=w.term_id
  WHERE w.id=week_id AND (
    public.is_master_super_admin() OR (
      t.status='PUBLISHED' AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id=auth.uid() AND public.academic_school_enabled(p.school_id)
      )
    )
  )
));

-- A learner's own report is still school-scoped and must not remain accessible
-- after the school's Academic Centre grant is revoked.
DROP POLICY IF EXISTS academic_documents_read ON public.academic_documents;
CREATE POLICY academic_documents_read ON public.academic_documents FOR SELECT TO authenticated
USING (
  public.academic_is_school_member(school_id) AND (
    learner_id=auth.uid()
    OR public.academic_can_manage(school_id,'view_academic_results')
    OR public.academic_can_manage(school_id,'manage_results')
  )
);
