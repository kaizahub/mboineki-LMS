-- Add subject classification to school resources without changing existing records.
ALTER TABLE public.content_resources
  ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL;
ALTER TABLE public.learning_space_links
  ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS content_resources_school_space_subject_title_idx
  ON public.content_resources(school_id, space_id, subject_id, title);
CREATE INDEX IF NOT EXISTS learning_space_links_school_space_subject_title_idx
  ON public.learning_space_links(school_id, space_id, subject_id, title);
COMMENT ON COLUMN public.content_resources.subject_id IS
  'Optional curriculum subject used to organise school learning resources.';
COMMENT ON COLUMN public.learning_space_links.subject_id IS
  'Optional curriculum subject used to organise curated online learning resources.';
