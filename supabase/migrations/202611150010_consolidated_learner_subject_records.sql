-- Consolidated learner subject records and teacher-submitted subject results.
-- Additive migration: preserves existing assessment attempts and issued document snapshots.

ALTER TABLE public.school_assessments
  ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS school_assessments_subject_idx
  ON public.school_assessments(school_id, subject_id, school_academic_term_id);

CREATE TABLE IF NOT EXISTS public.academic_learner_subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  learner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  school_academic_term_id uuid REFERENCES public.school_academic_terms(id) ON DELETE SET NULL,
  registration_type text NOT NULL DEFAULT 'NORMAL'
    CHECK (registration_type IN ('NORMAL','SPECIAL_COURSE','PROJECT','SCHOOL_DESIGNATED')),
  programme_name text,
  registered_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  registered_at timestamptz NOT NULL DEFAULT now(),
  CHECK (registration_type='NORMAL' OR nullif(btrim(programme_name),'') IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS academic_learner_subjects_unique_idx
  ON public.academic_learner_subjects(school_id, learner_id, subject_id, coalesce(school_academic_term_id,'00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX IF NOT EXISTS academic_learner_subjects_learner_idx
  ON public.academic_learner_subjects(school_id, learner_id, school_academic_term_id);

CREATE TABLE IF NOT EXISTS public.academic_subject_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  registration_id uuid NOT NULL REFERENCES public.academic_learner_subjects(id) ON DELETE CASCADE,
  learner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE RESTRICT,
  school_academic_term_id uuid REFERENCES public.school_academic_terms(id) ON DELETE SET NULL,
  assessment_title text NOT NULL,
  marks numeric(10,2) NOT NULL CHECK (marks >= 0),
  maximum_marks numeric(10,2) NOT NULL CHECK (maximum_marks > 0 AND marks <= maximum_marks),
  teacher_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  teacher_comment text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('DRAFT','PUBLISHED')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  CHECK (marks <= maximum_marks)
);
CREATE INDEX IF NOT EXISTS academic_subject_results_learner_idx
  ON public.academic_subject_results(school_id, learner_id, subject_id, school_academic_term_id, status);
CREATE INDEX IF NOT EXISTS academic_subject_results_teacher_idx
  ON public.academic_subject_results(school_id, teacher_id, submitted_at DESC);

ALTER TABLE public.academic_learner_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_subject_results ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS academic_learner_subjects_read ON public.academic_learner_subjects;
CREATE POLICY academic_learner_subjects_read ON public.academic_learner_subjects
  FOR SELECT TO authenticated
  USING (learner_id=auth.uid() OR public.academic_is_school_member(school_id)
    AND (public.academic_can_manage(school_id,'view_academic_results')
      OR public.academic_can_manage(school_id,'manage_results')));

DROP POLICY IF EXISTS academic_learner_subjects_manage ON public.academic_learner_subjects;
CREATE POLICY academic_learner_subjects_manage ON public.academic_learner_subjects
  FOR ALL TO authenticated
  USING (public.academic_can_manage(school_id,'manage_results'))
  WITH CHECK (public.academic_can_manage(school_id,'manage_results'));

DROP POLICY IF EXISTS academic_subject_results_read ON public.academic_subject_results;
CREATE POLICY academic_subject_results_read ON public.academic_subject_results
  FOR SELECT TO authenticated
  USING (learner_id=auth.uid()
    OR public.academic_can_manage(school_id,'view_academic_results')
    OR public.academic_can_manage(school_id,'manage_results'));

DROP POLICY IF EXISTS academic_subject_results_insert ON public.academic_subject_results;
CREATE POLICY academic_subject_results_insert ON public.academic_subject_results
  FOR INSERT TO authenticated
  WITH CHECK (
    teacher_id=auth.uid()
    AND public.academic_can_manage(school_id,'manage_results')
    AND EXISTS (
      SELECT 1 FROM public.academic_learner_subjects r
      WHERE r.id=academic_subject_results.registration_id AND r.school_id=academic_subject_results.school_id
        AND r.learner_id=academic_subject_results.learner_id AND r.subject_id=academic_subject_results.subject_id
        AND r.school_academic_term_id IS NOT DISTINCT FROM academic_subject_results.school_academic_term_id
    )
  );

DROP POLICY IF EXISTS academic_subject_results_update ON public.academic_subject_results;
CREATE POLICY academic_subject_results_update ON public.academic_subject_results
  FOR UPDATE TO authenticated
  USING (public.academic_can_manage(school_id,'manage_results'))
  WITH CHECK (public.academic_can_manage(school_id,'manage_results'));

-- Master Super Admin retains global authority through academic_can_manage().
