-- Allow explicitly delegated school administrators to review the same
-- school-scoped management activity history they are authorised to clear.
-- This does not grant access to another school's or platform-wide audit logs.

DROP POLICY IF EXISTS tenant_audit_logs_read ON public.tenant_audit_logs;

CREATE POLICY tenant_audit_logs_read
ON public.tenant_audit_logs FOR SELECT TO authenticated
USING (
  public.is_master_super_admin()
  OR (
    school_id = public.current_user_school_id()
    AND public.is_active_school_member()
    AND (
      public.has_school_permission('view_reports')
      OR public.has_school_permission('manage_activity_logs')
    )
  )
);

NOTIFY pgrst, 'reload schema';
