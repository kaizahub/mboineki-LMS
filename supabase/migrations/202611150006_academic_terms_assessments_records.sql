-- Mboineki LMS: global academic calendar, weekly learning, assessment and school records.
-- Additive only. Existing schools, users, lessons, resources and classroom records are untouched.

CREATE TABLE IF NOT EXISTS public.academic_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  academic_year text NOT NULL,
  term_number integer NOT NULL CHECK (term_number BETWEEN 1 AND 4),
  description text NOT NULL DEFAULT '',
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS academic_terms_status_dates_idx ON public.academic_terms(status, starts_on, ends_on);

CREATE TABLE IF NOT EXISTS public.academic_term_weeks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_id uuid NOT NULL REFERENCES public.academic_terms(id) ON DELETE CASCADE,
  week_number integer NOT NULL CHECK (week_number > 0),
  title text NOT NULL,
  starts_on date,
  ends_on date,
  objectives text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(term_id, week_number),
  CHECK (starts_on IS NULL OR ends_on IS NULL OR ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS academic_term_weeks_order_idx ON public.academic_term_weeks(term_id, sort_order, week_number);

CREATE TABLE IF NOT EXISTS public.academic_week_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_id uuid NOT NULL REFERENCES public.academic_term_weeks(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES public.academic_week_items(id) ON DELETE CASCADE,
  item_type text NOT NULL DEFAULT 'LESSON' CHECK (item_type IN ('SECTION','LESSON','READING','VIDEO','AUDIO','DISCUSSION','ASSIGNMENT','QUIZ','LIVE_SESSION','HTML')),
  title text NOT NULL,
  content_html text NOT NULL DEFAULT '',
  resource_url text,
  is_required boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS academic_week_items_tree_idx ON public.academic_week_items(week_id, parent_id, sort_order);

CREATE TABLE IF NOT EXISTS public.school_academic_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  global_term_id uuid REFERENCES public.academic_terms(id) ON DELETE SET NULL,
  title text NOT NULL,
  academic_year text NOT NULL,
  term_number integer NOT NULL CHECK (term_number BETWEEN 1 AND 4),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'ACCEPTED' CHECK (status IN ('ACCEPTED','ACTIVE','COMPLETED','ARCHIVED')),
  accepted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on),
  UNIQUE(school_id, global_term_id)
);
CREATE INDEX IF NOT EXISTS school_academic_terms_school_dates_idx ON public.school_academic_terms(school_id, starts_on, ends_on);

CREATE TABLE IF NOT EXISTS public.school_week_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_academic_term_id uuid NOT NULL REFERENCES public.school_academic_terms(id) ON DELETE CASCADE,
  term_week_id uuid REFERENCES public.academic_term_weeks(id) ON DELETE SET NULL,
  week_number integer NOT NULL CHECK (week_number > 0),
  title text NOT NULL,
  starts_on date,
  ends_on date,
  visible boolean NOT NULL DEFAULT true,
  UNIQUE(school_academic_term_id, week_number)
);

CREATE TABLE IF NOT EXISTS public.global_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_id uuid REFERENCES public.academic_terms(id) ON DELETE SET NULL,
  title text NOT NULL,
  assessment_type text NOT NULL DEFAULT 'EXAM' CHECK (assessment_type IN ('DIAGNOSTIC','QUIZ','ASSIGNMENT','MID_TERM','EXAM','PRACTICAL','PROJECT')),
  subject_id uuid,
  education_level_id uuid,
  class_id uuid,
  instructions text NOT NULL DEFAULT '',
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 600),
  max_attempts integer NOT NULL DEFAULT 1 CHECK (max_attempts BETWEEN 1 AND 20),
  pass_mark numeric(6,2) NOT NULL DEFAULT 50 CHECK (pass_mark BETWEEN 0 AND 100),
  available_from timestamptz,
  available_until timestamptz,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','ARCHIVED')),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (available_until IS NULL OR available_from IS NULL OR available_until > available_from)
);
CREATE INDEX IF NOT EXISTS global_assessments_term_status_idx ON public.global_assessments(term_id,status);

CREATE TABLE IF NOT EXISTS public.global_assessment_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL REFERENCES public.global_assessments(id) ON DELETE CASCADE,
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  published boolean NOT NULL DEFAULT true,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  UNIQUE(assessment_id, school_id)
);
CREATE INDEX IF NOT EXISTS global_assessment_targets_school_idx ON public.global_assessment_targets(school_id, published);

CREATE TABLE IF NOT EXISTS public.assessment_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL REFERENCES public.global_assessments(id) ON DELETE CASCADE,
  question_type text NOT NULL CHECK (question_type IN ('SINGLE_CHOICE','MULTIPLE_CHOICE','TRUE_FALSE','SHORT_ANSWER','ESSAY')),
  prompt_html text NOT NULL,
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_answer jsonb,
  rubric jsonb NOT NULL DEFAULT '{}'::jsonb,
  marks numeric(8,2) NOT NULL DEFAULT 1 CHECK (marks > 0),
  question_order integer NOT NULL DEFAULT 0,
  required boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assessment_questions_order_idx ON public.assessment_questions(assessment_id,question_order);

CREATE TABLE IF NOT EXISTS public.school_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  global_assessment_id uuid NOT NULL REFERENCES public.global_assessments(id) ON DELETE RESTRICT,
  school_academic_term_id uuid REFERENCES public.school_academic_terms(id) ON DELETE SET NULL,
  title text NOT NULL,
  available_from timestamptz,
  available_until timestamptz,
  duration_minutes integer,
  max_attempts integer NOT NULL DEFAULT 1 CHECK (max_attempts BETWEEN 1 AND 20),
  pass_mark numeric(6,2) NOT NULL DEFAULT 50 CHECK (pass_mark BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED','SCHEDULED','PUBLISHED','CLOSED','ARCHIVED')),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(school_id,global_assessment_id),
  CHECK (available_until IS NULL OR available_from IS NULL OR available_until > available_from)
);
CREATE INDEX IF NOT EXISTS school_assessments_school_status_idx ON public.school_assessments(school_id,status);

CREATE TABLE IF NOT EXISTS public.school_week_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  school_academic_term_id uuid NOT NULL REFERENCES public.school_academic_terms(id) ON DELETE CASCADE,
  week_number integer NOT NULL CHECK (week_number > 0),
  parent_id uuid REFERENCES public.school_week_items(id) ON DELETE CASCADE,
  item_type text NOT NULL DEFAULT 'LESSON' CHECK (item_type IN ('SECTION','LESSON','READING','VIDEO','AUDIO','DISCUSSION','ASSIGNMENT','QUIZ','LIVE_SESSION','HTML')),
  title text NOT NULL,
  content_html text NOT NULL DEFAULT '',
  resource_url text,
  is_required boolean NOT NULL DEFAULT false,
  is_published boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS school_week_items_tree_idx ON public.school_week_items(school_academic_term_id,week_number,parent_id,sort_order);

CREATE TABLE IF NOT EXISTS public.academic_activity_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  learner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  global_week_item_id uuid REFERENCES public.academic_week_items(id) ON DELETE CASCADE,
  school_week_item_id uuid REFERENCES public.school_week_items(id) ON DELETE CASCADE,
  response_text text NOT NULL DEFAULT '',
  file_path text,
  status text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','REVIEWED','RETURNED')),
  score numeric(8,2),
  feedback text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  graded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  graded_at timestamptz,
  CHECK ((global_week_item_id IS NOT NULL) <> (school_week_item_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS academic_activity_submissions_school_idx ON public.academic_activity_submissions(school_id,submitted_at DESC);
CREATE INDEX IF NOT EXISTS academic_activity_submissions_learner_idx ON public.academic_activity_submissions(learner_id,submitted_at DESC);

CREATE TABLE IF NOT EXISTS public.assessment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  school_assessment_id uuid NOT NULL REFERENCES public.school_assessments(id) ON DELETE CASCADE,
  learner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL,
  status text NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS','PENDING_REVIEW','GRADED','VOID')),
  responses jsonb NOT NULL DEFAULT '[]'::jsonb,
  score numeric(10,2),
  objective_score numeric(10,2) NOT NULL DEFAULT 0,
  written_score numeric(10,2) NOT NULL DEFAULT 0,
  max_score numeric(10,2),
  percentage numeric(6,2),
  grade text,
  passed boolean,
  feedback text,
  started_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  graded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  graded_at timestamptz,
  UNIQUE(school_assessment_id,learner_id,attempt_number)
);
CREATE INDEX IF NOT EXISTS assessment_attempts_learner_idx ON public.assessment_attempts(school_id,learner_id,submitted_at DESC);
CREATE INDEX IF NOT EXISTS assessment_attempts_assessment_idx ON public.assessment_attempts(school_assessment_id,status);

CREATE TABLE IF NOT EXISTS public.school_assessment_rubrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_assessment_id uuid NOT NULL REFERENCES public.school_assessments(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.assessment_questions(id) ON DELETE CASCADE,
  rubric jsonb NOT NULL DEFAULT '{}'::jsonb,
  marks numeric(8,2) NOT NULL DEFAULT 1 CHECK (marks > 0),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(school_assessment_id,question_id)
);
CREATE TABLE IF NOT EXISTS public.academic_grade_scales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE UNIQUE,
  name text NOT NULL DEFAULT 'School grading scale',
  grade_rules jsonb NOT NULL DEFAULT '[{"min":80,"grade":"A","remark":"Excellent"},{"min":70,"grade":"B","remark":"Very good"},{"min":60,"grade":"C","remark":"Good"},{"min":50,"grade":"D","remark":"Pass"},{"min":0,"grade":"F","remark":"Needs improvement"}]'::jsonb,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Give every existing and newly registered school a working default grade scale.
INSERT INTO public.academic_grade_scales(school_id)
SELECT id FROM public.schools
ON CONFLICT (school_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.academic_create_default_grade_scale()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  INSERT INTO public.academic_grade_scales(school_id)
  VALUES(NEW.id) ON CONFLICT (school_id) DO NOTHING;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS academic_default_grade_scale_after_school_insert ON public.schools;
CREATE TRIGGER academic_default_grade_scale_after_school_insert
AFTER INSERT ON public.schools
FOR EACH ROW EXECUTE FUNCTION public.academic_create_default_grade_scale();

CREATE TABLE IF NOT EXISTS public.academic_signatories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  title text NOT NULL,
  signature_path text,
  signature_text text,
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(school_id,full_name,title)
);
CREATE INDEX IF NOT EXISTS academic_signatories_school_idx ON public.academic_signatories(school_id,active);

CREATE TABLE IF NOT EXISTS public.academic_document_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  document_type text NOT NULL CHECK (document_type IN ('REPORT','PASS_SLIP','CERTIFICATE')),
  title text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  signatory_ids uuid[] NOT NULL DEFAULT '{}',
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(school_id,document_type)
);

CREATE TABLE IF NOT EXISTS public.academic_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  learner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  school_academic_term_id uuid REFERENCES public.school_academic_terms(id) ON DELETE SET NULL,
  document_type text NOT NULL CHECK (document_type IN ('REPORT','PASS_SLIP','CERTIFICATE')),
  document_number text NOT NULL,
  data_snapshot jsonb NOT NULL,
  generated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(school_id,document_number)
);
CREATE INDEX IF NOT EXISTS academic_documents_learner_idx ON public.academic_documents(school_id,learner_id,generated_at DESC);

-- Shared authorization helpers keep tenant checks consistent across every academic table.
CREATE OR REPLACE FUNCTION public.academic_can_manage(p_school_id uuid, p_permission text DEFAULT 'manage_academic_terms')
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_master_super_admin() OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.school_id = p_school_id
      AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
      AND (
        (p.platform_role = 'SCHOOL_ADMIN' AND p.role = 'ADMIN' AND coalesce((p.permissions->>p_permission)::boolean,false))
        OR (p.role = 'TUTOR' AND coalesce((p.permissions->>p_permission)::boolean,false))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.academic_is_school_member(p_school_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_master_super_admin() OR EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN public.schools s ON s.id=p.school_id AND s.status='ACTIVE'
    WHERE p.id=auth.uid() AND p.school_id=p_school_id
      AND upper(coalesce(p.status,'ACTIVE'))='ACTIVE'
  );
$$;

-- Global catalog is visible to signed-in users; only the Master can publish or edit it.
ALTER TABLE public.academic_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_term_weeks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_week_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_academic_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_week_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_week_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_assessment_rubrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_activity_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.global_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.global_assessment_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assessment_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_grade_scales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_signatories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_document_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS academic_terms_read ON public.academic_terms;
CREATE POLICY academic_terms_read ON public.academic_terms FOR SELECT TO authenticated
USING (status='PUBLISHED' OR public.is_master_super_admin());
DROP POLICY IF EXISTS academic_terms_master_write ON public.academic_terms;
CREATE POLICY academic_terms_master_write ON public.academic_terms FOR ALL TO authenticated
USING (public.is_master_super_admin()) WITH CHECK (public.is_master_super_admin());

DROP POLICY IF EXISTS academic_term_weeks_read ON public.academic_term_weeks;
CREATE POLICY academic_term_weeks_read ON public.academic_term_weeks FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.academic_terms t WHERE t.id=term_id AND (t.status='PUBLISHED' OR public.is_master_super_admin())));
DROP POLICY IF EXISTS academic_term_weeks_master_write ON public.academic_term_weeks;
CREATE POLICY academic_term_weeks_master_write ON public.academic_term_weeks FOR ALL TO authenticated
USING (public.is_master_super_admin()) WITH CHECK (public.is_master_super_admin());

DROP POLICY IF EXISTS academic_week_items_read ON public.academic_week_items;
CREATE POLICY academic_week_items_read ON public.academic_week_items FOR SELECT TO authenticated
USING (is_published AND EXISTS (SELECT 1 FROM public.academic_term_weeks w JOIN public.academic_terms t ON t.id=w.term_id WHERE w.id=week_id AND (t.status='PUBLISHED' OR public.is_master_super_admin())));
DROP POLICY IF EXISTS academic_week_items_master_write ON public.academic_week_items;
CREATE POLICY academic_week_items_master_write ON public.academic_week_items FOR ALL TO authenticated
USING (public.is_master_super_admin()) WITH CHECK (public.is_master_super_admin());

DROP POLICY IF EXISTS school_academic_terms_school_read ON public.school_academic_terms;
CREATE POLICY school_academic_terms_school_read ON public.school_academic_terms FOR SELECT TO authenticated
USING (public.academic_is_school_member(school_id));
DROP POLICY IF EXISTS school_academic_terms_school_write ON public.school_academic_terms;
CREATE POLICY school_academic_terms_school_write ON public.school_academic_terms FOR ALL TO authenticated
USING (public.academic_can_manage(school_id,'manage_academic_terms'))
WITH CHECK (public.academic_can_manage(school_id,'manage_academic_terms'));

DROP POLICY IF EXISTS school_week_overrides_school_access ON public.school_week_overrides;
DROP POLICY IF EXISTS school_week_overrides_school_read ON public.school_week_overrides;
DROP POLICY IF EXISTS school_week_overrides_manager_write ON public.school_week_overrides;
CREATE POLICY school_week_overrides_school_read ON public.school_week_overrides FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.school_academic_terms st WHERE st.id=school_academic_term_id AND public.academic_is_school_member(st.school_id)));
CREATE POLICY school_week_overrides_manager_write ON public.school_week_overrides FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.school_academic_terms st WHERE st.id=school_academic_term_id AND public.academic_can_manage(st.school_id,'manage_weekly_content')))
WITH CHECK (EXISTS (SELECT 1 FROM public.school_academic_terms st WHERE st.id=school_academic_term_id AND (public.is_master_super_admin() OR public.academic_can_manage(st.school_id,'manage_weekly_content'))));

DROP POLICY IF EXISTS school_week_items_school_access ON public.school_week_items;
CREATE POLICY school_week_items_school_access ON public.school_week_items FOR SELECT TO authenticated
USING (public.academic_is_school_member(school_id) AND (is_published OR public.academic_can_manage(school_id,'manage_weekly_content')));
DROP POLICY IF EXISTS school_week_items_manager_write ON public.school_week_items;
CREATE POLICY school_week_items_manager_write ON public.school_week_items FOR ALL TO authenticated
USING (public.academic_can_manage(school_id,'manage_weekly_content'))
WITH CHECK (public.is_master_super_admin() OR (public.academic_can_manage(school_id,'manage_weekly_content') AND school_id=public.current_user_school_id()));

DROP POLICY IF EXISTS academic_activity_submissions_read ON public.academic_activity_submissions;
CREATE POLICY academic_activity_submissions_read ON public.academic_activity_submissions FOR SELECT TO authenticated
USING ((learner_id=auth.uid() AND public.academic_is_school_member(school_id))
  OR public.academic_can_manage(school_id,'manage_weekly_content')
  OR public.academic_can_manage(school_id,'manage_results'));
DROP POLICY IF EXISTS academic_activity_submissions_learner_insert ON public.academic_activity_submissions;
CREATE POLICY academic_activity_submissions_learner_insert ON public.academic_activity_submissions FOR INSERT TO authenticated
WITH CHECK (learner_id=auth.uid() AND school_id=public.current_user_school_id()
  AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND upper(coalesce(p.role,'')) IN ('STUDENT','STUDENT_FREE'))
  AND public.academic_is_school_member(school_id)
  AND ((global_week_item_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.academic_week_items wi JOIN public.academic_term_weeks w ON w.id=wi.week_id
    JOIN public.academic_terms t ON t.id=w.term_id JOIN public.school_academic_terms st ON st.global_term_id=t.id AND st.school_id=academic_activity_submissions.school_id
    WHERE wi.id=global_week_item_id AND wi.item_type='ASSIGNMENT' AND wi.is_published AND t.status='PUBLISHED'))
    OR (school_week_item_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.school_week_items wi WHERE wi.id=school_week_item_id AND wi.school_id=academic_activity_submissions.school_id AND wi.item_type='ASSIGNMENT' AND wi.is_published))));
DROP POLICY IF EXISTS academic_activity_submissions_teacher_update ON public.academic_activity_submissions;
-- Assignment marks and feedback are written only through the grading RPC below.

DROP POLICY IF EXISTS global_assessments_catalog_read ON public.global_assessments;
CREATE POLICY global_assessments_catalog_read ON public.global_assessments FOR SELECT TO authenticated
USING (status='PUBLISHED' AND (public.is_master_super_admin() OR EXISTS (SELECT 1 FROM public.global_assessment_targets x WHERE x.assessment_id=id AND x.school_id=public.current_user_school_id() AND x.published)))
;
DROP POLICY IF EXISTS global_assessments_master_write ON public.global_assessments;
CREATE POLICY global_assessments_master_write ON public.global_assessments FOR ALL TO authenticated
USING (public.is_master_super_admin()) WITH CHECK (public.is_master_super_admin());

DROP POLICY IF EXISTS global_assessment_targets_school_read ON public.global_assessment_targets;
CREATE POLICY global_assessment_targets_school_read ON public.global_assessment_targets FOR SELECT TO authenticated
USING (public.is_master_super_admin() OR school_id=public.current_user_school_id());
DROP POLICY IF EXISTS global_assessment_targets_master_write ON public.global_assessment_targets;
CREATE POLICY global_assessment_targets_master_write ON public.global_assessment_targets FOR ALL TO authenticated
USING (public.is_master_super_admin()) WITH CHECK (public.is_master_super_admin());

DROP POLICY IF EXISTS assessment_questions_staff_access ON public.assessment_questions;
CREATE POLICY assessment_questions_staff_access ON public.assessment_questions FOR ALL TO authenticated
USING (public.is_master_super_admin() OR EXISTS (
  SELECT 1 FROM public.global_assessments a
  WHERE a.id=assessment_id AND (
    public.is_master_super_admin() OR EXISTS (
      SELECT 1 FROM public.global_assessment_targets x
      WHERE x.assessment_id=a.id AND public.academic_can_manage(x.school_id,'manage_assessments')
    )
  )
))
WITH CHECK (public.is_master_super_admin());

DROP POLICY IF EXISTS school_assessments_school_access ON public.school_assessments;
CREATE POLICY school_assessments_school_access ON public.school_assessments FOR SELECT TO authenticated
USING (public.academic_is_school_member(school_id));
DROP POLICY IF EXISTS school_assessments_manager_write ON public.school_assessments;
CREATE POLICY school_assessments_manager_write ON public.school_assessments FOR ALL TO authenticated
USING (public.academic_can_manage(school_id,'manage_assessments'))
WITH CHECK (public.academic_can_manage(school_id,'manage_assessments') AND EXISTS (
  SELECT 1 FROM public.global_assessment_targets x
  WHERE x.assessment_id=global_assessment_id AND x.school_id=school_assessments.school_id AND x.published
));

DROP POLICY IF EXISTS school_assessment_rubrics_school_access ON public.school_assessment_rubrics;
CREATE POLICY school_assessment_rubrics_school_access ON public.school_assessment_rubrics FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.school_assessments sa WHERE sa.id=school_assessment_id AND public.academic_can_manage(sa.school_id,'manage_assessments')))
WITH CHECK (EXISTS (SELECT 1 FROM public.school_assessments sa WHERE sa.id=school_assessment_id AND public.academic_can_manage(sa.school_id,'manage_assessments')));

DROP POLICY IF EXISTS assessment_attempts_read ON public.assessment_attempts;
CREATE POLICY assessment_attempts_read ON public.assessment_attempts FOR SELECT TO authenticated
USING (
  (learner_id=auth.uid() AND public.academic_is_school_member(school_id))
  OR public.academic_can_manage(school_id,'view_academic_results')
  OR public.academic_can_manage(school_id,'manage_assessments')
  OR public.academic_can_manage(school_id,'manage_results')
);
DROP POLICY IF EXISTS assessment_attempts_staff_update ON public.assessment_attempts;
-- Submitted scores are changed only through the SECURITY DEFINER grading RPCs; direct client updates are intentionally unavailable.

DROP POLICY IF EXISTS academic_grade_scales_school_access ON public.academic_grade_scales;
CREATE POLICY academic_grade_scales_school_access ON public.academic_grade_scales FOR SELECT TO authenticated
USING (public.academic_is_school_member(school_id));
DROP POLICY IF EXISTS academic_grade_scales_manager_write ON public.academic_grade_scales;
CREATE POLICY academic_grade_scales_manager_write ON public.academic_grade_scales FOR ALL TO authenticated
USING (public.academic_can_manage(school_id,'manage_results'))
WITH CHECK (public.academic_can_manage(school_id,'manage_results'));

DROP POLICY IF EXISTS academic_signatories_school_access ON public.academic_signatories;
CREATE POLICY academic_signatories_school_access ON public.academic_signatories FOR SELECT TO authenticated
USING (public.academic_is_school_member(school_id));
DROP POLICY IF EXISTS academic_signatories_manager_write ON public.academic_signatories;
CREATE POLICY academic_signatories_manager_write ON public.academic_signatories FOR ALL TO authenticated
USING (public.academic_can_manage(school_id,'manage_signatures'))
WITH CHECK (public.academic_can_manage(school_id,'manage_signatures'));

DROP POLICY IF EXISTS academic_document_settings_school_access ON public.academic_document_settings;
CREATE POLICY academic_document_settings_school_access ON public.academic_document_settings FOR SELECT TO authenticated
USING (public.academic_is_school_member(school_id));
DROP POLICY IF EXISTS academic_document_settings_manager_write ON public.academic_document_settings;
CREATE POLICY academic_document_settings_manager_write ON public.academic_document_settings FOR ALL TO authenticated
USING (public.academic_can_manage(school_id,'manage_results'))
WITH CHECK (public.academic_can_manage(school_id,'manage_results'));

DROP POLICY IF EXISTS academic_documents_read ON public.academic_documents;
CREATE POLICY academic_documents_read ON public.academic_documents FOR SELECT TO authenticated
USING (learner_id=auth.uid() OR public.academic_can_manage(school_id,'view_academic_results') OR public.academic_can_manage(school_id,'manage_results'));
DROP POLICY IF EXISTS academic_documents_manager_write ON public.academic_documents;
DROP POLICY IF EXISTS academic_documents_manager_insert ON public.academic_documents;
CREATE POLICY academic_documents_manager_insert ON public.academic_documents FOR INSERT TO authenticated
WITH CHECK (public.academic_can_manage(school_id,'manage_results'));
-- Academic documents are append-only snapshots; no UPDATE or DELETE policy is provided.

-- Private assignment-submission storage. Paths are school UUID / learner UUID / filename.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('academic-submissions','academic-submissions',false,104857600,ARRAY[
  'application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain','image/png','image/jpeg','image/webp','audio/mpeg','audio/mp4','video/mp4','video/webm'
])
ON CONFLICT (id) DO UPDATE SET public=false,file_size_limit=104857600,allowed_mime_types=EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS academic_submission_upload ON storage.objects;
CREATE POLICY academic_submission_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id='academic-submissions' AND (storage.foldername(name))[1]=public.current_user_school_id()::text
  AND (storage.foldername(name))[2]=auth.uid()::text AND public.academic_is_school_member(public.current_user_school_id()));
DROP POLICY IF EXISTS academic_submission_read ON storage.objects;
CREATE POLICY academic_submission_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id='academic-submissions' AND (
  public.is_master_super_admin()
  OR ((storage.foldername(name))[1]=public.current_user_school_id()::text
      AND ((storage.foldername(name))[2]=auth.uid()::text
        OR public.academic_can_manage(public.current_user_school_id(),'manage_weekly_content')
        OR public.academic_can_manage(public.current_user_school_id(),'manage_results')))
));

-- Private storage for school signatory images. File paths begin with the school UUID.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('academic-signatures','academic-signatures',false,2097152,ARRAY['image/png','image/jpeg','image/webp'])
ON CONFLICT (id) DO UPDATE SET public=false,file_size_limit=2097152,allowed_mime_types=ARRAY['image/png','image/jpeg','image/webp'];

DROP POLICY IF EXISTS academic_signature_upload ON storage.objects;
CREATE POLICY academic_signature_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id='academic-signatures' AND (public.is_master_super_admin() OR (storage.foldername(name))[1]=public.current_user_school_id()::text AND public.academic_can_manage(public.current_user_school_id(),'manage_signatures')));
DROP POLICY IF EXISTS academic_signature_read ON storage.objects;
CREATE POLICY academic_signature_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id='academic-signatures' AND (public.is_master_super_admin() OR (storage.foldername(name))[1]=public.current_user_school_id()::text));
DROP POLICY IF EXISTS academic_signature_update ON storage.objects;
CREATE POLICY academic_signature_update ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id='academic-signatures' AND (
  public.is_master_super_admin()
  OR ((storage.foldername(name))[1]=public.current_user_school_id()::text AND public.academic_can_manage(public.current_user_school_id(),'manage_signatures'))
))
WITH CHECK (bucket_id='academic-signatures' AND (
  public.is_master_super_admin()
  OR ((storage.foldername(name))[1]=public.current_user_school_id()::text AND public.academic_can_manage(public.current_user_school_id(),'manage_signatures'))
));
DROP POLICY IF EXISTS academic_signature_delete ON storage.objects;
CREATE POLICY academic_signature_delete ON storage.objects FOR DELETE TO authenticated
USING (bucket_id='academic-signatures' AND (
  public.is_master_super_admin()
  OR ((storage.foldername(name))[1]=public.current_user_school_id()::text AND public.academic_can_manage(public.current_user_school_id(),'manage_signatures'))
));

-- Accept a published global term into the current school without copying or changing the master template.
CREATE OR REPLACE FUNCTION public.accept_global_academic_term(p_term_id uuid, p_starts_on date DEFAULT NULL, p_ends_on date DEFAULT NULL, p_school_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_school uuid; v_term public.academic_terms%ROWTYPE; v_id uuid;
BEGIN
  SELECT school_id INTO v_school FROM public.profiles WHERE id=auth.uid() AND upper(coalesce(status,'ACTIVE'))='ACTIVE';
  IF public.is_master_super_admin() THEN v_school:=coalesce(p_school_id,v_school); END IF;
  IF v_school IS NULL OR NOT public.academic_can_manage(v_school,'manage_academic_terms') THEN RAISE EXCEPTION 'You are not authorised to receive academic terms for this school.'; END IF;
  SELECT * INTO v_term FROM public.academic_terms WHERE id=p_term_id AND status='PUBLISHED';
  IF NOT FOUND THEN RAISE EXCEPTION 'This academic term is not available for adoption.'; END IF;
  INSERT INTO public.school_academic_terms(school_id,global_term_id,title,academic_year,term_number,starts_on,ends_on,accepted_by)
  VALUES(v_school,v_term.id,v_term.title,v_term.academic_year,v_term.term_number,coalesce(p_starts_on,v_term.starts_on),coalesce(p_ends_on,v_term.ends_on),auth.uid())
  ON CONFLICT(school_id,global_term_id) DO UPDATE SET title=excluded.title,starts_on=excluded.starts_on,ends_on=excluded.ends_on
  RETURNING id INTO v_id;
  INSERT INTO public.school_week_overrides(school_academic_term_id,term_week_id,week_number,title,starts_on,ends_on)
  SELECT v_id,w.id,w.week_number,w.title,w.starts_on,w.ends_on FROM public.academic_term_weeks w
  WHERE w.term_id=v_term.id ON CONFLICT(school_academic_term_id,week_number) DO NOTHING;
  RETURN v_id;
END; $$;

-- Learner-safe assessment delivery: answer keys and rubrics never leave this server-side function.
CREATE OR REPLACE FUNCTION public.start_school_assessment(p_school_assessment_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_school uuid; v_role text; v_assessment public.school_assessments%ROWTYPE; v_global public.global_assessments%ROWTYPE; v_attempt uuid; v_count integer; v_questions jsonb;
BEGIN
  SELECT school_id,upper(coalesce(role,'')) INTO v_school,v_role FROM public.profiles WHERE id=auth.uid() AND upper(coalesce(status,'ACTIVE'))='ACTIVE';
  IF v_school IS NULL OR v_role NOT IN ('STUDENT','STUDENT_FREE') THEN RAISE EXCEPTION 'Only active learners can start an online assessment.'; END IF;
  SELECT * INTO v_assessment FROM public.school_assessments WHERE id=p_school_assessment_id AND school_id=v_school AND status='PUBLISHED';
  IF NOT FOUND THEN RAISE EXCEPTION 'This assessment is not published for your school.'; END IF;
  IF v_assessment.available_from IS NOT NULL AND now()<v_assessment.available_from THEN RAISE EXCEPTION 'This assessment has not opened yet.'; END IF;
  IF v_assessment.available_until IS NOT NULL AND now()>v_assessment.available_until THEN RAISE EXCEPTION 'The assessment submission window has closed.'; END IF;
  SELECT * INTO v_global FROM public.global_assessments WHERE id=v_assessment.global_assessment_id AND status='PUBLISHED';
  IF NOT FOUND THEN RAISE EXCEPTION 'The assessment template is not available.'; END IF;
  -- Refreshing an assessment resumes the learner's existing in-progress attempt.
  SELECT id INTO v_attempt FROM public.assessment_attempts
  WHERE school_assessment_id=v_assessment.id AND learner_id=auth.uid() AND status='IN_PROGRESS'
  ORDER BY started_at DESC LIMIT 1;
  IF v_attempt IS NULL THEN
    SELECT count(*) INTO v_count FROM public.assessment_attempts WHERE school_assessment_id=v_assessment.id AND learner_id=auth.uid();
    IF v_count>=v_assessment.max_attempts THEN RAISE EXCEPTION 'You have used all permitted attempts for this assessment.'; END IF;
    INSERT INTO public.assessment_attempts(school_id,school_assessment_id,learner_id,attempt_number)
    VALUES(v_school,v_assessment.id,auth.uid(),v_count+1) RETURNING id INTO v_attempt;
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'question_type',q.question_type,'prompt_html',q.prompt_html,'options',q.options,'marks',coalesce((SELECT marks FROM public.school_assessment_rubrics r WHERE r.school_assessment_id=v_assessment.id AND r.question_id=q.id),q.marks),'question_order',q.question_order) ORDER BY q.question_order),'[]'::jsonb)
  INTO v_questions FROM public.assessment_questions q WHERE q.assessment_id=v_global.id;
  RETURN jsonb_build_object('attempt_id',v_attempt,'title',v_assessment.title,'instructions',v_global.instructions,'duration_minutes',coalesce(v_assessment.duration_minutes,v_global.duration_minutes),'questions',v_questions);
END; $$;

CREATE OR REPLACE FUNCTION public.submit_school_assessment(p_attempt_id uuid,p_responses jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_attempt public.assessment_attempts%ROWTYPE; v_global_id uuid; v_score numeric:=0; v_max numeric:=0; v_pending boolean:=false; q record; a jsonb; v_answer text; v_key text; v_points numeric; c jsonb; v_grade text; v_percentage numeric; v_rubric jsonb; v_marks numeric; v_duration integer; v_pass_mark numeric;
BEGIN
  SELECT * INTO v_attempt FROM public.assessment_attempts WHERE id=p_attempt_id AND learner_id=auth.uid() AND status='IN_PROGRESS' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'This assessment attempt is not active or does not belong to you.'; END IF;
  IF jsonb_typeof(p_responses)<>'array' THEN RAISE EXCEPTION 'Assessment responses must be an array.'; END IF;
  SELECT global_assessment_id,duration_minutes,pass_mark INTO v_global_id,v_duration,v_pass_mark FROM public.school_assessments WHERE id=v_attempt.school_assessment_id AND school_id=v_attempt.school_id;
  IF v_duration IS NOT NULL AND now()>v_attempt.started_at + make_interval(mins=>v_duration) THEN RAISE EXCEPTION 'The assessment time limit has expired. Contact your teacher if you experienced a technical interruption.'; END IF;
  FOR q IN SELECT * FROM public.assessment_questions WHERE assessment_id=v_global_id LOOP
    SELECT coalesce((SELECT rubric FROM public.school_assessment_rubrics WHERE school_assessment_id=v_attempt.school_assessment_id AND question_id=q.id),q.rubric),
           coalesce((SELECT marks FROM public.school_assessment_rubrics WHERE school_assessment_id=v_attempt.school_assessment_id AND question_id=q.id),q.marks)
    INTO v_rubric,v_marks;
    v_max:=v_max+v_marks;
    SELECT value INTO a FROM jsonb_array_elements(p_responses) WHERE value->>'question_id'=q.id::text LIMIT 1;
    v_points:=0;
    IF q.question_type='TRUE_FALSE' THEN
      IF a IS NOT NULL AND lower(a->>'answer')=lower(q.correct_answer#>>'{}') THEN v_points:=v_marks; END IF;
    ELSIF q.question_type='SINGLE_CHOICE' THEN
      IF a IS NOT NULL AND a->'answer'=q.correct_answer THEN v_points:=v_marks; END IF;
    ELSIF q.question_type='MULTIPLE_CHOICE' THEN
      IF jsonb_typeof(a->'answer')='array' AND jsonb_typeof(q.correct_answer)='array'
         AND (SELECT array_agg(value ORDER BY value) FROM jsonb_array_elements_text(a->'answer')) =
             (SELECT array_agg(value ORDER BY value) FROM jsonb_array_elements_text(q.correct_answer)) THEN v_points:=v_marks; END IF;
    ELSIF q.question_type='SHORT_ANSWER' THEN
      v_answer:=lower(trim(coalesce(a->>'answer','')));
      v_key:=lower(trim(coalesce(q.correct_answer->>'text','')));
      IF v_key<>'' AND regexp_replace(v_answer,'\s+','','g')=regexp_replace(v_key,'\s+','','g') THEN v_points:=v_marks;
      ELSIF jsonb_typeof(v_rubric->'criteria')='array' THEN
        FOR c IN SELECT value FROM jsonb_array_elements(v_rubric->'criteria') LOOP
          IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(c->'keywords','[]'::jsonb)) k WHERE length(trim(k))>0 AND position(lower(k) in v_answer)>0) THEN v_points:=v_points+least(coalesce((c->>'points')::numeric,0),v_marks); END IF;
        END LOOP;
      END IF;
    ELSE
      v_pending:=true;
    END IF;
    v_score:=v_score+least(v_points,v_marks);
  END LOOP;
  v_percentage:=CASE WHEN v_max>0 THEN round(v_score/v_max*100,2) ELSE 0 END;
  SELECT r->>'grade' INTO v_grade FROM public.academic_grade_scales g, jsonb_array_elements(g.grade_rules) r
  WHERE g.school_id=v_attempt.school_id AND v_percentage>=coalesce((r->>'min')::numeric,0)
  ORDER BY (r->>'min')::numeric DESC LIMIT 1;
  UPDATE public.assessment_attempts SET responses=p_responses,score=v_score,objective_score=v_score,max_score=v_max,percentage=v_percentage,grade=CASE WHEN v_pending THEN NULL ELSE v_grade END,
    status=CASE WHEN v_pending THEN 'PENDING_REVIEW' ELSE 'GRADED' END,passed=CASE WHEN v_pending THEN NULL ELSE (v_percentage>=v_pass_mark) END,submitted_at=now(),
    feedback=CASE WHEN v_pending THEN 'Objective questions have been auto-marked. Written responses are awaiting teacher review.' ELSE 'Automatically graded.' END
  WHERE id=v_attempt.id;
  RETURN jsonb_build_object('score',v_score,'max_score',v_max,'percentage',v_percentage,'grade',CASE WHEN v_pending THEN NULL ELSE v_grade END,'passed',CASE WHEN v_pending THEN NULL ELSE (v_percentage>=v_pass_mark) END,'status',CASE WHEN v_pending THEN 'PENDING_REVIEW' ELSE 'GRADED' END);
END; $$;

CREATE OR REPLACE FUNCTION public.teacher_grade_assessment_attempt(p_attempt_id uuid,p_written_score numeric,p_feedback text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v public.assessment_attempts%ROWTYPE; v_pct numeric; v_grade text; v_total numeric;
BEGIN
  SELECT * INTO v FROM public.assessment_attempts WHERE id=p_attempt_id FOR UPDATE;
  IF NOT FOUND OR NOT public.academic_can_manage(v.school_id,'manage_results') THEN RAISE EXCEPTION 'You are not authorised to grade this attempt.'; END IF;
  IF v.status NOT IN ('PENDING_REVIEW','GRADED') OR p_written_score IS NULL OR p_written_score<0 OR p_written_score>(v.max_score-v.objective_score) THEN RAISE EXCEPTION 'Enter a valid written-response score within the remaining marks.'; END IF;
  v_total:=v.objective_score+p_written_score;
  v_pct:=round(v_total/v.max_score*100,2);
  SELECT r->>'grade' INTO v_grade FROM public.academic_grade_scales g, jsonb_array_elements(g.grade_rules) r
  WHERE g.school_id=v.school_id AND v_pct>=coalesce((r->>'min')::numeric,0)
  ORDER BY (r->>'min')::numeric DESC LIMIT 1;
  UPDATE public.assessment_attempts SET written_score=p_written_score,score=v_total,percentage=v_pct,grade=v_grade,passed=(v_pct >= (SELECT pass_mark FROM public.school_assessments WHERE id=v.school_assessment_id)),status='GRADED',feedback=left(coalesce(p_feedback,''),2000),graded_by=auth.uid(),graded_at=now() WHERE id=v.id;
  RETURN jsonb_build_object('score',v_total,'max_score',v.max_score,'percentage',v_pct,'grade',v_grade,'passed',(v_pct >= (SELECT pass_mark FROM public.school_assessments WHERE id=v.school_assessment_id)));
END; $$;

CREATE OR REPLACE FUNCTION public.grade_academic_activity_submission(p_submission_id uuid,p_score numeric DEFAULT NULL,p_feedback text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v public.academic_activity_submissions%ROWTYPE;
BEGIN
  SELECT * INTO v FROM public.academic_activity_submissions WHERE id=p_submission_id FOR UPDATE;
  IF NOT FOUND OR NOT (public.academic_can_manage(v.school_id,'manage_weekly_content') OR public.academic_can_manage(v.school_id,'manage_results')) THEN
    RAISE EXCEPTION 'You are not authorised to review this assignment.';
  END IF;
  IF p_score IS NOT NULL AND p_score<0 THEN RAISE EXCEPTION 'The score cannot be negative.'; END IF;
  UPDATE public.academic_activity_submissions SET score=p_score,feedback=left(coalesce(p_feedback,''),3000),
    status='REVIEWED',graded_by=auth.uid(),graded_at=now() WHERE id=v.id;
  RETURN jsonb_build_object('id',v.id,'status','REVIEWED','score',p_score);
END; $$;

GRANT EXECUTE ON FUNCTION public.accept_global_academic_term(uuid,date,date,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_school_assessment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_school_assessment(uuid,jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.teacher_grade_assessment_attempt(uuid,numeric,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.grade_academic_activity_submission(uuid,numeric,text) TO authenticated;

COMMENT ON TABLE public.school_week_items IS 'Tenant-owned weekly learning content with hierarchical parent/child units.';
COMMENT ON TABLE public.academic_week_items IS 'Hierarchical weekly course content; item_type SECTION supports nested week divisions and child learning activities.';
COMMENT ON COLUMN public.academic_week_items.content_html IS 'HTML lesson body. Client rendering must apply a strict allow-list sanitizer before inserting into the DOM.';
COMMENT ON TABLE public.academic_signatories IS 'School-authorised signatories; signature images are stored privately in academic-signatures.';
COMMENT ON TABLE public.academic_documents IS 'Immutable document data snapshots for reports, pass-slips and certificates.';
