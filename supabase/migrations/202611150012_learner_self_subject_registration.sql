-- Learners may register their own normal academic subjects in every school.
-- Subject catalogue remains centrally managed; registrations remain tenant-scoped.
-- Existing administrator registration permissions and special-programme controls are preserved.

DROP POLICY IF EXISTS academic_learner_subjects_self_register
  ON public.academic_learner_subjects;

CREATE POLICY academic_learner_subjects_self_register
ON public.academic_learner_subjects
FOR INSERT TO authenticated
WITH CHECK (
  learner_id = auth.uid()
  AND registered_by = auth.uid()
  AND school_id = public.current_user_school_id()
  AND public.is_active_school_member()
  AND registration_type = 'NORMAL'
  AND programme_name IS NULL
  AND EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.school_id = academic_learner_subjects.school_id
      AND upper(coalesce(p.role, '')) IN ('STUDENT', 'STUDENT_FREE')
      AND upper(coalesce(p.status, 'ACTIVE')) = 'ACTIVE'
  )
  AND EXISTS (
    SELECT 1
    FROM public.subjects s
    WHERE s.id = academic_learner_subjects.subject_id
  )
  AND (
    school_academic_term_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM public.school_academic_terms t
      WHERE t.id = academic_learner_subjects.school_academic_term_id
        AND t.school_id = academic_learner_subjects.school_id
    )
  )
);

COMMENT ON POLICY academic_learner_subjects_self_register
ON public.academic_learner_subjects IS
'Allows an active learner to register normal subjects only for their own profile and current school. Administrative special-programme registration remains permission-controlled.';

NOTIFY pgrst, 'reload schema';
