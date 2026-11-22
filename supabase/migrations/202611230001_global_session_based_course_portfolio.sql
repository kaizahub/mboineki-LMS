-- Universal session-aware modular course portfolio for all subjects and courses.
-- Additive: existing course content nodes, IDs, parents and publication states are preserved.
ALTER TABLE public.course_content_nodes
  DROP CONSTRAINT IF EXISTS course_content_nodes_node_type_check;

ALTER TABLE public.course_content_nodes
  ADD CONSTRAINT course_content_nodes_node_type_check
  CHECK (node_type IN ('SESSION','MODULE','TOPIC','SUBTOPIC','LESSON','NOTES','VIDEO','FILE','LINK','ASSIGNMENT','QUIZ','ASSESSMENT'));

CREATE INDEX IF NOT EXISTS course_content_nodes_session_roots_idx
  ON public.course_content_nodes(school_id, subject_id, sort_order, created_at)
  WHERE parent_id IS NULL AND node_type = 'SESSION';

NOTIFY pgrst, 'reload schema';
