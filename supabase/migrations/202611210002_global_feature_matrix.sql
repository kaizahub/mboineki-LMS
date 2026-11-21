-- Global feature availability by institution type. Existing modules and data remain untouched.
CREATE TABLE IF NOT EXISTS public.lms_global_feature_settings (
  feature_key text PRIMARY KEY,
  feature_name text NOT NULL,
  description text NOT NULL DEFAULT '',
  enabled_primary boolean NOT NULL DEFAULT true,
  enabled_secondary boolean NOT NULL DEFAULT true,
  enabled_college boolean NOT NULL DEFAULT true,
  enabled_university boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES public.profiles(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.lms_global_feature_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lms_global_feature_settings_master_select ON public.lms_global_feature_settings;
CREATE POLICY lms_global_feature_settings_master_select ON public.lms_global_feature_settings
 FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid()
    AND upper(coalesce(p.status,'ACTIVE'))='ACTIVE'
    AND upper(coalesce(p.platform_role,''))='MASTER_SUPER_ADMIN')
 );
DROP POLICY IF EXISTS lms_global_feature_settings_master_modify ON public.lms_global_feature_settings;
CREATE POLICY lms_global_feature_settings_master_modify ON public.lms_global_feature_settings
 FOR ALL TO authenticated USING (
  EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid()
    AND upper(coalesce(p.status,'ACTIVE'))='ACTIVE'
    AND upper(coalesce(p.platform_role,''))='MASTER_SUPER_ADMIN')
 ) WITH CHECK (
  EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid()
    AND upper(coalesce(p.status,'ACTIVE'))='ACTIVE'
    AND upper(coalesce(p.platform_role,''))='MASTER_SUPER_ADMIN')
 );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lms_global_feature_settings TO authenticated;
COMMENT ON TABLE public.lms_global_feature_settings IS 'Master Super Admin-only global availability controls by institution nature. Does not override tenant security.';
