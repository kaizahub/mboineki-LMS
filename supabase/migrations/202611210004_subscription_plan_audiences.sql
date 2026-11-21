-- Mboineki LMS: distinguish individual learner and educator plans from organization plans.
-- Additive migration. Existing individual plans remain learner plans by default.
ALTER TABLE public.subscription_plans
  ADD COLUMN IF NOT EXISTS plan_audience text NOT NULL DEFAULT 'learner';

UPDATE public.subscription_plans
SET plan_audience = 'institution_business'
WHERE plan_type = 'business'
  AND plan_audience = 'learner';

ALTER TABLE public.subscription_plans
  DROP CONSTRAINT IF EXISTS subscription_plans_plan_audience_check;

ALTER TABLE public.subscription_plans
  ADD CONSTRAINT subscription_plans_plan_audience_check
  CHECK (
    (plan_type = 'individual' AND plan_audience IN ('learner', 'teacher_tutor'))
    OR
    (plan_type = 'business' AND plan_audience = 'institution_business')
  );

COMMENT ON COLUMN public.subscription_plans.plan_audience IS
  'Audience category: learner, teacher_tutor, or institution_business. plan_type remains the checkout/seat model.';
