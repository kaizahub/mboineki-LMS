-- Global uploaded-resource administration.
-- Existing content stays enabled and is immediately visible in the new management catalogue.
ALTER TABLE public.content_resources
  ADD COLUMN IF NOT EXISTS is_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.learning_space_links
  ADD COLUMN IF NOT EXISTS is_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Snapshot uploader identity so resource cards can reliably show attribution
-- even when profile visibility is restricted or an uploader later leaves.
ALTER TABLE public.content_resources
  ADD COLUMN IF NOT EXISTS uploaded_by_name text;

ALTER TABLE public.learning_space_links
  ADD COLUMN IF NOT EXISTS created_by_name text;

UPDATE public.content_resources AS resource
SET uploaded_by_name = profile.name
FROM public.profiles AS profile
WHERE profile.id = resource.uploaded_by
  AND resource.uploaded_by_name IS NULL;

UPDATE public.learning_space_links AS resource
SET created_by_name = profile.name
FROM public.profiles AS profile
WHERE profile.id = resource.created_by
  AND resource.created_by_name IS NULL;

-- Mark existing Master Super Admin uploads as protected from delegated school admins.
UPDATE public.content_resources AS resource
SET uploaded_by_master = true
FROM public.profiles AS profile
WHERE profile.id = resource.uploaded_by
  AND profile.platform_role = 'MASTER_SUPER_ADMIN'
  AND resource.uploaded_by_master IS DISTINCT FROM true;

UPDATE public.learning_space_links AS resource
SET created_by_master = true
FROM public.profiles AS profile
WHERE profile.id = resource.created_by
  AND profile.platform_role = 'MASTER_SUPER_ADMIN'
  AND resource.created_by_master IS DISTINCT FROM true;

-- Keep existing upload dates. Where a legacy resource row has no timestamp,
-- recover the original Storage object creation time when possible.
ALTER TABLE public.content_resources
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

UPDATE public.content_resources AS resource
SET created_at = object.created_at
FROM storage.objects AS object
WHERE object.bucket_id = 'school-content'
  AND object.name = resource.storage_path
  AND resource.storage_path IS NOT NULL
  AND (resource.created_at IS NULL OR resource.created_at = now());

ALTER TABLE public.learning_space_links
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();


UPDATE public.content_resources
SET created_at = COALESCE(created_at, now()),
    updated_at = COALESCE(updated_at, created_at, now())
WHERE created_at IS NULL OR updated_at IS NULL;

UPDATE public.learning_space_links
SET created_at = COALESCE(created_at, updated_at, now()),
    updated_at = COALESCE(updated_at, created_at, now())
WHERE created_at IS NULL OR updated_at IS NULL;

ALTER TABLE public.content_resources
  ALTER COLUMN created_at SET DEFAULT now(),
  ALTER COLUMN created_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT now(),
  ALTER COLUMN updated_at SET NOT NULL;

ALTER TABLE public.learning_space_links
  ALTER COLUMN created_at SET DEFAULT now(),
  ALTER COLUMN created_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT now(),
  ALTER COLUMN updated_at SET NOT NULL;

CREATE INDEX IF NOT EXISTS content_resources_global_management_idx
  ON public.content_resources (school_id, created_at DESC);

CREATE INDEX IF NOT EXISTS learning_space_links_global_management_idx
  ON public.learning_space_links (school_id, created_at DESC);

COMMENT ON COLUMN public.content_resources.is_enabled IS
  'Administrative visibility switch. Disabled resources are retained and can be re-enabled.';
COMMENT ON COLUMN public.learning_space_links.is_enabled IS
  'Administrative visibility switch. Disabled links are retained and can be re-enabled.';

COMMENT ON COLUMN public.content_resources.uploaded_by_name IS
  'Uploader name captured at upload time for reliable resource attribution.';
COMMENT ON COLUMN public.learning_space_links.created_by_name IS
  'Resource creator name captured at creation time for reliable attribution.';
