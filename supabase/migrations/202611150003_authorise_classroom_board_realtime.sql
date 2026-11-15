-- Authorise the dedicated, tenant-scoped collaborative whiteboard Realtime topic.
-- The whiteboard now has its own channel so its callbacks are registered before
-- subscribe(); this topic must pass the same tenant boundary as chat and media.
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
        AND upper(coalesce(p.status,'ACTIVE')) = 'ACTIVE'
        AND upper(coalesce(s.status,'SUSPENDED')) = 'ACTIVE'
        AND (
          realtime.topic() LIKE ('lms-chat-' || p.school_id::text || '-%')
          OR realtime.topic() LIKE ('lms-media-' || p.school_id::text || '-%')
          OR realtime.topic() LIKE ('lms-classroom-board-' || p.school_id::text || '-%')
        )
    );
$$;

GRANT EXECUTE ON FUNCTION public.can_access_mboineki_realtime_topic() TO authenticated;

NOTIFY pgrst, 'reload schema';
