-- Mboineki LMS: Master-controlled school dashboards, global departments and learning laboratories.
-- Additive only: existing schools, users, lessons and content files are preserved.

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS dashboard_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS dashboard_settings jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.global_learning_spaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid REFERENCES public.schools(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL,
  space_type text NOT NULL DEFAULT 'DEPARTMENT'
    CHECK (space_type IN ('LIBRARY','LAB','DEPARTMENT','PODCAST','OTHER')),
  description text NOT NULL DEFAULT '',
  icon text NOT NULL DEFAULT '📚',
  is_active boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 100,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(name)) >= 2),
  CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

CREATE UNIQUE INDEX IF NOT EXISTS global_learning_spaces_global_slug_uidx
  ON public.global_learning_spaces(slug) WHERE school_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS global_learning_spaces_school_slug_uidx
  ON public.global_learning_spaces(school_id, slug) WHERE school_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS global_learning_spaces_active_sort_idx
  ON public.global_learning_spaces(is_active, sort_order, name);

CREATE TABLE IF NOT EXISTS public.school_learning_spaces (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  space_id uuid NOT NULL REFERENCES public.global_learning_spaces(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  authorised_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  authorised_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, space_id)
);

ALTER TABLE public.content_resources
  ADD COLUMN IF NOT EXISTS space_id uuid REFERENCES public.global_learning_spaces(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS resource_metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS content_resources_space_created_idx
  ON public.content_resources(space_id, created_at DESC);

-- Core workspaces are available to every existing school. The Master Super Admin
-- can subsequently disable or re-authorise any workspace for any school.
INSERT INTO public.global_learning_spaces
  (school_id, name, slug, space_type, description, icon, is_active, is_default, sort_order)
VALUES
  (NULL, 'Digital Library', 'digital-library', 'LIBRARY',
   'School books, notes, worksheets, examinations, videos, audio and office documents.', '📚', true, true, 10),
  (NULL, 'Digital Science Laboratory', 'science-lab', 'LAB',
   'Science practicals, experiment guides, simulations, demonstrations and laboratory media.', '🧪', true, true, 20),
  (NULL, 'Geography Laboratory', 'geography-lab', 'LAB',
   'Maps, atlases, fieldwork, geographical data, images and learning resources.', '🌍', true, true, 30)
ON CONFLICT DO NOTHING;

-- Ensure core spaces are enabled for all existing schools without overwriting
-- any previous Master Super Admin authorisation decisions.
INSERT INTO public.school_learning_spaces (school_id, space_id, enabled, authorised_at)
SELECT s.id, g.id, true, now()
FROM public.schools s
CROSS JOIN public.global_learning_spaces g
WHERE g.school_id IS NULL AND g.is_default = true
ON CONFLICT (school_id, space_id) DO NOTHING;

-- New schools receive the three core workspaces automatically. Other global
-- departments/labs remain disabled until the Master explicitly authorises them.
CREATE OR REPLACE FUNCTION public.seed_school_learning_spaces()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.school_learning_spaces (school_id, space_id, enabled, authorised_at)
  SELECT NEW.id, g.id, g.is_default, CASE WHEN g.is_default THEN now() ELSE NULL END
  FROM public.global_learning_spaces g
  WHERE g.school_id IS NULL AND g.is_active
  ON CONFLICT (school_id, space_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS schools_seed_learning_spaces ON public.schools;
CREATE TRIGGER schools_seed_learning_spaces
AFTER INSERT ON public.schools
FOR EACH ROW EXECUTE FUNCTION public.seed_school_learning_spaces();

-- Curated external resources complement uploaded files: virtual experiments,
-- interactive maps, reference atlases, podcasts and trusted video lessons.
CREATE TABLE IF NOT EXISTS public.learning_space_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  space_id uuid NOT NULL REFERENCES public.global_learning_spaces(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  url text NOT NULL CHECK (url ~* '^https://'),
  link_type text NOT NULL DEFAULT 'REFERENCE'
    CHECK (link_type IN ('SIMULATION','MAP','VIDEO','PODCAST','REFERENCE','VIRTUAL_LAB')),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING','APPROVED','REJECTED','ARCHIVED')),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS learning_space_links_school_space_idx
  ON public.learning_space_links(school_id, space_id, created_at DESC);
ALTER TABLE public.learning_space_links ENABLE ROW LEVEL SECURITY;

-- A newly-created global workspace is added to every school as disabled.
CREATE OR REPLACE FUNCTION public.seed_global_space_for_schools()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.school_id IS NULL THEN
    INSERT INTO public.school_learning_spaces (school_id, space_id, enabled)
    SELECT s.id, NEW.id, NEW.is_default
    FROM public.schools s
    ON CONFLICT (school_id, space_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS global_space_seed_schools ON public.global_learning_spaces;
CREATE TRIGGER global_space_seed_schools
AFTER INSERT ON public.global_learning_spaces
FOR EACH ROW EXECUTE FUNCTION public.seed_global_space_for_schools();

-- Resolve whether the signed-in account may use a particular workspace.
-- Global spaces require explicit school authorisation; local spaces are limited
-- to the school that created them. Master Super Admin always has full access.
CREATE OR REPLACE FUNCTION public.can_access_learning_space(
  requested_space_id uuid,
  capability text DEFAULT 'view'
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN public.is_master_super_admin() THEN true
    ELSE EXISTS (
      SELECT 1
      FROM public.global_learning_spaces g
      JOIN public.profiles p ON p.id = auth.uid()
      JOIN public.schools s ON s.id = p.school_id
      WHERE g.id = requested_space_id
        AND g.is_active = true
        AND upper(coalesce(p.status, 'ACTIVE')) = 'ACTIVE'
        AND upper(coalesce(s.status, 'SUSPENDED')) = 'ACTIVE'
        AND (
          (g.school_id IS NOT NULL AND g.school_id = p.school_id)
          OR
          (g.school_id IS NULL AND EXISTS (
            SELECT 1 FROM public.school_learning_spaces sl
            WHERE sl.school_id = p.school_id
              AND sl.space_id = g.id
              AND sl.enabled = true
          ))
        )
        AND CASE lower(coalesce(capability, 'view'))
          WHEN 'upload' THEN
            public.has_school_permission('upload_content')
            AND (
              public.has_school_permission('manage_learning_spaces')
              OR public.has_school_permission('manage_school_content')
              OR public.has_school_permission('manage_space_' || replace(g.slug, '-', '_'))
              OR public.has_school_permission('manage_space_other_departments')
            )
          WHEN 'manage' THEN
            public.has_school_permission('manage_learning_spaces')
            OR public.has_school_permission('manage_school_content')
            OR public.has_school_permission('manage_space_' || replace(g.slug, '-', '_'))
            OR public.has_school_permission('manage_space_other_departments')
          ELSE
            -- All active members of a school may view spaces the Master has
            -- enabled for that school. Resource rows still enforce publication
            -- and school permissions separately.
            true
        END
    )
  END;
$$;

GRANT EXECUTE ON FUNCTION public.can_access_learning_space(uuid, text) TO authenticated;

ALTER TABLE public.global_learning_spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_learning_spaces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS global_learning_spaces_read ON public.global_learning_spaces;
CREATE POLICY global_learning_spaces_read
ON public.global_learning_spaces FOR SELECT TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    is_active = true
    AND (
      school_id IS NULL
      OR school_id = public.current_user_school_id()
    )
  )
);

DROP POLICY IF EXISTS global_learning_spaces_insert ON public.global_learning_spaces;
CREATE POLICY global_learning_spaces_insert
ON public.global_learning_spaces FOR INSERT TO authenticated
WITH CHECK (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND public.has_school_permission('manage_learning_spaces')
    AND created_by = auth.uid()
  )
);

DROP POLICY IF EXISTS global_learning_spaces_update ON public.global_learning_spaces;
CREATE POLICY global_learning_spaces_update
ON public.global_learning_spaces FOR UPDATE TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND public.has_school_permission('manage_learning_spaces')
  )
)
WITH CHECK (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND public.has_school_permission('manage_learning_spaces')
  )
);

DROP POLICY IF EXISTS global_learning_spaces_delete ON public.global_learning_spaces;
CREATE POLICY global_learning_spaces_delete
ON public.global_learning_spaces FOR DELETE TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND public.has_school_permission('manage_learning_spaces')
  )
);

DROP POLICY IF EXISTS school_learning_spaces_read ON public.school_learning_spaces;
CREATE POLICY school_learning_spaces_read
ON public.school_learning_spaces FOR SELECT TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
  )
);

DROP POLICY IF EXISTS school_learning_spaces_master_insert ON public.school_learning_spaces;
CREATE POLICY school_learning_spaces_master_insert
ON public.school_learning_spaces FOR INSERT TO authenticated
WITH CHECK (public.is_master_super_admin());

DROP POLICY IF EXISTS school_learning_spaces_master_update ON public.school_learning_spaces;
CREATE POLICY school_learning_spaces_master_update
ON public.school_learning_spaces FOR UPDATE TO authenticated
USING (public.is_master_super_admin())
WITH CHECK (public.is_master_super_admin());

DROP POLICY IF EXISTS school_learning_spaces_master_delete ON public.school_learning_spaces;
CREATE POLICY school_learning_spaces_master_delete
ON public.school_learning_spaces FOR DELETE TO authenticated
USING (public.is_master_super_admin());

DROP POLICY IF EXISTS learning_space_links_read ON public.learning_space_links;
CREATE POLICY learning_space_links_read
ON public.learning_space_links FOR SELECT TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND public.can_access_learning_space(space_id, 'view')
    AND (status = 'APPROVED' OR created_by = auth.uid()
      OR public.has_school_permission('manage_school_content')
      OR public.has_school_permission('approve_content'))
  )
);

DROP POLICY IF EXISTS learning_space_links_insert ON public.learning_space_links;
CREATE POLICY learning_space_links_insert
ON public.learning_space_links FOR INSERT TO authenticated
WITH CHECK (
  created_by = auth.uid()
  AND public.can_access_learning_space(space_id, 'upload')
  AND (
    public.is_master_super_admin()
    OR (school_id = public.current_user_school_id()
      AND public.is_active_school_member()
      AND EXISTS (
        SELECT 1 FROM public.global_learning_spaces g
        WHERE g.id = space_id
          AND (g.school_id IS NULL OR g.school_id = school_id)
      ))
  )
);

DROP POLICY IF EXISTS learning_space_links_update ON public.learning_space_links;
CREATE POLICY learning_space_links_update
ON public.learning_space_links FOR UPDATE TO authenticated
USING (
  public.is_master_super_admin()
  OR (school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND (public.can_access_learning_space(space_id, 'manage') OR public.has_school_permission('approve_content')))
)
WITH CHECK (
  public.is_master_super_admin()
  OR (school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND (public.can_access_learning_space(space_id, 'manage') OR public.has_school_permission('approve_content')))
);

DROP POLICY IF EXISTS learning_space_links_delete ON public.learning_space_links;
CREATE POLICY learning_space_links_delete
ON public.learning_space_links FOR DELETE TO authenticated
USING (
  public.is_master_super_admin()
  OR (school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND public.can_access_learning_space(space_id, 'manage'))
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_space_links TO authenticated;

-- Extend the existing content-library policies with workspace authorisation.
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
);

DROP POLICY IF EXISTS content_resources_insert ON public.content_resources;
CREATE POLICY content_resources_insert
ON public.content_resources FOR INSERT TO authenticated
WITH CHECK (
  uploaded_by = auth.uid()
  AND (storage.foldername(storage_path))[1] = school_id::text
  AND (storage.foldername(storage_path))[2] = uploaded_by::text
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
  AND (space_id IS NULL OR public.can_access_learning_space(space_id, 'upload'))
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
      public.has_school_permission('manage_school_content')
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
      OR (
        uploaded_by = auth.uid()
        AND public.has_school_permission('edit_own_content')
      )
    )
    AND (space_id IS NULL OR public.can_access_learning_space(space_id, 'view'))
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

-- Preserve Master Super Admin's global control of private school files while
-- keeping school administrators confined to their own tenant.
DROP POLICY IF EXISTS school_content_update ON storage.objects;
CREATE POLICY school_content_update
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'school-content'
  AND (
    (public.is_master_super_admin() AND EXISTS (
      SELECT 1 FROM public.schools s
      WHERE s.id::text = (storage.foldername(name))[1]
    ))
    OR (
      (storage.foldername(name))[1] = public.current_user_school_id()::text
      AND public.is_active_school_member()
      AND (
        public.has_school_permission('manage_school_content')
        OR (
          (storage.foldername(name))[2] = auth.uid()::text
          AND public.has_school_permission('edit_own_content')
        )
      )
    )
  )
)
WITH CHECK (
  bucket_id = 'school-content'
  AND (
    (public.is_master_super_admin() AND EXISTS (
      SELECT 1 FROM public.schools s
      WHERE s.id::text = (storage.foldername(name))[1]
    ))
    OR (
      (storage.foldername(name))[1] = public.current_user_school_id()::text
      AND public.is_active_school_member()
    )
  )
);

DROP POLICY IF EXISTS school_content_delete ON storage.objects;
CREATE POLICY school_content_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'school-content'
  AND (
    (public.is_master_super_admin() AND EXISTS (
      SELECT 1 FROM public.schools s
      WHERE s.id::text = (storage.foldername(name))[1]
    ))
    OR (
      (storage.foldername(name))[1] = public.current_user_school_id()::text
      AND public.is_active_school_member()
      AND (
        public.has_school_permission('manage_school_content')
        OR (
          (storage.foldername(name))[2] = auth.uid()::text
          AND public.has_school_permission('delete_own_content')
        )
      )
    )
  )
);

-- Broaden supported educational media while keeping the bucket private.
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'application/pdf','application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/rtf','application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation',
  'text/plain','text/csv','text/markdown',
  'audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg',
  'audio/mp4','audio/aac','audio/flac','audio/webm','audio/x-m4a',
  'video/mp4','video/webm','video/quicktime','video/x-msvideo','video/mpeg',
  'image/jpeg','image/png','image/webp','image/gif'
]
WHERE id = 'school-content';

GRANT SELECT, INSERT, UPDATE, DELETE ON public.global_learning_spaces TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_learning_spaces TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.content_resources TO authenticated;

NOTIFY pgrst, 'reload schema';
