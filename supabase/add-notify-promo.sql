-- ============================================================
-- DRIFT — "NOTIFY" promo: 10% off your first plow for turning on
-- notifications (+ installing to the home screen).
-- Run ONCE in the Supabase SQL editor. Idempotent.
-- (Run add-promo.sql first — this builds on it.)
--
-- How it's kept honest: the 10% only applies if the customer actually has an
-- active push subscription (a row in push_subscriptions). On iPhone, push only
-- works from the installed Home-Screen app, so enabling notifications requires
-- the install — you get both from one server-verifiable condition. The phone
-- can ASK for the code; the database decides, so it can't be faked.
--
-- One promo per customer: the existing promo_already_used() check means a
-- customer who already used FOX21 (or any promo) won't also get this.
-- ============================================================

-- 1. Add NOTIFY to the server-side code book (keep FOX21 as-is).
create or replace function public.promo_pct(code text)
returns numeric language sql immutable as $$
  select case upper(coalesce(code, ''))
    when 'FOX21'  then 0.15
    when 'NOTIFY' then 0.10
    else 0
  end
$$;

-- 2. Does this customer have at least one active push subscription?
create or replace function public.has_push_subscription(p_customer uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.push_subscriptions where user_id = p_customer
  )
$$;

-- 3. Extend the money trigger so NOTIFY additionally requires a subscription.
--    Everything else is byte-for-byte the same as add-promo.sql.
create or replace function public.jobs_before_insert()
returns trigger language plpgsql as $$
declare
  v_pct numeric := 0;
  v_discount numeric := 0;
  v_code text := upper(coalesce(new.promo_code, ''));
begin
  if new.offer is null or new.offer < 10 or new.offer > 500 then
    raise exception 'Offer must be between $10 and $500';
  end if;
  new.offer        := round(new.offer);
  new.callout_fee  := 10;
  new.drift_fee    := 5;

  -- Validate the promo server-side. Unknown code, a customer who already used
  -- one, or (for NOTIFY) a customer without notifications on → no discount,
  -- silently, so booking still succeeds.
  v_pct := public.promo_pct(new.promo_code);
  if v_code = 'NOTIFY' and not public.has_push_subscription(new.customer_id) then
    v_pct := 0;  -- must actually have notifications on to earn this one
  end if;
  if v_pct > 0 and not public.promo_already_used(new.customer_id) then
    v_discount := round(new.offer * v_pct);
  else
    new.promo_code := null;
  end if;
  new.discount     := v_discount;

  new.price        := new.offer + 10 + 5 - v_discount;   -- customer pays less
  new.driver_pay   := round(new.offer * 0.80) + 10;      -- driver UNCHANGED
  new.platform_fee := new.price - new.driver_pay;        -- DRIFT absorbs it

  new.status       := 'requested';
  new.driver_id    := null;
  new.accepted_at  := null;
  new.expires_at   := now() + interval '45 minutes';
  new.payment_status        := case when public.payments_required() then 'pending' else 'not_required' end;
  new.payment_intent_id     := null;
  new.payment_method_id     := null;
  new.charge_id             := null;
  new.payout_status         := 'none';
  new.transfer_id           := null;
  new.tip_payment_intent_id := null;
  new.tip_transfer_id       := null;
  new.announced_at          := null;
  new.tip                   := 0;
  return new;
end $$;

-- Done. Test:
--   select public.promo_pct('NOTIFY');  -- 0.10
--   -- Book as a customer WITH a push_subscriptions row → 10% comes off.
--   -- Book as a customer WITHOUT one → no discount, booking still works.
-- ============================================================
