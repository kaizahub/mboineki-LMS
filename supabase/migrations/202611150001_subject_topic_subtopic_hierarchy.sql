-- Subject -> Topic -> Subtopic hierarchy for the global curriculum.
-- Existing subjects remain unchanged and automatically appear in the manager.
-- Topics and subtopics are created only when an authorised user adds them.

CREATE TABLE IF NOT EXISTS public.subject_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.subject_subtopics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id uuid NOT NULL REFERENCES public.subject_topics(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Attach new lessons to the subject-level hierarchy without altering existing lesson records.
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS topic_id uuid REFERENCES public.subject_topics(id) ON DELETE SET NULL;
ALTER TABLE public.lessons
  ADD COLUMN IF NOT EXISTS subtopic_id uuid REFERENCES public.subject_subtopics(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS lessons_topic_id_idx ON public.lessons(topic_id);
CREATE INDEX IF NOT EXISTS lessons_subtopic_id_idx ON public.lessons(subtopic_id);

CREATE INDEX IF NOT EXISTS subject_topics_subject_order_idx
  ON public.subject_topics(subject_id, sort_order, title);
CREATE INDEX IF NOT EXISTS subject_subtopics_topic_order_idx
  ON public.subject_subtopics(topic_id, sort_order, title);

CREATE UNIQUE INDEX IF NOT EXISTS subject_topics_unique_title
  ON public.subject_topics(subject_id, lower(regexp_replace(btrim(title), '\s+', ' ', 'g')));
CREATE UNIQUE INDEX IF NOT EXISTS subject_subtopics_unique_title
  ON public.subject_subtopics(topic_id, lower(regexp_replace(btrim(title), '\s+', ' ', 'g')));

ALTER TABLE public.subject_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subject_subtopics ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.subject_topics, public.subject_subtopics TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.subject_topics, public.subject_subtopics TO authenticated;

DROP POLICY IF EXISTS subject_topics_authenticated_read ON public.subject_topics;
CREATE POLICY subject_topics_authenticated_read
  ON public.subject_topics FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS subject_subtopics_authenticated_read ON public.subject_subtopics;
CREATE POLICY subject_subtopics_authenticated_read
  ON public.subject_subtopics FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS subject_topics_master_manage ON public.subject_topics;
CREATE POLICY subject_topics_master_manage
  ON public.subject_topics FOR ALL TO authenticated
  USING (public.is_master_super_admin())
  WITH CHECK (public.is_master_super_admin());

DROP POLICY IF EXISTS subject_subtopics_master_manage ON public.subject_subtopics;
CREATE POLICY subject_subtopics_master_manage
  ON public.subject_subtopics FOR ALL TO authenticated
  USING (public.is_master_super_admin())
  WITH CHECK (public.is_master_super_admin());

CREATE OR REPLACE FUNCTION public.set_subject_hierarchy_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS subject_topics_updated_at ON public.subject_topics;
CREATE TRIGGER subject_topics_updated_at
BEFORE UPDATE ON public.subject_topics
FOR EACH ROW EXECUTE FUNCTION public.set_subject_hierarchy_updated_at();

DROP TRIGGER IF EXISTS subject_subtopics_updated_at ON public.subject_subtopics;
CREATE TRIGGER subject_subtopics_updated_at
BEFORE UPDATE ON public.subject_subtopics
FOR EACH ROW EXECUTE FUNCTION public.set_subject_hierarchy_updated_at();
