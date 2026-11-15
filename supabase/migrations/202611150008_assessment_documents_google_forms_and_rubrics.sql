-- Mboineki LMS: assessment question documents, Google Forms and teacher rubric files.
-- Additive migration: existing question JSON, attempts, results and school settings are preserved.

ALTER TABLE public.global_assessments
  ADD COLUMN IF NOT EXISTS question_documents jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS question_html text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS google_form_url text;

ALTER TABLE public.school_assessments
  ADD COLUMN IF NOT EXISTS rubric_document jsonb,
  ADD COLUMN IF NOT EXISTS rubric_html text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='global_assessments_question_documents_array'
      AND conrelid='public.global_assessments'::regclass
  ) THEN
    ALTER TABLE public.global_assessments
      ADD CONSTRAINT global_assessments_question_documents_array
      CHECK (jsonb_typeof(question_documents)='array');
  END IF;
END $$;

-- Keep uploaded question papers and staff rubrics private. Paths:
-- global/<global_assessment_id>/questions/<file>
-- <school_id>/<school_assessment_id>/rubric/<file>
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES (
  'academic-assessment-resources',
  'academic-assessment-resources',
  false,
  104857600,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet',
    'application/rtf',
    'text/plain',
    'text/csv',
    'application/octet-stream'
  ]
)
ON CONFLICT(id) DO UPDATE SET
  public=false,
  file_size_limit=104857600,
  allowed_mime_types=EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS academic_assessment_resource_upload ON storage.objects;
CREATE POLICY academic_assessment_resource_upload
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id='academic-assessment-resources'
  AND (
    (
      (storage.foldername(name))[1]='global'
      AND (storage.foldername(name))[3]='questions'
      AND public.is_master_super_admin()
      AND EXISTS (
        SELECT 1 FROM public.global_assessments a
        WHERE a.id::text=(storage.foldername(name))[2]
      )
    )
    OR
    (
      (storage.foldername(name))[1]=public.current_user_school_id()::text
      AND (storage.foldername(name))[3]='rubric'
      AND public.academic_can_manage(public.current_user_school_id(),'manage_assessments')
      AND EXISTS (
        SELECT 1 FROM public.school_assessments sa
        WHERE sa.id::text=(storage.foldername(name))[2]
          AND sa.school_id=public.current_user_school_id()
      )
    )
  )
);

DROP POLICY IF EXISTS academic_assessment_resource_read ON storage.objects;
CREATE POLICY academic_assessment_resource_read
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id='academic-assessment-resources'
  AND (
    public.is_master_super_admin()
    OR
    (
      (storage.foldername(name))[1]='global'
      AND EXISTS (
        SELECT 1
        FROM public.global_assessment_targets t
        WHERE t.assessment_id::text=(storage.foldername(name))[2]
          AND t.school_id=public.current_user_school_id()
          AND t.published=true
          AND public.academic_is_school_member(t.school_id)
      )
    )
    OR
    (
      (storage.foldername(name))[1]=public.current_user_school_id()::text
      AND (storage.foldername(name))[3]='rubric'
      AND public.academic_can_manage(public.current_user_school_id(),'manage_assessments')
      AND EXISTS (
        SELECT 1 FROM public.school_assessments sa
        WHERE sa.id::text=(storage.foldername(name))[2]
          AND sa.school_id=public.current_user_school_id()
      )
    )
  )
);

DROP POLICY IF EXISTS academic_assessment_resource_delete ON storage.objects;
CREATE POLICY academic_assessment_resource_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id='academic-assessment-resources'
  AND (
    public.is_master_super_admin()
    OR
    (
      (storage.foldername(name))[1]=public.current_user_school_id()::text
      AND (storage.foldername(name))[3]='rubric'
      AND public.academic_can_manage(public.current_user_school_id(),'manage_assessments')
      AND EXISTS (
        SELECT 1 FROM public.school_assessments sa
        WHERE sa.id::text=(storage.foldername(name))[2]
          AND sa.school_id=public.current_user_school_id()
      )
    )
  )
);

COMMENT ON COLUMN public.global_assessments.question_documents IS
  'Private uploaded source papers and attachments shown to assigned schools and learners.';
COMMENT ON COLUMN public.global_assessments.question_html IS
  'Sanitised rich-text question paper content authored or pasted by the Master Super Admin.';
COMMENT ON COLUMN public.global_assessments.google_form_url IS
  'Optional HTTPS Google Forms URL embedded for learners; Google Forms response scoring is not automatically synchronised.';
COMMENT ON COLUMN public.school_assessments.rubric_document IS
  'Private teacher-uploaded marking rubric document for this school assessment.';
COMMENT ON COLUMN public.school_assessments.rubric_html IS
  'Teacher-authored or pasted marking rubric guidance.';
