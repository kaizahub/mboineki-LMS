-- Master Super Admin authorized service access grants. This table supplements paid subscriptions.
-- Grants are additive; subscription/payment records are not altered.
CREATE TABLE IF NOT EXISTS public.subscription_access_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
 organization_id uuid REFERENCES public.subscription_organizations(id) ON DELETE CASCADE,
 feature_keys text[] NOT NULL DEFAULT '{}',
 reason text NOT NULL,
 starts_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz,
 revoked_at timestamptz,
 revoked_by uuid REFERENCES public.profiles(id),
 revoke_reason text,
 granted_by uuid NOT NULL REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT subscription_access_grants_one_target CHECK ((user_id IS NOT NULL AND organization_id IS NULL) OR (user_id IS NULL AND organization_id IS NOT NULL)),
 CONSTRAINT subscription_access_grants_reason_nonempty CHECK (length(trim(reason)) > 0),
 CONSTRAINT subscription_access_grants_features_nonempty CHECK (cardinality(feature_keys) > 0),
 CONSTRAINT subscription_access_grants_expiry_after_start CHECK (expires_at IS NULL OR expires_at > starts_at)
);
CREATE INDEX IF NOT EXISTS subscription_access_grants_user_active_idx ON public.subscription_access_grants(user_id, starts_at, expires_at) WHERE user_id IS NOT NULL AND revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS subscription_access_grants_org_active_idx ON public.subscription_access_grants(organization_id, starts_at, expires_at) WHERE organization_id IS NOT NULL AND revoked_at IS NULL;
ALTER TABLE public.subscription_access_grants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subscription_access_grants_select_scope ON public.subscription_access_grants;
CREATE POLICY subscription_access_grants_select_scope ON public.subscription_access_grants FOR SELECT TO authenticated USING (
 user_id=auth.uid() OR organization_id IN (SELECT m.organization_id FROM public.subscription_organization_members m WHERE m.user_id=auth.uid()) OR
 EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND upper(coalesce(p.status,'ACTIVE'))='ACTIVE' AND upper(coalesce(p.platform_role,''))='MASTER_SUPER_ADMIN')
);
GRANT SELECT ON public.subscription_access_grants TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.subscription_access_grants FROM authenticated, anon;
COMMENT ON TABLE public.subscription_access_grants IS 'Master Super Admin-issued feature grants. Payment subscription records are unaffected; writes restricted to trusted backend.';
