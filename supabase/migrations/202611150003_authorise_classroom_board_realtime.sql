-- Mboineki LMS: tenant-safe authorisation for private Realtime channels.
-- This migration is deliberately self-contained: the current main-branch
-- multi-tenant migration does not create policies on realtime.messages.
-- Apply once in Supabase SQL Editor before deploying the frontend changes.

CREATE OR REPLACE FUNCTION public.can_access_mboineki_realtime_topic()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.is_master_super_admin()
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      JOIN public.schools s ON s.id = p.school_id
      WHERE p.id = auth.uid()
        AND p.school_id IS NOT NULL
        AND upper(coalesce(p.status, 'ACTIVE')) = 'ACTIVE'
        AND upper(coalesce(s.status, 'SUSPENDED')) = 'ACTIVE'
        AND (
          realtime.topic() LIKE ('lms-chat-' || p.school_id::text || '-%')
          OR realtime.topic() LIKE ('lms-media-' || p.school_id::text || '-%')
          OR realtime.topic() LIKE ('lms-classroom-board-' || p.school_id::text || '-%')
        )
    );
$$;

-- Recreate the tenant allow policy and restrictive guard. The guard prevents
-- older permissive policies from granting access across school boundaries.
DROP POLICY IF EXISTS mboineki_realtime_tenant_allow ON realtime.messages;
DROP POLICY IF EXISTS mboineki_realtime_tenant_guard ON realtime.messages;
DROP POLICY IF EXISTS mboineki_realtime_deny_anon ON realtime.messages;

CREATE POLICY mboineki_realtime_tenant_allow
ON realtime.messages AS PERMISSIVE
FOR ALL TO authenticated
USING (public.can_access_mboineki_realtime_topic())
WITH CHECK (public.can_access_mboineki_realtime_topic());

CREATE POLICY mboineki_realtime_tenant_guard
ON realtime.messages AS RESTRICTIVE
FOR ALL TO authenticated
USING (public.can_access_mboineki_realtime_topic())
WITH CHECK (public.can_access_mboineki_realtime_topic());

CREATE POLICY mboineki_realtime_deny_anon
ON realtime.messages AS RESTRICTIVE
FOR ALL TO anon
USING (false)
WITH CHECK (false);

GRANT SELECT, INSERT ON realtime.messages TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_mboineki_realtime_topic() TO authenticated;

NOTIFY pgrst, 'reload schema';
