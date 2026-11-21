-- Subscription commerce: individual and business plans, multi-currency prices, memberships, and PesaJet ledger.
create table if not exists public.subscription_plans (
 id uuid primary key default gen_random_uuid(), plan_key text not null, plan_name text not null,
 plan_type text not null check(plan_type in ('individual','business')), billing_cycle text not null check(billing_cycle in ('monthly','annual')),
 currency text not null check(currency ~ '^[A-Z]{3}$'), price numeric(14,2) not null check(price>=0),
 included_seats integer not null default 1 check(included_seats>=1), extra_seat_price numeric(14,2) not null default 0 check(extra_seat_price>=0),
 learner_limit integer, staff_limit integer, feature_keys jsonb not null default '[]'::jsonb, description text not null default '',
 is_published boolean not null default false, created_by uuid references public.profiles(id), updated_by uuid references public.profiles(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(plan_type,plan_key,billing_cycle,currency));
create table if not exists public.subscription_organizations (
 id uuid primary key default gen_random_uuid(), name text not null, owner_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.subscription_organization_members (
 organization_id uuid not null references public.subscription_organizations(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 member_role text not null default 'member' check(member_role in ('owner','admin','manager','member','guest')),
 invited_by uuid references public.profiles(id), created_at timestamptz not null default now(), primary key(organization_id,user_id));
create table if not exists public.user_subscriptions (
 id uuid primary key default gen_random_uuid(), subscriber_type text not null check(subscriber_type in ('individual','business')),
 user_id uuid references public.profiles(id) on delete cascade, organization_id uuid references public.subscription_organizations(id) on delete cascade,
 plan_id uuid not null references public.subscription_plans(id), currency text not null check(currency ~ '^[A-Z]{3}$'),
 base_amount numeric(14,2) not null check(base_amount>=0), seat_count integer not null default 1 check(seat_count>=1),
 extra_seats integer not null default 0 check(extra_seats>=0), extra_seat_amount numeric(14,2) not null default 0 check(extra_seat_amount>=0),
 total_amount numeric(14,2) not null check(total_amount>=0), status text not null default 'pending' check(status in ('trial','pending','active','past_due','grace_period','suspended','cancelled','expired')),
 period_start timestamptz, period_end timestamptz, cancel_at_period_end boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check((subscriber_type='individual' and user_id is not null and organization_id is null and seat_count=1) or (subscriber_type='business' and user_id is null and organization_id is not null)));
create unique index if not exists user_subscriptions_active_individual on public.user_subscriptions(user_id) where subscriber_type='individual' and status in ('trial','pending','active','past_due','grace_period');
create unique index if not exists user_subscriptions_active_org on public.user_subscriptions(organization_id) where subscriber_type='business' and status in ('trial','pending','active','past_due','grace_period');
create table if not exists public.subscription_payments (
 id uuid primary key default gen_random_uuid(), subscription_id uuid references public.user_subscriptions(id) on delete set null,
 user_id uuid not null references public.profiles(id) on delete cascade, organization_id uuid references public.subscription_organizations(id) on delete set null,
 plan_id uuid references public.subscription_plans(id), provider text not null default 'PesaJet', provider_transaction_id text unique,
 reference text not null unique, amount numeric(14,2) not null check(amount>0), currency text not null check(currency ~ '^[A-Z]{3}$'),
 phone_number text, mobile_provider text check(mobile_provider in ('mtn','airtel')), status text not null default 'pending' check(status in ('pending','processing','completed','failed','expired','refunded')),
 provider_response jsonb not null default '{}'::jsonb, paid_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.subscription_payment_events (
 id uuid primary key default gen_random_uuid(), payment_id uuid references public.subscription_payments(id) on delete set null,
 provider_event_id text, event_type text not null, payload jsonb not null default '{}'::jsonb, received_at timestamptz not null default now(), unique(provider_event_id,event_type));
create index if not exists subscription_payments_user_idx on public.subscription_payments(user_id,created_at desc);
create index if not exists user_subscriptions_user_idx on public.user_subscriptions(user_id,created_at desc);
create index if not exists subscription_org_members_user_idx on public.subscription_organization_members(user_id);
alter table public.subscription_plans enable row level security; alter table public.subscription_organizations enable row level security;
alter table public.subscription_organization_members enable row level security; alter table public.user_subscriptions enable row level security;
alter table public.subscription_payments enable row level security; alter table public.subscription_payment_events enable row level security;
drop policy if exists subscription_plans_public_read on public.subscription_plans;
create policy subscription_plans_public_read on public.subscription_plans for select to anon,authenticated using(is_published=true);
drop policy if exists subscription_plans_master_read on public.subscription_plans;
create policy subscription_plans_master_read on public.subscription_plans for select to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and upper(coalesce(p.status,'ACTIVE'))='ACTIVE' and upper(coalesce(p.platform_role,''))='MASTER_SUPER_ADMIN'));
drop policy if exists subscription_org_owner_read on public.subscription_organizations;
create policy subscription_org_owner_read on public.subscription_organizations for select to authenticated using(owner_id=auth.uid());
drop policy if exists subscription_member_self_read on public.subscription_organization_members;
create policy subscription_member_self_read on public.subscription_organization_members for select to authenticated using(user_id=auth.uid());
drop policy if exists subscription_read_self_or_owner on public.user_subscriptions;
create policy subscription_read_self_or_owner on public.user_subscriptions for select to authenticated using(user_id=auth.uid() or exists(select 1 from public.subscription_organizations o where o.id=organization_id and o.owner_id=auth.uid()));
drop policy if exists subscription_payments_self_or_owner_read on public.subscription_payments;
create policy subscription_payments_self_or_owner_read on public.subscription_payments for select to authenticated using(user_id=auth.uid() or exists(select 1 from public.subscription_organizations o where o.id=organization_id and o.owner_id=auth.uid()));
revoke all on public.subscription_payment_events from anon,authenticated;
revoke insert,update,delete on public.subscription_plans,public.subscription_organizations,public.subscription_organization_members,public.user_subscriptions,public.subscription_payments from anon,authenticated;
grant select on public.subscription_plans to anon,authenticated;
grant select on public.subscription_organizations,public.subscription_organization_members,public.user_subscriptions,public.subscription_payments to authenticated;
create or replace function public.complete_pesajet_subscription_payment(p_reference text,p_transaction_id text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare pay public.subscription_payments%rowtype; sub public.user_subscriptions%rowtype; cyc text; nowt timestamptz:=now(); startt timestamptz; endt timestamptz;
begin
 select * into pay from public.subscription_payments where reference=p_reference for update;
 if not found then return jsonb_build_object('ok',false,'reason','payment_not_found'); end if;
 if pay.status='completed' then return jsonb_build_object('ok',true,'duplicate',true); end if;
 if upper(coalesce(p_payload->>'status','')) not in ('COMPLETED','SUCCESS') and coalesce(p_payload->>'event','')<>'payment.completed' then return jsonb_build_object('ok',false,'reason','not_successful'); end if;
 if p_payload->>'amount' is null or (p_payload->>'amount')::numeric<>pay.amount then return jsonb_build_object('ok',false,'reason','amount_mismatch'); end if;
 if upper(coalesce(p_payload->>'currency',''))<>pay.currency then return jsonb_build_object('ok',false,'reason','currency_mismatch'); end if;
 if coalesce(p_payload->>'reference','')<>pay.reference then return jsonb_build_object('ok',false,'reason','reference_mismatch'); end if;
 update public.subscription_payments set status='completed',provider_transaction_id=coalesce(p_transaction_id,provider_transaction_id),provider_response=p_payload,paid_at=nowt,updated_at=nowt where id=pay.id;
 select * into sub from public.user_subscriptions where id=pay.subscription_id for update;
 if not found then return jsonb_build_object('ok',true,'completed_without_subscription',true); end if;
 select billing_cycle into cyc from public.subscription_plans where id=sub.plan_id;
 -- Cancel any previously active subscription for this same billing scope atomically.
 if sub.subscriber_type='individual' then
   update public.user_subscriptions set status='cancelled',updated_at=nowt where subscriber_type='individual' and user_id=sub.user_id and id<>sub.id and status in ('active','trial','past_due','grace_period');
 else
   update public.user_subscriptions set status='cancelled',updated_at=nowt where subscriber_type='business' and organization_id=sub.organization_id and id<>sub.id and status in ('active','trial','past_due','grace_period');
 end if;
 startt:=nowt;
 endt:=case when cyc='annual' then startt+interval '1 year' else startt+interval '1 month' end;
 update public.user_subscriptions set status='active',period_start=startt,period_end=endt,updated_at=nowt where id=sub.id;
 return jsonb_build_object('ok',true,'subscription_id',sub.id,'period_end',endt);
end; $$;
revoke all on function public.complete_pesajet_subscription_payment(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.complete_pesajet_subscription_payment(text,text,jsonb) to service_role;
