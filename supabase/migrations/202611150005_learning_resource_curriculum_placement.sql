-- Add curriculum placement to school learning resources and curated links.
-- Existing rows remain unchanged and can be classified later.
ALTER TABLE public.content_resources
  ADD COLUMN IF NOT EXISTS education_level_id uuid REFERENCES public.education_levels(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL;

ALTER TABLE public.learning_space_links
  ADD COLUMN IF NOT EXISTS education_level_id uuid REFERENCES public.education_levels(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS class_id uuid REFERENCES public.classes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS content_resources_school_curriculum_idx
  ON public.content_resources(school_id, education_level_id, class_id, subject_id);

CREATE INDEX IF NOT EXISTS learning_space_links_school_curriculum_idx
  ON public.learning_space_links(school_id, education_level_id, class_id, subject_id);
