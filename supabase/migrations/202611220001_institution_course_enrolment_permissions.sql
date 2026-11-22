-- Institution enrolment management permission and tenant-safe course registration access.
-- Additive: existing academic permissions and learner self-registration remain intact.

DROP POLICY IF EXISTS academic_learner_subjects_read ON public.academic_learner_subjects;
CREATE POLICY academic_learner_subjects_read ON public.academic_learner_subjects
  FOR SELECT TO authenticated
  USING (
    learner_id = auth.uid()
    OR public.academic_is_school_member(school_id)
      AND (
        public.academic_can_manage(school_id,'view_academic_results')
        OR public.academic_can_manage(school_id,'manage_results')
        OR public.academic_can_manage(school_id,'manage_enrolments')
      )
  );

DROP POLICY IF EXISTS academic_learner_subjects_manage ON public.academic_learner_subjects;
CREATE POLICY academic_learner_subjects_manage ON public.academic_learner_subjects
  FOR ALL TO authenticated
  USING (
    public.academic_can_manage(school_id,'manage_results')
    OR public.academic_can_manage(school_id,'manage_enrolments')
  )
  WITH CHECK (
    public.academic_can_manage(school_id,'manage_results')
    OR public.academic_can_manage(school_id,'manage_enrolments')
  );

COMMENT ON POLICY academic_learner_subjects_manage
ON public.academic_learner_subjects IS
'Authorised academic staff can manage registrations using manage_results or manage_enrolments. Master Super Admin remains globally authorised.';
NOTIFY pgrst, 'reload schema';
