-- Tenant-aware Smart Checklist access for Mboineki LMS.
-- Additive: owner access remains; authorised school administrators gain read-only
-- visibility into their own school's checklists and learner records only.
ALTER TABLE public.checklist_definitions
  ADD COLUMN IF NOT EXISTS school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL;
ALTER TABLE public.checklist_learner_records
  ADD COLUMN IF NOT EXISTS school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS checklist_definitions_school_updated_idx
  ON public.checklist_definitions(school_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS checklist_learner_records_school_date_idx
  ON public.checklist_learner_records(school_id, recorded_at DESC);

CREATE OR REPLACE FUNCTION public.can_view_school_checklists(p_school_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_school_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND upper(coalesce(p.status, 'ACTIVE')) = 'ACTIVE'
      AND (
        (upper(coalesce(p.platform_role, '')) = 'MASTER_SUPER_ADMIN'
          AND upper(coalesce(p.role, '')) = 'ADMIN')
        OR
        (upper(coalesce(p.platform_role, '')) = 'SCHOOL_ADMIN'
          AND upper(coalesce(p.role, '')) = 'ADMIN'
          AND p.school_id = p_school_id)
      )
  );
$$;
REVOKE ALL ON FUNCTION public.can_view_school_checklists(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_school_checklists(uuid) TO authenticated;

DROP POLICY IF EXISTS checklist_definitions_school_admin_select ON public.checklist_definitions;
CREATE POLICY checklist_definitions_school_admin_select
  ON public.checklist_definitions FOR SELECT TO authenticated
  USING (public.can_view_school_checklists(school_id));

DROP POLICY IF EXISTS checklist_records_school_admin_select ON public.checklist_learner_records;
CREATE POLICY checklist_records_school_admin_select
  ON public.checklist_learner_records FOR SELECT TO authenticated
  USING (public.can_view_school_checklists(school_id));

-- Replace owner insert policies to validate that school_id belongs to the
-- signed-in profile (or is null for non-institutional accounts).
DROP POLICY IF EXISTS checklist_definitions_owner_insert ON public.checklist_definitions;
CREATE POLICY checklist_definitions_owner_insert
  ON public.checklist_definitions FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND (
      school_id IS NULL
      OR school_id = (SELECT p.school_id FROM public.profiles p WHERE p.id = auth.uid())
    )
  );

DROP POLICY IF EXISTS checklist_records_owner_insert ON public.checklist_learner_records;
CREATE POLICY checklist_records_owner_insert
  ON public.checklist_learner_records FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND (
      school_id IS NULL
      OR school_id = (SELECT p.school_id FROM public.profiles p WHERE p.id = auth.uid())
    )
  );

COMMENT ON COLUMN public.checklist_definitions.school_id IS
  'Tenant identifier; school admins can read their school checklist definitions through RLS.';
COMMENT ON COLUMN public.checklist_learner_records.school_id IS
  'Tenant identifier; school admins can read their school learner checklist records through RLS.';
