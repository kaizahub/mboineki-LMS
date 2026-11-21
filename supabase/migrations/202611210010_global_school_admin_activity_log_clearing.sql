-- Grant school-scoped management activity-log clearing to all existing school administrators.
-- Other permissions and all non-audit LMS records remain unchanged.
-- The Master Super Admin can still revoke this permission per administrator later.

UPDATE public.profiles
SET permissions = COALESCE(permissions, '{}'::jsonb)
  || jsonb_build_object('manage_activity_logs', true)
WHERE platform_role = 'SCHOOL_ADMIN'
  AND role = 'ADMIN';

NOTIFY pgrst, 'reload schema';
