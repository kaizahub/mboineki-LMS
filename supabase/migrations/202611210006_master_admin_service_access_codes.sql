-- Single-use, expiring Master Super Admin service-access tokens. Plaintext tokens are never stored.
CREATE TABLE IF NOT EXISTS public.subscription_access_code_tokens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 token_hash text NOT NULL UNIQUE,
 feature_keys text[] NOT NULL,
 reason text NOT NULL,
 created_by uuid NOT NULL REFERENCES public.profiles(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 redeemed_by uuid REFERENCES public.profiles(id),
 redeemed_at timestamptz,
 redeemed_grant_id uuid REFERENCES public.subscription_access_grants(id),
 revoked_at timestamptz,
 revoked_by uuid REFERENCES public.profiles(id),
 revoke_reason text,
 CONSTRAINT access_code_features_nonempty CHECK (cardinality(feature_keys)>0),
 CONSTRAINT access_code_expiry_future CHECK (expires_at>created_at)
);
CREATE INDEX IF NOT EXISTS subscription_access_code_tokens_active_idx ON public.subscription_access_code_tokens(expires_at) WHERE redeemed_at IS NULL AND revoked_at IS NULL;
ALTER TABLE public.subscription_access_code_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subscription_access_code_tokens FROM anon, authenticated;
CREATE OR REPLACE FUNCTION public.redeem_subscription_access_code(p_token_hash text,p_user_id uuid)
RETURNS TABLE(grant_id uuid,feature_keys text[])
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.subscription_access_code_tokens%ROWTYPE; g uuid;
BEGIN
 SELECT * INTO t FROM public.subscription_access_code_tokens WHERE token_hash=p_token_hash FOR UPDATE;
 IF NOT FOUND OR t.redeemed_at IS NOT NULL OR t.revoked_at IS NOT NULL OR t.expires_at<=now() THEN RAISE EXCEPTION 'Access code invalid, expired, or already redeemed'; END IF;
 INSERT INTO public.subscription_access_grants(user_id,feature_keys,reason,starts_at,expires_at,granted_by)
 VALUES(p_user_id,t.feature_keys,'Access code redemption: '||t.reason,now(),t.expires_at,t.created_by) RETURNING id INTO g;
 UPDATE public.subscription_access_code_tokens SET redeemed_by=p_user_id,redeemed_at=now(),redeemed_grant_id=g WHERE id=t.id;
 RETURN QUERY SELECT g,t.feature_keys;
END $$;
REVOKE ALL ON FUNCTION public.redeem_subscription_access_code(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_subscription_access_code(text,uuid) TO service_role;
