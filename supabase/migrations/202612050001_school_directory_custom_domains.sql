-- Mboineki LMS: public school directory and verified custom school domains.
-- Additive only. Existing school websites and tenant records remain unchanged.

CREATE TABLE IF NOT EXISTS public.school_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  domain text NOT NULL,
  verification_token text NOT NULL,
  verified_at timestamptz,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT school_domains_domain_format CHECK (
    domain = lower(domain)
    AND domain !~ '(^\.|\.$|/|:|\s|\*)'
    AND domain ~ '^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
  ),
  CONSTRAINT school_domains_token_length CHECK (char_length(verification_token) BETWEEN 32 AND 128)
);

CREATE UNIQUE INDEX IF NOT EXISTS school_domains_domain_uidx
  ON public.school_domains (domain);
CREATE INDEX IF NOT EXISTS school_domains_school_idx
  ON public.school_domains (school_id, created_at DESC);

ALTER TABLE public.school_domains ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS school_domains_admin_read ON public.school_domains;
CREATE POLICY school_domains_admin_read
ON public.school_domains FOR SELECT TO authenticated
USING (public.can_manage_institution_pages(school_id));

DROP POLICY IF EXISTS school_domains_admin_insert ON public.school_domains;
CREATE POLICY school_domains_admin_insert
ON public.school_domains FOR INSERT TO authenticated
WITH CHECK (
  public.can_manage_institution_pages(school_id)
  AND created_by = auth.uid()
  AND verified_at IS NULL
);

DROP POLICY IF EXISTS school_domains_admin_delete ON public.school_domains;
CREATE POLICY school_domains_admin_delete
ON public.school_domains FOR DELETE TO authenticated
USING (public.can_manage_institution_pages(school_id));

GRANT SELECT, INSERT, DELETE ON public.school_domains TO authenticated;

-- The public directory exposes only the school name, public slug and logo path.
CREATE OR REPLACE FUNCTION public.list_public_schools()
RETURNS TABLE(name text, slug text, logo_path text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.name, s.slug, s.logo_path
  FROM public.schools s
  WHERE upper(coalesce(s.status, 'ACTIVE')) = 'ACTIVE'
  ORDER BY s.name;
$$;

REVOKE ALL ON FUNCTION public.list_public_schools() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_schools() TO anon, authenticated;

-- The public website needs a minimal school profile without granting
-- anonymous SELECT access to the tenant registry.
CREATE OR REPLACE FUNCTION public.get_public_school(p_slug text)
RETURNS TABLE(id uuid, name text, slug text, logo_path text, contact_email text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $
  SELECT s.id, s.name, s.slug, s.logo_path, s.contact_email
  FROM public.schools s
  WHERE s.slug = lower(trim(p_slug))
    AND upper(coalesce(s.status, 'ACTIVE')) = 'ACTIVE'
  LIMIT 1;
$;

REVOKE ALL ON FUNCTION public.get_public_school(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_school(text) TO anon, authenticated;

-- A domain becomes verified only when the caller proves control of it by
-- publishing the one-time TXT challenge. Once verified, it remains mapped
-- until an authorised school administrator removes it.
CREATE OR REPLACE FUNCTION public.resolve_school_domain(
  p_domain text,
  p_verification_token text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  resolved_slug text;
BEGIN
  UPDATE public.school_domains d
  SET verified_at = coalesce(d.verified_at, now())
  FROM public.schools s
  WHERE d.school_id = s.id
    AND d.domain = lower(trim(p_domain))
    AND d.verification_token = coalesce(p_verification_token, '')
    AND d.verified_at IS NULL
    AND upper(coalesce(s.status, 'ACTIVE')) = 'ACTIVE'
  RETURNING s.slug INTO resolved_slug;

  IF resolved_slug IS NOT NULL THEN
    RETURN resolved_slug;
  END IF;

  SELECT s.slug INTO resolved_slug
  FROM public.school_domains d
  JOIN public.schools s ON s.id = d.school_id
  WHERE d.domain = lower(trim(p_domain))
    AND d.verified_at IS NOT NULL
    AND upper(coalesce(s.status, 'ACTIVE')) = 'ACTIVE'
  LIMIT 1;

  RETURN resolved_slug;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_school_domain(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_school_domain(text, text) TO anon, authenticated;

COMMENT ON TABLE public.school_domains IS
  'Verified custom hostnames for school public websites. TXT ownership challenge is checked by the eSchool Cloudflare Worker.';
