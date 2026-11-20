-- Checklist Studio v2 scored-record support. Additive to the existing tables.
-- Requires 202611200002_checklist_tenant_aware_access.sql for school_id and
-- school-admin read policies.
ALTER TABLE public.checklist_learner_records
  ADD COLUMN IF NOT EXISTS scored_earned numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS scored_max numeric(10,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS scored_percent numeric(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS report_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checklist_scored_earned_nonnegative') THEN
    ALTER TABLE public.checklist_learner_records ADD CONSTRAINT checklist_scored_earned_nonnegative CHECK (scored_earned >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checklist_scored_max_nonnegative') THEN
    ALTER TABLE public.checklist_learner_records ADD CONSTRAINT checklist_scored_max_nonnegative CHECK (scored_max >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checklist_scored_percent_range') THEN
    ALTER TABLE public.checklist_learner_records ADD CONSTRAINT checklist_scored_percent_range CHECK (scored_percent BETWEEN 0 AND 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checklist_report_snapshot_object') THEN
    ALTER TABLE public.checklist_learner_records ADD CONSTRAINT checklist_report_snapshot_object CHECK (jsonb_typeof(report_snapshot) = 'object');
  END IF;
END $;

CREATE INDEX IF NOT EXISTS checklist_records_school_subject_class_date_idx
  ON public.checklist_learner_records(school_id, subject, class_name, recorded_at DESC);

-- Replace insert policies with role-aware, tenant-validated policies. RLS policies
-- are permissive by default, so remove the legacy owner insert policy first.
DROP POLICY IF EXISTS checklist_records_owner_insert ON public.checklist_learner_records;
DROP POLICY IF EXISTS checklist_learner_records_v2_teacher_insert ON public.checklist_learner_records;
CREATE POLICY checklist_learner_records_v2_teacher_insert
  ON public.checklist_learner_records FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND upper(coalesce(p.status, 'ACTIVE')) = 'ACTIVE'
        AND (
          upper(coalesce(p.role, '')) IN ('TEACHER','INSTRUCTOR')
          OR (upper(coalesce(p.platform_role, '')) = 'MASTER_SUPER_ADMIN'
              AND upper(coalesce(p.role, '')) = 'ADMIN')
        )
        AND (public.checklist_learner_records.school_id IS NULL OR public.checklist_learner_records.school_id = p.school_id)
    )
  );

-- Restrict owner updates to the owner and their current tenant; preserve existing
-- select/delete owner policies. Records are immutable from the application UI.
DROP POLICY IF EXISTS checklist_records_owner_update ON public.checklist_learner_records;
CREATE POLICY checklist_records_owner_update
  ON public.checklist_learner_records FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (
    owner_id = auth.uid()
    AND (school_id IS NULL OR school_id = (SELECT p.school_id FROM public.profiles p WHERE p.id = auth.uid()))
  );

COMMENT ON COLUMN public.checklist_learner_records.report_snapshot IS
  'Immutable assessment, scored items, outcomes, logo, teacher and learner report metadata snapshot for historical print.';
COMMENT ON COLUMN public.checklist_learner_records.scored_earned IS 'Earned marks from scored checklist items.';
COMMENT ON COLUMN public.checklist_learner_records.scored_max IS 'Maximum applicable marks excluding N/A items.';
COMMENT ON COLUMN public.checklist_learner_records.scored_percent IS 'Earned / applicable maximum, stored to two decimals.';

-- Apply the same role and tenant restrictions to assessment definition inserts.
DROP POLICY IF EXISTS checklist_definitions_owner_insert ON public.checklist_definitions;
CREATE POLICY checklist_definitions_v2_teacher_insert
  ON public.checklist_definitions FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND upper(coalesce(p.status, 'ACTIVE')) = 'ACTIVE'
        AND (
          upper(coalesce(p.role, '')) IN ('TEACHER','INSTRUCTOR')
          OR (upper(coalesce(p.platform_role, '')) = 'MASTER_SUPER_ADMIN'
              AND upper(coalesce(p.role, '')) = 'ADMIN')
        )
        AND (public.checklist_definitions.school_id IS NULL OR public.checklist_definitions.school_id = p.school_id)
    )
  );
