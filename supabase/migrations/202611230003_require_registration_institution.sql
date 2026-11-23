-- Require a manually entered school/institution name for learner and teacher self-registration.
-- This replaces only the registration trigger function; all other account and school data remain unchanged.
CREATE OR REPLACE FUNCTION public.handle_mboineki_self_registration()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  requested_school_text text;
  requested_school_id uuid;
  requested_school_name text;
  requested_institution_name text;
  requested_role text;
  user_name text;
  registration_enabled boolean := true;
BEGIN
  IF coalesce(NEW.raw_user_meta_data ->> 'registration_source', '') <> 'self' THEN
    RETURN NEW;
  END IF;

  SELECT coalesce((settings ->> 'allowSignups')::boolean, true)
    INTO registration_enabled
  FROM public.platform_config
  WHERE id = 1;

  IF NOT coalesce(registration_enabled, true) THEN
    RAISE EXCEPTION 'New registrations are currently disabled by the platform administrator.';
  END IF;

  requested_role := upper(coalesce(NEW.raw_user_meta_data ->> 'requested_role', NEW.raw_user_meta_data ->> 'role', 'STUDENT'));
  IF requested_role NOT IN ('STUDENT','TUTOR') THEN
    RAISE EXCEPTION 'Self-registration is limited to learner and teacher accounts.';
  END IF;

  requested_school_text := trim(coalesce(NEW.raw_user_meta_data ->> 'school_id', ''));
  IF requested_school_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    requested_school_id := requested_school_text::uuid;
    SELECT name INTO requested_school_name
    FROM public.schools
    WHERE id = requested_school_id AND status = 'ACTIVE';
    IF requested_school_name IS NULL THEN
      RAISE EXCEPTION 'The selected school is not active.';
    END IF;
  ELSE
    requested_school_id := NULL;
  END IF;

  requested_institution_name := left(trim(coalesce(NEW.raw_user_meta_data ->> 'institution_name', '')), 180);
  IF length(requested_institution_name) < 2 THEN
    RAISE EXCEPTION 'Enter your full school or institution name.';
  END IF;

  user_name := left(trim(coalesce(NEW.raw_user_meta_data ->> 'name', '')), 160);
  IF length(user_name) < 2 THEN
    RAISE EXCEPTION 'Enter your full name.';
  END IF;

  INSERT INTO public.profiles (
    id, email, name, role, platform_role, school_id, institution_name, status, permissions
  )
  VALUES (
    NEW.id,
    lower(coalesce(NEW.email, '')),
    user_name,
    requested_role,
    'MEMBER',
    requested_school_id,
    requested_institution_name,
    'PENDING',
    '{}'::jsonb
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      name = EXCLUDED.name,
      role = EXCLUDED.role,
      platform_role = 'MEMBER',
      school_id = EXCLUDED.school_id,
      institution_name = EXCLUDED.institution_name,
      status = 'PENDING',
      permissions = '{}'::jsonb;

  RETURN NEW;
END;
$$;


COMMENT ON FUNCTION public.handle_mboineki_self_registration() IS
'Creates self-registered learners or teachers as PENDING members, requiring school/institution name and allowing optional subjects. Admin approval remains required.';
