-- Secure account-bound access codes for the direct-payment flow.
-- The code may be redeemed only by its assigned active profile. The paid access period starts at redemption.
ALTER TABLE public.subscription_access_code_tokens
  ADD COLUMN IF NOT EXISTS intended_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS access_duration_days integer NOT NULL DEFAULT 30;
ALTER TABLE public.subscription_access_code_tokens
  DROP CONSTRAINT IF EXISTS access_code_duration_valid;
ALTER TABLE public.subscription_access_code_tokens
  ADD CONSTRAINT access_code_duration_valid CHECK (access_duration_days BETWEEN 1 AND 3650);

-- Old unassigned codes cannot be redeemed under the stricter account-binding model.
UPDATE public.subscription_access_code_tokens
SET revoked_at=now(), revoke_reason='Replaced by account-bound access-code workflow'
WHERE redeemed_at IS NULL AND revoked_at IS NULL AND intended_user_id IS NULL;

CREATE OR REPLACE FUNCTION public.redeem_subscription_access_code(p_token_hash text,p_user_id uuid)
RETURNS TABLE(grant_id uuid,feature_keys text[])
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE t public.subscription_access_code_tokens%ROWTYPE; g uuid; target_status text;
BEGIN
  IF p_user_id IS NULL THEN RAISE EXCEPTION 'Authenticated account required'; END IF;
  SELECT status INTO target_status FROM public.profiles WHERE id=p_user_id;
  IF target_status IS NULL OR upper(coalesce(target_status,'ACTIVE')) <> 'ACTIVE' THEN
    RAISE EXCEPTION 'Active registered account required';
  END IF;
  SELECT * INTO t FROM public.subscription_access_code_tokens WHERE token_hash=p_token_hash FOR UPDATE;
  IF NOT FOUND OR t.redeemed_at IS NOT NULL OR t.revoked_at IS NOT NULL OR t.expires_at<=now() THEN
    RAISE EXCEPTION 'Access code invalid, expired, revoked, or already redeemed';
  END IF;
  IF t.intended_user_id IS NULL OR t.intended_user_id <> p_user_id THEN
    RAISE EXCEPTION 'This access code is assigned to a different registered account';
  END IF;
  INSERT INTO public.subscription_access_grants(user_id,feature_keys,reason,starts_at,expires_at,granted_by)
  VALUES(p_user_id,t.feature_keys,'Direct payment access code: '||t.reason,now(),now()+make_interval(days=>t.access_duration_days),t.created_by)
  RETURNING id INTO g;
  UPDATE public.subscription_access_code_tokens
  SET redeemed_by=p_user_id,redeemed_at=now(),redeemed_grant_id=g
  WHERE id=t.id;
  RETURN QUERY SELECT g,t.feature_keys;
END $$;
REVOKE ALL ON FUNCTION public.redeem_subscription_access_code(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_subscription_access_code(text,uuid) TO service_role;
