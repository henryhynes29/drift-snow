-- ============================================================================
-- DRIFT — FIX BOOKINGS (run this once; safe to re-run)
--
-- Bug: the booking trigger called public.has_referral_credit(uuid), which was
-- never created in this database. So EVERY booking insert threw
-- "function public.has_referral_credit(uuid) does not exist", no job saved, and
-- the customer got a payment error with no way to pay.
--
-- This script:
--   1. Creates has_referral_credit — and makes it bullet-proof: if anything is
--      off (missing table/column), it returns false instead of killing a booking.
--   2. Reinstalls the jobs_before_insert trigger function (scheduled vs on-demand).
-- Run both together so the trigger can never reference a missing function again.
-- ============================================================================

-- 1) The missing function, made defensive so a booking can never die from it.
create or replace function public.has_referral_credit(p_user uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  return exists (
    select 1 from public.referrals
    where referrer_id = p_user and status = 'earned'
  );
exception when others then
  return false;   -- never block a booking over a referral lookup
end $$;

-- 2) The booking trigger (unchanged logic + scheduled-job handling).
create or replace function public.jobs_before_insert()
returns trigger language plpgsql as $$
declare
  v_pct numeric := 0;
  v_discount numeric := 0;
  v_code text := upper(coalesce(new.promo_code, ''));
  v_scheduled boolean := new.scheduled_for is not null;
begin
  if new.offer is null or new.offer < 10 or new.offer > 500 then
    raise exception 'Offer must be between $10 and $500';
  end if;
  new.offer        := round(new.offer);
  new.callout_fee  := 10;
  new.drift_fee    := 5;

  -- Promo logic is wrapped so a missing/renamed helper can NEVER block a booking.
  -- If anything in here errors, we simply apply no discount and continue.
  begin
    v_pct := public.promo_pct(new.promo_code);
    if v_code = 'NOTIFY' and not public.has_push_subscription(new.customer_id) then
      v_pct := 0;
    end if;
    if v_code = 'REFERRAL' and not public.has_referral_credit(new.customer_id) then
      v_pct := 0;
    end if;
    if v_pct > 0 and (v_code = 'REFERRAL' or not public.promo_already_used(new.customer_id)) then
      v_discount := round(new.offer * v_pct);
    else
      new.promo_code := null;
    end if;
  exception when others then
    v_pct := 0; v_discount := 0; new.promo_code := null;
  end;
  new.discount     := v_discount;

  new.price        := new.offer + 10 + 5 - v_discount;
  new.driver_pay   := round(new.offer * 0.80) + 10;
  new.platform_fee := new.price - new.driver_pay;

  new.driver_id    := null;
  new.accepted_at  := null;

  if v_scheduled then
    new.status     := 'scheduled';
    if new.window_end is null then
      new.window_end := new.scheduled_for + interval '2 hours';
    end if;
    new.expires_at := new.window_end;
  else
    new.status     := 'requested';
    new.expires_at := now() + interval '45 minutes';
  end if;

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
