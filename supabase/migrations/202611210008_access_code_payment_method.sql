-- Record the payment source and amount for direct activation codes.
ALTER TABLE public.subscription_access_code_tokens
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS amount_paid numeric(12,2);
ALTER TABLE public.subscription_access_code_tokens
  DROP CONSTRAINT IF EXISTS access_code_payment_method_valid;
ALTER TABLE public.subscription_access_code_tokens
  ADD CONSTRAINT access_code_payment_method_valid
  CHECK (payment_method IN ('PESAJET','DIRECT_MASTER_ADMIN'));
ALTER TABLE public.subscription_access_code_tokens
  DROP CONSTRAINT IF EXISTS access_code_amount_valid;
ALTER TABLE public.subscription_access_code_tokens
  ADD CONSTRAINT access_code_amount_valid CHECK (amount_paid > 0);
