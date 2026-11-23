-- Registration trigger repair and Master Super Admin institution approval workflow.
-- Additive and isolated: existing schools/accounts/permissions remain intact.

CREATE TABLE IF NOT EXISTS public.institution_registration_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  institution_name text NOT NULL,
  institution_nature text,
  requested_role text NOT NULL CHECK (requested_role IN ('STUDENT','TUTOR')),
  selected_subjects jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_note text,
  approved_school_id uuid REFERENCES public.schools(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.institution_registration_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS institution_registration_requests_master_read ON public.institution_registration_requests;
CREATE POLICY institution_registration_requests_master_read
  ON public.institution_registration_requests FOR SELECT TO authenticated
  USING (public.is_master_super_admin());
GRANT SELECT ON public.institution_registration_requests TO authenticated;
GRANT ALL ON public.institution_registration_requests TO service_role;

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
    id, email, name, role, platform_role, school_id, institution_name, status, permissions
  )
  VALUES (
    NEW.id, lower(coalesce(NEW.email,'')), user_name, requested_role, 'MEMBER',
    requested_school_id, requested_institution_name, 'PENDING', '{}'::jsonb
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      name = EXCLUDED.name,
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

DROP TRIGGER IF EXISTS zz_mboineki_self_registration_profile ON auth.users;
CREATE TRIGGER zz_mboineki_self_registration_profile
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_mboineki_self_registration();

CREATE OR REPLACE FUNCTION public.master_review_institution_request(request_id uuid, decision text, note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  req public.institution_registration_requests%ROWTYPE;
  approved_school uuid;
  base_slug text;
  candidate_slug text;
  suffix integer := 0;
BEGIN
  IF NOT public.is_master_super_admin() THEN
    RAISE EXCEPTION 'Only the Master Super Admin may review institution requests.';
  END IF;
  IF upper(decision) NOT IN ('APPROVE','REJECT') THEN
    RAISE EXCEPTION 'Decision must be APPROVE or REJECT.';
  END IF;
  SELECT * INTO req FROM public.institution_registration_requests WHERE id=request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Institution request not found.'; END IF;
  IF req.status <> 'PENDING' THEN RAISE EXCEPTION 'This request has already been reviewed.'; END IF;

  IF upper(decision) = 'REJECT' THEN
    UPDATE public.institution_registration_requests
    SET status='REJECTED', reviewed_by=auth.uid(), reviewed_at=now(),
        review_note=left(coalesce(note,''),1000), updated_at=now()
    WHERE id=request_id;
    RETURN jsonb_build_object('status','REJECTED');
  END IF;

  SELECT id INTO approved_school FROM public.schools
    WHERE lower(trim(name))=lower(trim(req.institution_name))
    ORDER BY created_at LIMIT 1;

  IF approved_school IS NULL THEN
    base_slug := trim(both '-' from regexp_replace(lower(req.institution_name),'[^a-z0-9]+','-','g'));
    IF base_slug = '' THEN base_slug := 'institution'; END IF;
    candidate_slug := left(base_slug,70);
    WHILE EXISTS (SELECT 1 FROM public.schools WHERE slug=candidate_slug) LOOP
      suffix := suffix + 1;
      candidate_slug := left(base_slug,65) || '-' || suffix::text;
    END LOOP;
    INSERT INTO public.schools(name,slug,status,created_by)
    VALUES (req.institution_name,candidate_slug,'ACTIVE',req.applicant_id)
    RETURNING id INTO approved_school;
  END IF;

  UPDATE public.profiles SET school_id=approved_school, institution_name=req.institution_name
    WHERE id=req.applicant_id;
  UPDATE public.institution_registration_requests
    SET status='APPROVED', reviewed_by=auth.uid(), reviewed_at=now(),
        review_note=left(coalesce(note,''),1000), approved_school_id=approved_school, updated_at=now()
    WHERE id=request_id;
  RETURN jsonb_build_object('status','APPROVED','school_id',approved_school);
END;
$$;

GRANT EXECUTE ON FUNCTION public.master_review_institution_request(uuid,text,text) TO authenticated;
COMMENT ON TABLE public.institution_registration_requests IS 'Pending new institution requests submitted during learner/teacher self-registration. Visible to Master Super Admin only.';
NOTIFY pgrst, 'reload schema';
