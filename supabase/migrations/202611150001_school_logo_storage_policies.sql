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
