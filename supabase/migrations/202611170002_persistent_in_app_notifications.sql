-- Durable, tenant-scoped in-app notifications for Mboineki LMS.
-- Email remains Supabase Auth's responsibility; this provides a second,
-- persistent channel inside the authenticated LMS.

CREATE TABLE IF NOT EXISTS public.lms_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 180),
  body text NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 4000),
  category text NOT NULL DEFAULT 'GENERAL'
    CHECK (category IN ('GENERAL','ACADEMIC','ACCOUNT','URGENT')),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lms_notifications_recipient_created_idx
  ON public.lms_notifications (recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS lms_notifications_school_created_idx
  ON public.lms_notifications (school_id, created_at DESC);

ALTER TABLE public.lms_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lms_notifications_read_own ON public.lms_notifications;
CREATE POLICY lms_notifications_read_own
  ON public.lms_notifications FOR SELECT TO authenticated
  USING (recipient_id = auth.uid());

REVOKE ALL ON public.lms_notifications FROM anon, authenticated;
GRANT SELECT ON public.lms_notifications TO authenticated;

CREATE OR REPLACE FUNCTION public.list_lms_notification_recipients(p_school_id uuid)
RETURNS TABLE(id uuid, full_name text, account_role text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  sender_profile public.profiles%ROWTYPE;
  is_master boolean;
BEGIN
  SELECT * INTO sender_profile FROM public.profiles WHERE profiles.id = auth.uid();
  IF sender_profile.id IS NULL THEN
    RAISE EXCEPTION 'Your LMS profile could not be verified.';
  END IF;
  is_master := upper(coalesce(sender_profile.platform_role, '')) = 'MASTER_SUPER_ADMIN';
  IF NOT is_master AND (
    sender_profile.school_id IS DISTINCT FROM p_school_id
    OR upper(coalesce(sender_profile.role, '')) NOT IN ('ADMIN','TUTOR')
    AND upper(coalesce(sender_profile.platform_role, '')) <> 'SCHOOL_ADMIN'
  ) THEN
    RAISE EXCEPTION 'You are not authorised to send school notifications.';
  END IF;
  RETURN QUERY
    SELECT p.id, coalesce(p.name, 'LMS user')::text,
           upper(coalesce(p.role, 'MEMBER'))::text
    FROM public.profiles p
    WHERE p.school_id = p_school_id
      AND upper(coalesce(p.status, 'ACTIVE')) = 'ACTIVE'
      AND p.id <> auth.uid()
    ORDER BY p.name;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_lms_notification(
  p_recipient_id uuid,
  p_title text,
  p_body text,
  p_category text DEFAULT 'GENERAL'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  sender_profile public.profiles%ROWTYPE;
  recipient_profile public.profiles%ROWTYPE;
  notification_id uuid;
  is_master boolean;
BEGIN
  SELECT * INTO sender_profile FROM public.profiles WHERE profiles.id = auth.uid();
  IF sender_profile.id IS NULL THEN
    RAISE EXCEPTION 'Your LMS profile could not be verified.';
  END IF;
  is_master := upper(coalesce(sender_profile.platform_role, '')) = 'MASTER_SUPER_ADMIN';
  IF NOT is_master AND (
    upper(coalesce(sender_profile.role, '')) NOT IN ('ADMIN','TUTOR')
    AND upper(coalesce(sender_profile.platform_role, '')) <> 'SCHOOL_ADMIN'
  ) THEN
    RAISE EXCEPTION 'Only authorised school staff can send notifications.';
  END IF;
  SELECT * INTO recipient_profile
    FROM public.profiles
    WHERE profiles.id = p_recipient_id
      AND upper(coalesce(profiles.status, 'ACTIVE')) = 'ACTIVE';
  IF recipient_profile.id IS NULL THEN
    RAISE EXCEPTION 'The selected recipient is not an active LMS account.';
  END IF;
  IF recipient_profile.school_id IS NULL
     OR (NOT is_master AND recipient_profile.school_id IS DISTINCT FROM sender_profile.school_id) THEN
    RAISE EXCEPTION 'You can only notify users within your authorised school.';
  END IF;
  IF length(trim(coalesce(p_title,''))) NOT BETWEEN 1 AND 180
     OR length(trim(coalesce(p_body,''))) NOT BETWEEN 1 AND 4000 THEN
    RAISE EXCEPTION 'Enter a title and a message (maximum 4000 characters).';
  END IF;
  INSERT INTO public.lms_notifications
    (school_id, recipient_id, sender_id, title, body, category)
  VALUES
    (recipient_profile.school_id, recipient_profile.id, sender_profile.id,
     trim(p_title), trim(p_body),
     CASE WHEN upper(coalesce(p_category,'GENERAL')) IN ('GENERAL','ACADEMIC','ACCOUNT','URGENT')
       THEN upper(p_category) ELSE 'GENERAL' END)
  RETURNING id INTO notification_id;
  RETURN notification_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_lms_notification_read(p_notification_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  UPDATE public.lms_notifications
     SET read_at = coalesce(read_at, now())
   WHERE id = p_notification_id
     AND recipient_id = auth.uid();
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.list_lms_notification_recipients(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.send_lms_notification(uuid,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_lms_notification_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_lms_notification_recipients(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_lms_notification(uuid,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_lms_notification_read(uuid) TO authenticated;

COMMENT ON TABLE public.lms_notifications IS
  'Persistent private in-app notifications. Recipients can read only their own notifications; authorised staff send through validated RPCs.';
