-- Mboineki LMS global communications foundation (additive, tenant-safe)
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone text;

CREATE OR REPLACE FUNCTION public.sync_mboineki_profile_phone()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,auth,pg_temp AS $$
BEGIN
  UPDATE public.profiles SET phone = nullif(trim(coalesce(NEW.raw_user_meta_data->>'phone','')),'') WHERE id=NEW.id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS zzzz_mboineki_profile_phone_sync_insert ON auth.users;
DROP TRIGGER IF EXISTS zzzz_mboineki_profile_phone_sync_update ON auth.users;
CREATE TRIGGER zzzz_mboineki_profile_phone_sync_insert AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.sync_mboineki_profile_phone();
CREATE TRIGGER zzzz_mboineki_profile_phone_sync_update AFTER UPDATE OF raw_user_meta_data ON auth.users FOR EACH ROW EXECUTE FUNCTION public.sync_mboineki_profile_phone();
REVOKE ALL ON FUNCTION public.sync_mboineki_profile_phone() FROM PUBLIC,anon,authenticated;
CREATE TABLE IF NOT EXISTS public.lms_communication_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  recipient_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  recipient_email text,
  recipient_phone text,
  channel text NOT NULL CHECK(channel IN ('EMAIL','SMS')),
  subject text,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'QUEUED' CHECK(status IN ('QUEUED','SENT','FAILED')),
  provider_message_id text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS lms_communication_log_created_idx ON public.lms_communication_log(created_at DESC);
ALTER TABLE public.lms_communication_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lms_communication_log FROM anon, authenticated;
CREATE TABLE IF NOT EXISTS public.lms_welcome_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_email text NOT NULL,
  recipient_name text,
  school_name text,
  status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','SENT','FAILED')),
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS lms_welcome_queue_pending_idx ON public.lms_welcome_queue(status,created_at);
ALTER TABLE public.lms_welcome_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lms_welcome_queue FROM anon, authenticated;
CREATE OR REPLACE FUNCTION public.queue_mboineki_welcome_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,auth,pg_temp AS $$$
DECLARE v_school text;
BEGIN
  IF coalesce(NEW.raw_user_meta_data->>'registration_source','')='self' AND coalesce(NEW.email,'')<>'' THEN
    SELECT s.name INTO v_school FROM public.schools s
    WHERE s.id::text=NEW.raw_user_meta_data->>'school_id';
    INSERT INTO public.lms_welcome_queue(user_id,recipient_email,recipient_name,school_name)
    VALUES(NEW.id,NEW.email,left(coalesce(NEW.raw_user_meta_data->>'name','Learner'),160),v_school)
    ON CONFLICT(user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END $$$;
DROP TRIGGER IF EXISTS mboineki_welcome_queue_after_auth_signup ON auth.users;
CREATE TRIGGER mboineki_welcome_queue_after_auth_signup AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.queue_mboineki_welcome_email();
REVOKE ALL ON FUNCTION public.queue_mboineki_welcome_email() FROM PUBLIC,anon,authenticated;
