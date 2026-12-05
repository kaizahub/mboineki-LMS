-- Lock down cross-tenant public discovery.
-- School websites remain available by their own slug/custom domain, but the
-- public platform-wide directory is removed. The Master Super Admin continues
-- to manage tenants through authenticated, tenant-authorised administration.

DO $$
BEGIN
  IF to_regprocedure('public.list_public_schools()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.list_public_schools() FROM PUBLIC, anon, authenticated;
    DROP FUNCTION public.list_public_schools();
  END IF;
END
$$;

COMMENT ON FUNCTION public.get_public_school(text) IS
  'Returns only the minimal public profile for one explicitly requested active school slug; it does not enumerate tenants.';
