-- Mboineki LMS: make institution starter websites immediately visible.
-- Additive/idempotent follow-up to 202611180001_institution_public_pages_cms.sql.

ALTER TABLE public.institution_pages
  ALTER COLUMN status SET DEFAULT 'PUBLISHED';

-- The starter pages created by the first migration were drafts. Publish only
-- the system-generated starter pages; preserve any administrator-created drafts.
UPDATE public.institution_pages
SET status = 'PUBLISHED',
    updated_at = now()
WHERE created_by IS NULL
  AND slug IN ('home', 'about', 'contact')
  AND status = 'DRAFT';

-- Ensure every institution (including older schools) has all three starter pages.
INSERT INTO public.institution_pages
  (school_id, slug, title, page_type, status, summary, content, sort_order)
SELECT s.id, seed.slug, seed.title, seed.page_type, 'PUBLISHED', seed.summary, '[]'::jsonb, seed.sort_order
FROM public.schools s
CROSS JOIN (
  VALUES
    ('home', 'Home', 'CUSTOM', '', 0),
    ('about', 'About Us', 'ABOUT', '', 10),
    ('contact', 'Contact Us', 'CONTACT', '', 20)
) AS seed(slug, title, page_type, summary, sort_order)
ON CONFLICT (school_id, slug) DO NOTHING;

-- New schools are provisioned with working, public pages immediately.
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
    (NEW.id, 'home', 'Home', 'CUSTOM', 'PUBLISHED', '', '[]'::jsonb, 0),
    (NEW.id, 'about', 'About Us', 'ABOUT', 'PUBLISHED', '', '[]'::jsonb, 10),
    (NEW.id, 'contact', 'Contact Us', 'CONTACT', 'PUBLISHED', '', '[]'::jsonb, 20)
  ON CONFLICT (school_id, slug) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS schools_seed_institution_pages ON public.schools;
CREATE TRIGGER schools_seed_institution_pages
AFTER INSERT ON public.schools
FOR EACH ROW EXECUTE FUNCTION public.seed_default_institution_pages();

COMMENT ON COLUMN public.institution_pages.status IS
  'New pages default to PUBLISHED. Administrators may explicitly choose DRAFT or ARCHIVED.';
