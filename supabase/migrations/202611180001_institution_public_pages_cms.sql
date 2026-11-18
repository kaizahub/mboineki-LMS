-- Mboineki LMS: institution-specific public website and page builder.
-- Additive only. Existing LMS tables, policies and learning workflows remain unchanged.

CREATE TABLE IF NOT EXISTS public.institution_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  slug text NOT NULL,
  title text NOT NULL,
  page_type text NOT NULL DEFAULT 'CUSTOM',
  status text NOT NULL DEFAULT 'DRAFT',
  summary text NOT NULL DEFAULT '',
  content jsonb NOT NULL DEFAULT '[]'::jsonb,
  background_url text,
  seo_title text,
  seo_description text,
  sort_order integer NOT NULL DEFAULT 100,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT institution_pages_slug_format CHECK (slug ~ '^[a-z0-9]+([-/][a-z0-9]+)*$'),
  CONSTRAINT institution_pages_status_check CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
  CONSTRAINT institution_pages_content_array CHECK (jsonb_typeof(content) = 'array'),
  CONSTRAINT institution_pages_title_length CHECK (char_length(title) BETWEEN 2 AND 160)
);

CREATE UNIQUE INDEX IF NOT EXISTS institution_pages_school_slug_uidx
  ON public.institution_pages (school_id, slug);
CREATE INDEX IF NOT EXISTS institution_pages_public_lookup_idx
  ON public.institution_pages (school_id, status, sort_order, title);
CREATE INDEX IF NOT EXISTS institution_pages_updated_idx
  ON public.institution_pages (school_id, updated_at DESC);

CREATE OR REPLACE FUNCTION public.set_institution_page_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.status = 'PUBLISHED' AND OLD.status IS DISTINCT FROM 'PUBLISHED' THEN
    NEW.published_at := now();
  ELSIF NEW.status <> 'PUBLISHED' THEN
    NEW.published_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS institution_pages_set_updated_at ON public.institution_pages;
CREATE TRIGGER institution_pages_set_updated_at
BEFORE UPDATE ON public.institution_pages
FOR EACH ROW EXECUTE FUNCTION public.set_institution_page_updated_at();

-- A single database-side authorization predicate is reused by table and
-- Storage policies. Browser role flags are never treated as authority.
CREATE OR REPLACE FUNCTION public.can_manage_institution_pages(p_school_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND upper(coalesce(p.status, 'ACTIVE')) = 'ACTIVE'
      AND (
        (
        upper(coalesce(p.platform_role, '')) = 'MASTER_SUPER_ADMIN'
        AND upper(coalesce(p.role, '')) = 'ADMIN'
      )
        OR (
          upper(coalesce(p.platform_role, '')) = 'SCHOOL_ADMIN'
          AND upper(coalesce(p.role, '')) = 'ADMIN'
          AND p.school_id = p_school_id
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.can_manage_institution_pages(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_manage_institution_pages(uuid) TO anon, authenticated;

ALTER TABLE public.institution_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS institution_pages_read_published ON public.institution_pages;
CREATE POLICY institution_pages_read_published
ON public.institution_pages
FOR SELECT
TO anon, authenticated
USING (
  (status = 'PUBLISHED' AND EXISTS (
    SELECT 1 FROM public.schools s
    WHERE s.id = institution_pages.school_id
      AND upper(coalesce(s.status, 'ACTIVE')) = 'ACTIVE'
  ))
  OR public.can_manage_institution_pages(school_id)
);

DROP POLICY IF EXISTS institution_pages_insert_admin ON public.institution_pages;
CREATE POLICY institution_pages_insert_admin
ON public.institution_pages
FOR INSERT
TO authenticated
WITH CHECK (
  public.can_manage_institution_pages(school_id)
  AND created_by = auth.uid()
);

DROP POLICY IF EXISTS institution_pages_update_admin ON public.institution_pages;
CREATE POLICY institution_pages_update_admin
ON public.institution_pages
FOR UPDATE
TO authenticated
USING (public.can_manage_institution_pages(school_id))
WITH CHECK (
  public.can_manage_institution_pages(school_id)
  AND updated_by = auth.uid()
);

DROP POLICY IF EXISTS institution_pages_delete_admin ON public.institution_pages;
CREATE POLICY institution_pages_delete_admin
ON public.institution_pages
FOR DELETE
TO authenticated
USING (public.can_manage_institution_pages(school_id));

GRANT SELECT ON public.institution_pages TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.institution_pages TO authenticated;

-- Public read-only media. Writes remain restricted to Master Super Admins
-- and the School Admin for the school UUID in the first storage path segment.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'institution-public-media',
  'institution-public-media',
  true,
  104857600,
  ARRAY[
    'image/jpeg','image/png','image/webp','image/gif',
    'audio/mpeg','audio/mp3','audio/mp4','audio/aac','audio/ogg','audio/wav','audio/webm',
    'video/mp4','video/webm','video/ogg','video/quicktime'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 104857600,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS institution_public_media_read ON storage.objects;
CREATE POLICY institution_public_media_read
ON storage.objects FOR SELECT
TO anon, authenticated
USING (bucket_id = 'institution-public-media');

DROP POLICY IF EXISTS institution_public_media_insert_admin ON storage.objects;
CREATE POLICY institution_public_media_insert_admin
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'institution-public-media'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  AND public.can_manage_institution_pages(((storage.foldername(name))[1])::uuid)
);

DROP POLICY IF EXISTS institution_public_media_update_admin ON storage.objects;
CREATE POLICY institution_public_media_update_admin
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'institution-public-media'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  AND public.can_manage_institution_pages(((storage.foldername(name))[1])::uuid)
)
WITH CHECK (
  bucket_id = 'institution-public-media'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  AND public.can_manage_institution_pages(((storage.foldername(name))[1])::uuid)
);

DROP POLICY IF EXISTS institution_public_media_delete_admin ON storage.objects;
CREATE POLICY institution_public_media_delete_admin
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'institution-public-media'
  AND (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
  AND public.can_manage_institution_pages(((storage.foldername(name))[1])::uuid)
);

-- New schools receive the same starter pages automatically.
CREATE OR REPLACE FUNCTION public.seed_default_institution_pages()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.institution_pages
    (school_id, slug, title, page_type, status, summary, content, sort_order)
  VALUES
    (NEW.id, 'home', 'Home', 'CUSTOM', 'DRAFT', 'Welcome to our institution.',
      '[{"type":"heading","title":"Welcome","body":""},{"type":"text","title":"Welcome message","body":"Introduce your institution and share important information with visitors."}]'::jsonb, 0),
    (NEW.id, 'about', 'About Us', 'ABOUT', 'DRAFT', 'Learn about our institution.',
      '[{"type":"heading","title":"About our institution","body":""},{"type":"text","title":"Our story","body":"Add your institution''s history, mission, vision and values here."}]'::jsonb, 10),
    (NEW.id, 'contact', 'Contact Us', 'CONTACT', 'DRAFT', 'Get in touch with our institution.',
      '[{"type":"heading","title":"Contact our institution","body":""},{"type":"text","title":"Contact details","body":"Add your address, telephone numbers, email address and office hours here."}]'::jsonb, 20)
  ON CONFLICT (school_id, slug) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS schools_seed_institution_pages ON public.schools;
CREATE TRIGGER schools_seed_institution_pages
AFTER INSERT ON public.schools
FOR EACH ROW EXECUTE FUNCTION public.seed_default_institution_pages();

-- Give every existing institution a ready-to-edit About and Contact draft.
-- Drafts are not publicly visible until an authorised administrator publishes them.
INSERT INTO public.institution_pages
  (school_id, slug, title, page_type, status, summary, content, sort_order)
SELECT s.id, seed.slug, seed.title, seed.page_type, 'DRAFT', seed.summary, seed.content, seed.sort_order
FROM public.schools s
CROSS JOIN (
  VALUES
    ('home', 'Home', 'CUSTOM', 'Welcome to our institution.', '[{"type":"heading","title":"Welcome","body":""},{"type":"text","title":"Welcome message","body":"Introduce your institution and share important information with visitors."}]'::jsonb, 0),
    ('about', 'About Us', 'ABOUT', 'Learn about our institution.', '[{"type":"heading","title":"About our institution","body":""},{"type":"text","title":"Our story","body":"Add your institution''s history, mission, vision and values here."}]'::jsonb, 10),
    ('contact', 'Contact Us', 'CONTACT', 'Get in touch with our institution.', '[{"type":"heading","title":"Contact our institution","body":""},{"type":"text","title":"Contact details","body":"Add your address, telephone numbers, email address and office hours here."}]'::jsonb, 20)
) AS seed(slug, title, page_type, summary, content, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM public.institution_pages p
  WHERE p.school_id = s.id AND p.slug = seed.slug
);

COMMENT ON TABLE public.institution_pages IS
  'Tenant-isolated public website pages managed by the platform Master Super Admin and each institution School Admin.';
COMMENT ON COLUMN public.institution_pages.content IS
  'Ordered, structured page-builder blocks. The public renderer supports only allow-listed block types and escapes all text.';
