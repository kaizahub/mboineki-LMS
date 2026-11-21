-- Independent Direct Pay checkout and approval.
CREATE TABLE IF NOT EXISTS public.direct_pay_settings(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),recipient_name text NOT NULL DEFAULT '',payment_channels text NOT NULL DEFAULT '',instructions text NOT NULL DEFAULT '',updated_by uuid REFERENCES public.profiles(id),updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public.direct_pay_settings(singleton) VALUES(true) ON CONFLICT(singleton) DO NOTHING;
CREATE TABLE IF NOT EXISTS public.direct_payment_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,subscription_id uuid NOT NULL REFERENCES public.user_subscriptions(id) ON DELETE CASCADE,payment_id uuid NOT NULL UNIQUE REFERENCES public.subscription_payments(id) ON DELETE CASCADE,reference text NOT NULL UNIQUE,payment_reference text,payer_phone text,customer_note text NOT NULL DEFAULT '',status text NOT NULL DEFAULT 'awaiting_payment' CHECK(status IN ('awaiting_payment','pending_review','approved','rejected')),admin_note text NOT NULL DEFAULT '',reviewed_by uuid REFERENCES public.profiles(id),reviewed_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS direct_payment_requests_user_idx ON public.direct_payment_requests(user_id,created_at DESC);
ALTER TABLE public.direct_pay_settings ENABLE ROW LEVEL SECURITY; ALTER TABLE public.direct_payment_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS direct_pay_settings_read ON public.direct_pay_settings; CREATE POLICY direct_pay_settings_read ON public.direct_pay_settings FOR SELECT TO authenticated USING(true);
DROP POLICY IF EXISTS direct_payment_requests_read_self ON public.direct_payment_requests; CREATE POLICY direct_payment_requests_read_self ON public.direct_payment_requests FOR SELECT TO authenticated USING(user_id=auth.uid());
REVOKE ALL ON public.direct_pay_settings,public.direct_payment_requests FROM anon,authenticated; GRANT SELECT ON public.direct_pay_settings,public.direct_payment_requests TO authenticated; GRANT ALL ON public.direct_pay_settings,public.direct_payment_requests TO service_role;
CREATE OR REPLACE FUNCTION public.review_direct_payment_request(p_request_id uuid,p_admin_id uuid,p_approve boolean,p_admin_note text DEFAULT '') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE r public.direct_payment_requests%ROWTYPE; s public.user_subscriptions%ROWTYPE; cyc text; t timestamptz:=now(); e timestamptz;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_admin_id AND upper(coalesce(status,'ACTIVE'))='ACTIVE' AND upper(coalesce(platform_role,''))='MASTER_SUPER_ADMIN') THEN RAISE EXCEPTION 'Master Super Admin permission required'; END IF;
 SELECT * INTO r FROM public.direct_payment_requests WHERE id=p_request_id FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;
 IF r.status IN ('approved','rejected') THEN RETURN jsonb_build_object('ok',true,'status',r.status,'already_reviewed',true); END IF;
 IF r.status<>'pending_review' THEN RAISE EXCEPTION 'Customer payment details have not been submitted'; END IF;
 SELECT * INTO s FROM public.user_subscriptions WHERE id=r.subscription_id FOR UPDATE; IF NOT FOUND OR s.status<>'pending' THEN RAISE EXCEPTION 'Pending subscription not found'; END IF;
 IF p_approve THEN
  SELECT billing_cycle INTO cyc FROM public.subscription_plans WHERE id=s.plan_id;
  IF s.subscriber_type='individual' THEN UPDATE public.user_subscriptions SET status='cancelled',updated_at=t WHERE user_id=s.user_id AND id<>s.id AND status IN ('active','trial','past_due','grace_period');
  ELSE UPDATE public.user_subscriptions SET status='cancelled',updated_at=t WHERE organization_id=s.organization_id AND id<>s.id AND status IN ('active','trial','past_due','grace_period'); END IF;
  e:=CASE WHEN cyc='annual' THEN t+interval '1 year' ELSE t+interval '1 month' END;
  UPDATE public.user_subscriptions SET status='active',period_start=t,period_end=e,updated_at=t WHERE id=s.id;
  UPDATE public.subscription_payments SET status='completed',paid_at=t,provider_response=jsonb_build_object('reviewed_by',p_admin_id,'payment_reference',r.payment_reference,'admin_note',coalesce(p_admin_note,'')),updated_at=t WHERE id=r.payment_id AND status IN ('pending','processing');
  UPDATE public.direct_payment_requests SET status='approved',admin_note=coalesce(p_admin_note,''),reviewed_by=p_admin_id,reviewed_at=t,updated_at=t WHERE id=r.id;
  RETURN jsonb_build_object('ok',true,'status','approved','subscription_id',s.id,'period_end',e);
 ELSE
  UPDATE public.subscription_payments SET status='failed',provider_response=jsonb_build_object('rejected_by',p_admin_id,'admin_note',coalesce(p_admin_note,'')),updated_at=t WHERE id=r.payment_id AND status<>'completed';
  UPDATE public.user_subscriptions SET status='cancelled',updated_at=t WHERE id=s.id AND status='pending';
  UPDATE public.direct_payment_requests SET status='rejected',admin_note=coalesce(p_admin_note,''),reviewed_by=p_admin_id,reviewed_at=t,updated_at=t WHERE id=r.id;
  RETURN jsonb_build_object('ok',true,'status','rejected');
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.review_direct_payment_request(uuid,uuid,boolean,text) FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.review_direct_payment_request(uuid,uuid,boolean,text) TO service_role;
