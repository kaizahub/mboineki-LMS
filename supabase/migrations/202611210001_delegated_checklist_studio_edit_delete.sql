-- Delegated Checklist Studio assessment and learner-record editing/deletion.
-- Only the Master Super Admin can grant these explicit permissions. Other accounts
-- remain tenant-scoped and cannot cross institution boundaries.
CREATE OR REPLACE FUNCTION public.checklist_can_manage(p_school_id uuid, p_permission text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND upper(coalesce(p.status, 'ACTIVE')) = 'ACTIVE'
      AND (
        upper(coalesce(p.platform_role, '')) = 'MASTER_SUPER_ADMIN'
        OR (
          p.school_id = p_school_id
          AND (
            coalesce(p.permissions ->> p_permission, 'false') = 'true'
            OR (p_permission = 'manage_checklist_assessments'
                AND coalesce(p.permissions ->> 'manage_assessments', 'false') = 'true')
          )
        )
      )
  );
$$;
REVOKE ALL ON FUNCTION public.checklist_can_manage(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.checklist_can_manage(uuid,text) TO authenticated;

DROP POLICY IF EXISTS checklist_definitions_delegated_update ON public.checklist_definitions;
CREATE POLICY checklist_definitions_delegated_update
  ON public.checklist_definitions FOR UPDATE TO authenticated
  USING (public.checklist_can_manage(school_id, 'manage_checklist_assessments'))
  WITH CHECK (public.checklist_can_manage(school_id, 'manage_checklist_assessments'));

DROP POLICY IF EXISTS checklist_definitions_delegated_delete ON public.checklist_definitions;
CREATE POLICY checklist_definitions_delegated_delete
  ON public.checklist_definitions FOR DELETE TO authenticated
  USING (public.checklist_can_manage(school_id, 'delete_checklist_assessments'));

DROP POLICY IF EXISTS checklist_records_delegated_update ON public.checklist_learner_records;
CREATE POLICY checklist_records_delegated_update
  ON public.checklist_learner_records FOR UPDATE TO authenticated
  USING (public.checklist_can_manage(school_id, 'edit_checklist_records'))
  WITH CHECK (public.checklist_can_manage(school_id, 'edit_checklist_records'));

DROP POLICY IF EXISTS checklist_records_delegated_delete ON public.checklist_learner_records;
CREATE POLICY checklist_records_delegated_delete
  ON public.checklist_learner_records FOR DELETE TO authenticated
  USING (public.checklist_can_manage(school_id, 'delete_checklist_records'));

COMMENT ON FUNCTION public.checklist_can_manage(uuid,text) IS
  'Master Super Admin or same-tenant account explicitly granted the requested Checklist Studio power.';
