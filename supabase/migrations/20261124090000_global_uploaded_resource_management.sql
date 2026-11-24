-- Global uploaded-resource administration.
-- Existing content stays enabled and is immediately visible in the new management catalogue.
ALTER TABLE public.content_resources
  ADD COLUMN IF NOT EXISTS is_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.learning_space_links
  ADD COLUMN IF NOT EXISTS is_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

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

CREATE INDEX IF NOT EXISTS content_resources_global_management_idx
  ON public.content_resources (school_id, created_at DESC);

CREATE INDEX IF NOT EXISTS learning_space_links_global_management_idx
  ON public.learning_space_links (school_id, created_at DESC);

COMMENT ON COLUMN public.content_resources.is_enabled IS
  'Administrative visibility switch. Disabled resources are retained and can be re-enabled.';
COMMENT ON COLUMN public.learning_space_links.is_enabled IS
  'Administrative visibility switch. Disabled links are retained and can be re-enabled.';
