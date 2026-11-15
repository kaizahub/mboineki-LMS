-- Repair missing school dashboard configuration columns.
-- Safe to run on databases where the original dashboard migration was already applied.
ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS dashboard_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS dashboard_settings jsonb NOT NULL DEFAULT '{}'::jsonb;

UPDATE public.schools
SET dashboard_enabled = COALESCE(dashboard_enabled, true),
    dashboard_settings = COALESCE(dashboard_settings, '{}'::jsonb)
WHERE dashboard_enabled IS NULL
   OR dashboard_settings IS NULL;

ALTER TABLE public.schools
  ALTER COLUMN dashboard_enabled SET DEFAULT true,
  ALTER COLUMN dashboard_enabled SET NOT NULL,
  ALTER COLUMN dashboard_settings SET DEFAULT '{}'::jsonb,
  ALTER COLUMN dashboard_settings SET NOT NULL;

COMMENT ON COLUMN public.schools.dashboard_enabled IS
  'Whether the Master Super Admin has enabled the school dashboard.';
COMMENT ON COLUMN public.schools.dashboard_settings IS
  'JSON settings for the school dashboard title, welcome message and visible sections.';
