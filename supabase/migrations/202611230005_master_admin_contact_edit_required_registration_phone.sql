-- Required phone on new self-registration and Master Super Admin account contact editing.
-- Additive: preserve all existing account, school, role, and permission data.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS institution_name text;

CREATE OR REPLACE FUNCTION public.handle_mboineki_self_registration()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  requested_role text;
  requested_institution_name text;
  requested_school_id uuid;
  user_name text;
  phone_number text;
  registration_enabled boolean := true;
  institution_nature text;
  selected_subjects jsonb;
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

  requested_institution_name := left(trim(coalesce(NEW.raw_user_meta_data ->> 'institution_name', '')), 180);
  IF length(requested_institution_name) < 2 THEN
    RAISE EXCEPTION 'Enter your full school or institution name.';
  END IF;
  user_name := left(trim(coalesce(NEW.raw_user_meta_data ->> 'name', '')), 160);
  IF length(user_name) < 2 THEN
    RAISE EXCEPTION 'Enter your full name.';
  END IF;

  phone_number := left(trim(coalesce(NEW.raw_user_meta_data ->> 'phone', '')), 30);
  IF length(phone_number) < 7
     OR phone_number !~ '^[+0-9() .-]+$'
     OR length(regexp_replace(phone_number, '[^0-9]', '', 'g')) < 7 THEN
    RAISE EXCEPTION 'Enter a valid phone number. Phone number is required.';
  END IF;

  institution_nature := left(trim(coalesce(NEW.raw_user_meta_data ->> 'institution_nature', '')), 80);
  selected_subjects := CASE
    WHEN jsonb_typeof(coalesce(NEW.raw_user_meta_data -> 'selected_subjects','[]'::jsonb)) = 'array'
      THEN coalesce(NEW.raw_user_meta_data -> 'selected_subjects','[]'::jsonb)
    ELSE '[]'::jsonb
  END;

  SELECT id INTO requested_school_id
  FROM public.schools
  WHERE status = 'ACTIVE'
    AND lower(trim(name)) = lower(trim(requested_institution_name))
  ORDER BY created_at
  LIMIT 1;

  INSERT INTO public.profiles (
    id, email, name, phone, role, platform_role, school_id, institution_name, status, permissions
  )
  VALUES (
    NEW.id, lower(coalesce(NEW.email,'')), user_name, phone_number, requested_role, 'MEMBER',
    requested_school_id, requested_institution_name, 'PENDING', '{}'::jsonb
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      name = EXCLUDED.name,
      phone = EXCLUDED.phone,
      role = EXCLUDED.role,
      institution_name = EXCLUDED.institution_name,
      school_id = EXCLUDED.school_id,
      status = 'PENDING';

  IF requested_school_id IS NULL THEN
    INSERT INTO public.institution_registration_requests
      (applicant_id, institution_name, institution_nature, requested_role, selected_subjects)
    VALUES (NEW.id, requested_institution_name, institution_nature, requested_role, selected_subjects)
    ON CONFLICT (applicant_id) DO UPDATE
      SET institution_name = EXCLUDED.institution_name,
          institution_nature = EXCLUDED.institution_nature,
          requested_role = EXCLUDED.requested_role,
          selected_subjects = EXCLUDED.selected_subjects,
          status = 'PENDING',
          reviewed_by = NULL,
          reviewed_at = NULL,
          review_note = NULL,
          approved_school_id = NULL,
          updated_at = now();
  ELSE
    DELETE FROM public.institution_registration_requests WHERE applicant_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON COLUMN public.profiles.phone IS 'Phone number provided during registration and editable by the Master Super Admin.';
NOTIFY pgrst, 'reload schema';
