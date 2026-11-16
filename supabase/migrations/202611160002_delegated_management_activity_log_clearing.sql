-- Delegated, tenant-scoped management activity log clearing.
-- Clearing activity never deletes school, account, learning or assessment data.
-- A separate protected ledger records every clear operation.

CREATE TABLE IF NOT EXISTS public.management_activity_clear_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL,
  scope text NOT NULL CHECK (scope IN ('PLATFORM', 'SCHOOL')),
  deleted_count integer NOT NULL DEFAULT 0 CHECK (deleted_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS management_activity_clear_events_created_idx
  ON public.management_activity_clear_events(created_at DESC);
CREATE INDEX IF NOT EXISTS management_activity_clear_events_school_idx
  ON public.management_activity_clear_events(school_id, created_at DESC);

ALTER TABLE public.management_activity_clear_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.management_activity_clear_events FROM anon, authenticated;
GRANT ALL ON public.management_activity_clear_events TO service_role;

CREATE OR REPLACE FUNCTION public.clear_management_activity_logs(
  p_actor_id uuid,
  p_school_id uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_record public.profiles%ROWTYPE;
  deleted_rows integer := 0;
  actor_is_master boolean := false;
BEGIN
  -- This RPC is deliberately callable only by the trusted tenant-admin Edge Function.
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'This operation must be performed by the secure management service.'
      USING ERRCODE = '42501';
  END IF;

  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'A valid acting administrator is required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO actor_record
  FROM public.profiles
  WHERE id = p_actor_id
  FOR UPDATE;

  IF NOT FOUND OR upper(coalesce(actor_record.status, 'ACTIVE')) <> 'ACTIVE' THEN
    RAISE EXCEPTION 'The acting administrator is missing or inactive.'
      USING ERRCODE = '42501';
  END IF;

  actor_is_master := actor_record.platform_role = 'MASTER_SUPER_ADMIN';

  IF NOT actor_is_master THEN
    IF actor_record.platform_role <> 'SCHOOL_ADMIN'
       OR actor_record.role <> 'ADMIN'
       OR (actor_record.permissions -> 'manage_activity_logs') IS DISTINCT FROM 'true'::jsonb THEN
      RAISE EXCEPTION 'The Master Super Admin has not delegated activity-log management to this account.'
        USING ERRCODE = '42501';
    END IF;

    IF p_school_id IS NULL OR p_school_id <> actor_record.school_id THEN
      RAISE EXCEPTION 'School administrators may clear activity logs for their own school only.'
        USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.schools
      WHERE id = actor_record.school_id AND status = 'ACTIVE'
    ) THEN
      RAISE EXCEPTION 'Your school is inactive. Activity logs cannot be cleared.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF p_school_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.schools WHERE id = p_school_id
  ) THEN
    RAISE EXCEPTION 'The selected school was not found.'
      USING ERRCODE = '22023';
  END IF;

  IF p_school_id IS NULL THEN
    DELETE FROM public.tenant_audit_logs WHERE true;
  ELSE
    DELETE FROM public.tenant_audit_logs WHERE school_id = p_school_id;
  END IF;
  GET DIAGNOSTICS deleted_rows = ROW_COUNT;

  INSERT INTO public.management_activity_clear_events
    (actor_id, school_id, scope, deleted_count)
  VALUES (
    p_actor_id,
    p_school_id,
    CASE WHEN p_school_id IS NULL THEN 'PLATFORM' ELSE 'SCHOOL' END,
    deleted_rows
  );

  RETURN deleted_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_management_activity_logs(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clear_management_activity_logs(uuid, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
