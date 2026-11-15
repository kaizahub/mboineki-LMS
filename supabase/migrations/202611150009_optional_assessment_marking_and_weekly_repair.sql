-- Mboineki LMS: optional assessment authoring, global scoring guides,
-- server-side automatic marking and reliable weekly-outline repair.
-- Additive and safe for existing assessments, attempts and learning content.

CREATE TABLE IF NOT EXISTS public.global_assessment_marking_guides (
  assessment_id uuid PRIMARY KEY REFERENCES public.global_assessments(id) ON DELETE CASCADE,
  rubric_documents jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(rubric_documents)='array'),
  rubric_html text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.global_assessment_marking_guides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS global_assessment_marking_guides_read ON public.global_assessment_marking_guides;
CREATE POLICY global_assessment_marking_guides_read
ON public.global_assessment_marking_guides FOR SELECT TO authenticated
USING (
  public.is_master_super_admin()
  OR EXISTS (
    SELECT 1 FROM public.global_assessment_targets t
    WHERE t.assessment_id=global_assessment_marking_guides.assessment_id
      AND public.academic_can_manage(t.school_id,'manage_assessments')
  )
);
DROP POLICY IF EXISTS global_assessment_marking_guides_master_write ON public.global_assessment_marking_guides;
CREATE POLICY global_assessment_marking_guides_master_write
ON public.global_assessment_marking_guides FOR ALL TO authenticated
USING (public.is_master_super_admin())
WITH CHECK (public.is_master_super_admin());
GRANT SELECT,INSERT,UPDATE,DELETE ON public.global_assessment_marking_guides TO authenticated;
COMMENT ON TABLE public.global_assessment_marking_guides IS
  'Root Master Super Admin-controlled marking guides; visible only to the Root Master and delegated assessment managers, never learners.';

-- Global question papers and scoring guides are uploaded only by the Root Master Super Admin.
DROP POLICY IF EXISTS academic_assessment_resource_upload ON storage.objects;
CREATE POLICY academic_assessment_resource_upload
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id='academic-assessment-resources'
  AND (
    (
      (storage.foldername(name))[1]='global'
      AND (storage.foldername(name))[3] IN ('questions','rubrics')
      AND public.is_master_super_admin()
      AND EXISTS (
        SELECT 1 FROM public.global_assessments a
        WHERE a.id::text=(storage.foldername(name))[2]
      )
    )
    OR
    (
      (storage.foldername(name))[3]='rubric'
      AND EXISTS (
        SELECT 1 FROM public.school_assessments sa
        WHERE sa.id::text=(storage.foldername(name))[2]
          AND sa.school_id::text=(storage.foldername(name))[1]
          AND public.academic_can_manage(sa.school_id,'manage_assessments')
      )
    )
  )
);

-- Global files remain private and readable only to the Master Super Admin or
-- members of a school to which the published assessment has been assigned.
DROP POLICY IF EXISTS academic_assessment_resource_read ON storage.objects;
CREATE POLICY academic_assessment_resource_read
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id='academic-assessment-resources'
  AND (
    public.is_master_super_admin()
    OR (
      (storage.foldername(name))[1]='global'
      AND (storage.foldername(name))[3]='questions'
      AND EXISTS (
        SELECT 1 FROM public.global_assessment_targets t
        JOIN public.global_assessments a ON a.id=t.assessment_id
        WHERE t.assessment_id::text=(storage.foldername(name))[2]
          AND t.school_id=public.current_user_school_id()
          AND t.published=true
          AND a.status='PUBLISHED'
          AND public.academic_is_school_member(t.school_id)
      )
    )
    OR (
      (storage.foldername(name))[1]='global'
      AND (storage.foldername(name))[3]='rubrics'
      AND EXISTS (
        SELECT 1 FROM public.global_assessment_targets t
        WHERE t.assessment_id::text=(storage.foldername(name))[2]
          AND public.academic_can_manage(t.school_id,'manage_assessments')
      )
    )
    OR (
      (storage.foldername(name))[3]='rubric'
      AND EXISTS (
        SELECT 1 FROM public.school_assessments sa
        WHERE sa.id::text=(storage.foldername(name))[2]
          AND sa.school_id::text=(storage.foldername(name))[1]
          AND public.academic_can_manage(sa.school_id,'manage_assessments')
      )
    )
  )
);

-- Only the Root Master Super Admin may remove global question papers or guides.
DROP POLICY IF EXISTS academic_assessment_resource_delete ON storage.objects;
CREATE POLICY academic_assessment_resource_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id='academic-assessment-resources'
  AND (
    public.is_master_super_admin()
    OR (
      (storage.foldername(name))[3]='rubric'
      AND EXISTS (
        SELECT 1 FROM public.school_assessments sa
        WHERE sa.id::text=(storage.foldername(name))[2]
          AND sa.school_id::text=(storage.foldername(name))[1]
          AND public.academic_can_manage(sa.school_id,'manage_assessments')
      )
    )
  )
);

-- Repair the global outline using a SECURITY DEFINER function so the button
-- does not depend on browser-side INSERT/UPSERT permissions.
CREATE OR REPLACE FUNCTION public.repair_global_academic_term_weeks(p_term_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  v_term public.academic_terms%ROWTYPE;
  v_count integer;
  v_inserted integer:=0;
BEGIN
  IF NOT public.is_master_super_admin() THEN
    RAISE EXCEPTION 'Only the Root Master Super Admin may repair the global weekly outline.';
  END IF;

  SELECT * INTO v_term FROM public.academic_terms WHERE id=p_term_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The selected global academic term was not found.'; END IF;
  IF v_term.starts_on IS NULL OR v_term.ends_on IS NULL OR v_term.ends_on<v_term.starts_on THEN
    RAISE EXCEPTION 'Set valid term start and end dates before generating weekly divisions.';
  END IF;

  v_count:=greatest(1,least(52,ceil((v_term.ends_on-v_term.starts_on+1)::numeric/7)::integer));
  INSERT INTO public.academic_term_weeks(term_id,week_number,title,starts_on,ends_on,sort_order)
  SELECT v_term.id,gs.week_no,'Week '||gs.week_no,
         v_term.starts_on+((gs.week_no-1)*7),
         least(v_term.ends_on,v_term.starts_on+((gs.week_no-1)*7)+6),
         gs.week_no
  FROM generate_series(1,v_count) AS gs(week_no)
  ON CONFLICT(term_id,week_number) DO NOTHING;
  GET DIAGNOSTICS v_inserted=ROW_COUNT;

  RETURN jsonb_build_object(
    'term_id',v_term.id,
    'inserted',v_inserted,
    'total', (SELECT count(*) FROM public.academic_term_weeks WHERE term_id=v_term.id)
  );
END;
$$;

-- Repair a school's adopted outline, copying global week references where
-- available and filling any missing week numbers from the school's term dates.
CREATE OR REPLACE FUNCTION public.repair_school_academic_term_weeks(p_school_academic_term_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  v_term public.school_academic_terms%ROWTYPE;
  v_inserted integer:=0;
  v_rows integer:=0;
  v_count integer;
  v_start date;
  v_end date;
BEGIN
  SELECT * INTO v_term
  FROM public.school_academic_terms
  WHERE id=p_school_academic_term_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'The selected school academic term was not found.'; END IF;
  IF NOT (
    public.is_master_super_admin()
    OR public.academic_can_manage(v_term.school_id,'manage_weekly_content')
  ) THEN
    RAISE EXCEPTION 'You are not authorised to repair this school weekly outline.';
  END IF;

  v_start:=v_term.starts_on;
  v_end:=v_term.ends_on;
  IF v_term.global_term_id IS NOT NULL THEN
    SELECT coalesce(v_start,t.starts_on),coalesce(v_end,t.ends_on)
    INTO v_start,v_end
    FROM public.academic_terms t
    WHERE t.id=v_term.global_term_id;

    INSERT INTO public.school_week_overrides(
      school_academic_term_id,term_week_id,week_number,title,starts_on,ends_on
    )
    SELECT v_term.id,w.id,w.week_number,w.title,
           w.starts_on,
           w.ends_on
    FROM public.academic_term_weeks w
    WHERE w.term_id=v_term.global_term_id
    ON CONFLICT(school_academic_term_id,week_number) DO NOTHING;
    GET DIAGNOSTICS v_rows=ROW_COUNT;
    v_inserted:=v_inserted+v_rows;
  END IF;

  IF v_start IS NOT NULL AND v_end IS NOT NULL
     AND v_end>=v_start THEN
    v_count:=greatest(1,least(52,ceil((v_end-v_start+1)::numeric/7)::integer));
    INSERT INTO public.school_week_overrides(
      school_academic_term_id,term_week_id,week_number,title,starts_on,ends_on
    )
    SELECT v_term.id,NULL,gs.week_no,'Week '||gs.week_no,
           v_start+((gs.week_no-1)*7),
           least(v_end,v_start+((gs.week_no-1)*7)+6)
    FROM generate_series(1,v_count) AS gs(week_no)
    ON CONFLICT(school_academic_term_id,week_number) DO NOTHING;
    GET DIAGNOSTICS v_rows=ROW_COUNT;
    v_inserted:=v_inserted+v_rows;
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.school_week_overrides
    WHERE school_academic_term_id=v_term.id
  ) THEN
    RAISE EXCEPTION 'This school term has no weekly outline and no valid dates from which to generate one.';
  END IF;

  RETURN jsonb_build_object(
    'school_academic_term_id',v_term.id,
    'inserted',v_inserted,
    'total',(SELECT count(*) FROM public.school_week_overrides WHERE school_academic_term_id=v_term.id)
  );
END;
$$;

-- Question scoring overrides are controlled centrally by the Root Master Super Admin.
DROP POLICY IF EXISTS school_assessment_rubrics_school_access ON public.school_assessment_rubrics;
DROP POLICY IF EXISTS school_assessment_rubrics_root_control ON public.school_assessment_rubrics;
CREATE POLICY school_assessment_rubrics_root_control
ON public.school_assessment_rubrics FOR ALL TO authenticated
USING (public.is_master_super_admin())
WITH CHECK (public.is_master_super_admin());

GRANT EXECUTE ON FUNCTION public.repair_global_academic_term_weeks(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.repair_school_academic_term_weeks(uuid) TO authenticated;

-- Server-side grading. Answer keys and scoring guides remain server-side.
-- Supported methods: AUTO_EXACT, AUTO_KEYWORDS, AUTO_NUMERIC, AUTO_RUBRIC, MANUAL.
CREATE OR REPLACE FUNCTION public.submit_school_assessment(p_attempt_id uuid,p_responses jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public,pg_temp
AS $$
DECLARE
  v_attempt public.assessment_attempts%ROWTYPE;
  v_global_id uuid;
  v_score numeric:=0;
  v_max numeric:=0;
  v_pending boolean:=false;
  q record;
  a jsonb;
  v_answer text;
  v_key text;
  v_points numeric;
  c jsonb;
  v_grade text;
  v_percentage numeric;
  v_rubric jsonb;
  v_marks numeric;
  v_duration integer;
  v_pass_mark numeric;
  v_method text;
  v_expected numeric;
  v_actual numeric;
  v_tolerance numeric;
  v_hits integer;
  v_correct integer;
  v_selected integer;
  v_wrong integer;
  v_criteria integer;
BEGIN
  SELECT * INTO v_attempt
  FROM public.assessment_attempts
  WHERE id=p_attempt_id AND learner_id=auth.uid() AND status='IN_PROGRESS'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This assessment attempt is not active or does not belong to you.';
  END IF;
  IF jsonb_typeof(p_responses)<>'array' THEN
    RAISE EXCEPTION 'Assessment responses must be an array.';
  END IF;

  SELECT global_assessment_id,duration_minutes,pass_mark
  INTO v_global_id,v_duration,v_pass_mark
  FROM public.school_assessments
  WHERE id=v_attempt.school_assessment_id AND school_id=v_attempt.school_id;

  IF v_duration IS NOT NULL AND now()>v_attempt.started_at+make_interval(mins=>v_duration) THEN
    RAISE EXCEPTION 'The assessment time limit has expired. Contact your teacher if you experienced a technical interruption.';
  END IF;

  FOR q IN
    SELECT * FROM public.assessment_questions
    WHERE assessment_id=v_global_id
    ORDER BY question_order
  LOOP
    SELECT
      coalesce((
        SELECT rubric FROM public.school_assessment_rubrics
        WHERE school_assessment_id=v_attempt.school_assessment_id AND question_id=q.id
      ),q.rubric,'{}'::jsonb),
      coalesce((
        SELECT marks FROM public.school_assessment_rubrics
        WHERE school_assessment_id=v_attempt.school_assessment_id AND question_id=q.id
      ),q.marks)
    INTO v_rubric,v_marks;

    v_max:=v_max+v_marks;
    SELECT value INTO a
    FROM jsonb_array_elements(p_responses)
    WHERE value->>'question_id'=q.id::text
    LIMIT 1;

    v_answer:=lower(trim(coalesce(a->>'answer','')));
    v_key:=lower(trim(coalesce(q.correct_answer->>'text',q.correct_answer#>>'{}','')));
    v_method:=coalesce(v_rubric->>'marking_method',
      CASE WHEN q.question_type='ESSAY' THEN 'MANUAL' ELSE 'AUTO_EXACT' END);
    v_points:=0;

    IF v_method='MANUAL' THEN
      v_pending:=true;

    ELSIF q.question_type='TRUE_FALSE' THEN
      IF a IS NOT NULL AND lower(trim(coalesce(a->>'answer','')))=lower(trim(coalesce(q.correct_answer#>>'{}',''))) THEN
        v_points:=v_marks;
      END IF;

    ELSIF q.question_type='SINGLE_CHOICE' THEN
      IF a IS NOT NULL AND a->'answer'=q.correct_answer THEN
        v_points:=v_marks;
      END IF;

    ELSIF q.question_type='MULTIPLE_CHOICE' THEN
      IF a IS NOT NULL AND jsonb_typeof(a->'answer')='array'
         AND jsonb_typeof(q.correct_answer)='array' THEN
        SELECT count(*) INTO v_correct FROM jsonb_array_elements_text(q.correct_answer);
        SELECT count(*) INTO v_selected FROM jsonb_array_elements_text(a->'answer');
        SELECT count(*) INTO v_hits
        FROM jsonb_array_elements_text(a->'answer') x
        WHERE x IN (SELECT value FROM jsonb_array_elements_text(q.correct_answer));
        IF v_hits=v_correct AND v_selected=v_correct THEN
          v_points:=v_marks;
        ELSIF coalesce((v_rubric->>'partial_credit')::boolean,false) AND v_correct>0 THEN
          v_wrong:=greatest(0,v_selected-v_hits);
          v_points:=greatest(0,least(v_marks,
            round(((v_hits::numeric/v_correct)-(v_wrong::numeric/greatest(v_selected,1)))*v_marks,2)));
        END IF;
      END IF;

    ELSIF q.question_type='SHORT_ANSWER' THEN
      IF v_method='AUTO_EXACT' THEN
        IF v_key<>'' AND regexp_replace(v_answer,'\s+','','g')=regexp_replace(v_key,'\s+','','g') THEN
          v_points:=v_marks;
        ELSIF v_key='' THEN
          v_pending:=true;
        END IF;

      ELSIF v_method='AUTO_NUMERIC' THEN
        v_expected:=NULL;
        v_actual:=NULL;
        IF v_key ~ '^-?[0-9]+([.][0-9]+)?$' THEN v_expected:=v_key::numeric; END IF;
        IF v_answer ~ '^-?[0-9]+([.][0-9]+)?$' THEN v_actual:=v_answer::numeric; END IF;
        v_tolerance:=greatest(0,coalesce((v_rubric->>'tolerance')::numeric,0));
        IF v_expected IS NULL OR v_actual IS NULL THEN
          v_pending:=true;
        ELSIF abs(v_actual-v_expected)<=v_tolerance THEN
          v_points:=v_marks;
        END IF;

      ELSIF v_method IN ('AUTO_KEYWORDS','AUTO_RUBRIC') THEN
        v_criteria:=jsonb_array_length(coalesce(v_rubric->'criteria','[]'::jsonb));
        IF v_criteria=0 THEN
          v_pending:=true;
        ELSE
          FOR c IN SELECT value FROM jsonb_array_elements(v_rubric->'criteria') LOOP
            SELECT count(*) INTO v_hits
            FROM jsonb_array_elements_text(coalesce(c->'keywords','[]'::jsonb)) k
            WHERE length(trim(k))>0 AND position(lower(trim(k)) in v_answer)>0;
            IF v_hits>0 THEN
              v_points:=v_points+least(coalesce((c->>'points')::numeric,v_marks/v_criteria),v_marks);
            END IF;
          END LOOP;
          v_points:=least(v_points,v_marks);
        END IF;
      ELSE
        v_pending:=true;
      END IF;

    ELSIF q.question_type='ESSAY' THEN
      IF v_method<>'AUTO_RUBRIC' OR jsonb_array_length(coalesce(v_rubric->'criteria','[]'::jsonb))=0 THEN
        v_pending:=true;
      ELSE
        v_criteria:=jsonb_array_length(v_rubric->'criteria');
        FOR c IN SELECT value FROM jsonb_array_elements(v_rubric->'criteria') LOOP
          SELECT count(*) INTO v_hits
          FROM jsonb_array_elements_text(coalesce(c->'keywords','[]'::jsonb)) k
          WHERE length(trim(k))>0 AND position(lower(trim(k)) in v_answer)>0;
          IF v_hits>0 THEN
            v_points:=v_points+least(coalesce((c->>'points')::numeric,v_marks/v_criteria),v_marks);
          END IF;
        END LOOP;
        v_points:=least(v_points,v_marks);
      END IF;

    ELSE
      v_pending:=true;
    END IF;

    v_score:=v_score+least(v_points,v_marks);
  END LOOP;

  v_percentage:=CASE WHEN v_max>0 THEN round(v_score/v_max*100,2) ELSE 0 END;
  SELECT r->>'grade' INTO v_grade
  FROM public.academic_grade_scales g,jsonb_array_elements(g.grade_rules) r
  WHERE g.school_id=v_attempt.school_id
    AND v_percentage>=coalesce((r->>'min')::numeric,0)
  ORDER BY (r->>'min')::numeric DESC
  LIMIT 1;

  UPDATE public.assessment_attempts
  SET responses=p_responses,
      score=v_score,
      objective_score=v_score,
      written_score=0,
      max_score=v_max,
      percentage=v_percentage,
      grade=CASE WHEN v_pending THEN NULL ELSE v_grade END,
      status=CASE WHEN v_pending THEN 'PENDING_REVIEW' ELSE 'GRADED' END,
      passed=CASE WHEN v_pending THEN NULL ELSE (v_percentage>=v_pass_mark) END,
      submitted_at=now(),
      feedback=CASE
        WHEN v_pending THEN 'Automatically marked questions have been scored. Responses configured for teacher review are pending.'
        ELSE 'Automatically graded using the configured answer keys and scoring criteria.'
      END
  WHERE id=v_attempt.id;

  RETURN jsonb_build_object(
    'score',v_score,
    'max_score',v_max,
    'percentage',v_percentage,
    'grade',CASE WHEN v_pending THEN NULL ELSE v_grade END,
    'passed',CASE WHEN v_pending THEN NULL ELSE (v_percentage>=v_pass_mark) END,
    'status',CASE WHEN v_pending THEN 'PENDING_REVIEW' ELSE 'GRADED' END
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_school_assessment(uuid,jsonb) TO authenticated;
