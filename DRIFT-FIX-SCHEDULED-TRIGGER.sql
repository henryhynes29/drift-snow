-- ============================================================================
-- DRIFT — THE REAL scheduled-job fix: the before-insert trigger was forcing
-- EVERY new job to status='requested' (a live job) and expires_at = now()+45min,
-- overwriting whatever the app sent. That's why every scheduled booking showed
-- up as a live job and expired. This has been overriding all prior fixes.
--
-- This rewrites jobs_before_insert so that when the customer scheduled a plow
-- (scheduled_for is set), the job is born 'scheduled' with its 2-hour window and
-- NO 45-minute live expiry. On-demand jobs behave exactly as before.
--
-- Keeps every bit of the existing pricing/promo/security logic (the whole reason
-- the trigger exists: a tampered client can't change price or payout).
-- Safe to run more than once.
-- ============================================================================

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
  new.discount     := v_discount;

  new.price        := new.offer + 10 + 5 - v_discount;
  new.driver_pay   := round(new.offer * 0.80) + 10;
  new.platform_fee := new.price - new.driver_pay;

  new.driver_id    := null;
  new.accepted_at  := null;

  if v_scheduled then
    -- Scheduled plow: goes to the scheduled board, NOT the live feed. No 45-min
    -- live expiry. Its window is scheduled_for .. window_end (default +2h).
    new.status     := 'scheduled';
    if new.window_end is null then
      new.window_end := new.scheduled_for + interval '2 hours';
    end if;
    new.expires_at := new.window_end;        -- "stale" only after the window passes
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
