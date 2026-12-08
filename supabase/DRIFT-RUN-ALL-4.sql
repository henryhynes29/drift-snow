-- ============================================================
--  DRIFT · RUN THIS ONCE  (round 4 — real two-sided referrals)
--  Paste this whole file into Supabase → SQL Editor → New query → Run.
--  Idempotent: safe to run again, safe to run in one shot.
--
--  Makes the referral screen real. Give $, get $ — paid as a one-time discount
--  on the referrer's NEXT plow (rides the existing promo system, so the driver
--  is still paid in full and DRIFT absorbs the discount; no cash ever leaves).
--
--  How it works:
--    1. Every profile gets a unique referral_code (e.g. DRIFT-H7K2).
--    2. A new user who signs up with someone's code gets a row in referrals
--       (status 'joined').
--    3. When that new user COMPLETES their first plow, the referral flips to
--       'earned' and the referrer has one unredeemed reward.
--    4. The referrer books with promo code REFERRAL → the server checks they
--       really have an unredeemed reward, discounts that booking, and marks the
--       reward redeemed. One reward per referral; can't be faked from the phone.
-- ============================================================

-- Tunable: the referral discount (15% off the referrer's next plow).
-- (Change 0.15 here if you want a different reward.)

-- ---------- 1. give everyone a referral code ----------
alter table public.profiles add column if not exists referral_code text;
-- backfill any missing codes with a short, friendly, unambiguous code
update public.profiles
  set referral_code = 'DRIFT-' || upper(substr(translate(encode(gen_random_bytes(4), 'hex'), 'abcdef', 'HJKMNP'), 1, 4))
  where referral_code is null;
-- make sure new rows get one too
create or replace function public.ensure_referral_code()
returns trigger language plpgsql as $$
begin
  if new.referral_code is null then
    new.referral_code := 'DRIFT-' || upper(substr(translate(encode(gen_random_bytes(4), 'hex'), 'abcdef', 'HJKMNP'), 1, 4));
  end if;
  return new;
end $$;
drop trigger if exists ensure_referral_code_trg on public.profiles;
create trigger ensure_referral_code_trg before insert on public.profiles
  for each row execute function public.ensure_referral_code();
create unique index if not exists profiles_referral_code_idx on public.profiles(referral_code);

-- ---------- 2. referrals table: add the columns the logic needs ----------
alter table public.referrals add column if not exists invitee_id   uuid references public.profiles(id) on delete set null;
alter table public.referrals add column if not exists redeemed_at  timestamptz;
alter table public.referrals add column if not exists earned_at    timestamptz;
-- status: joined -> earned (invitee did their first plow) -> redeemed (referrer used it)

-- ---------- 3. record a referral when a new user joins with a code ----------
-- Called by the app right after signup with the code they arrived with.
create or replace function public.record_referral(p_code text, p_invitee uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_ref uuid; v_kind text;
begin
  if p_code is null or p_invitee is null then return false; end if;
  -- SECURITY: you can only record a referral for YOURSELF, not on someone else's
  -- behalf. Blocks a caller from attributing arbitrary users to their own code.
  if auth.uid() is null or auth.uid() <> p_invitee then return false; end if;
  select id into v_ref from public.profiles where upper(referral_code) = upper(p_code);
  if v_ref is null or v_ref = p_invitee then return false; end if;      -- unknown code or self-referral
  if exists (select 1 from public.referrals where invitee_id = p_invitee) then return false; end if; -- already referred
  -- Only brand-new users can be referred (no prior completed jobs) — stops someone
  -- adding a code long after signing up to farm rewards.
  if exists (select 1 from public.jobs where customer_id = p_invitee and status = 'completed') then return false; end if;
  select case when is_driver then 'driver' else 'rider' end into v_kind from public.profiles where id = p_invitee;
  insert into public.referrals (referrer_id, code, invitee, invitee_id, kind, status, reward)
    values (v_ref, upper(p_code), null, p_invitee, coalesce(v_kind, 'rider'), 'joined', 0);
  return true;
end $$;

-- ---------- 4. when the invitee finishes their FIRST plow, the referrer earns ----------
-- Fires on a job completing. Works for both sides:
--   • a referred CUSTOMER completing their first plow, and
--   • a referred DRIVER completing their first plow (as the assigned driver).
-- Either way, flip that invitee's pending referral to 'earned'.
create or replace function public.referral_on_complete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and (old.status is distinct from 'completed') then
    update public.referrals
      set status = 'earned', earned_at = now()
      where status = 'joined'
        and invitee_id in (new.customer_id, new.driver_id);
  end if;
  return new;
end $$;
drop trigger if exists referral_on_complete_trg on public.jobs;
create trigger referral_on_complete_trg after update on public.jobs
  for each row execute function public.referral_on_complete();

-- ---------- 5. does this user have an unredeemed referral reward? ----------
create or replace function public.has_referral_credit(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.referrals where referrer_id = p_user and status = 'earned')
$$;

-- ---------- 6. teach the promo system the REFERRAL code ----------
create or replace function public.promo_pct(code text)
returns numeric language sql immutable as $$
  select case upper(coalesce(code, ''))
    when 'FOX21'    then 0.15
    when 'NOTIFY'   then 0.10
    when 'REFERRAL' then 0.15
    else 0
  end
$$;

-- ---------- 7. booking trigger: honor REFERRAL + mark it redeemed ----------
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

  v_pct := public.promo_pct(new.promo_code);
  if v_code = 'NOTIFY' and not public.has_push_subscription(new.customer_id) then
    v_pct := 0;
  end if;
  if v_code = 'REFERRAL' and not public.has_referral_credit(new.customer_id) then
    v_pct := 0;   -- must actually have an earned, unredeemed reward
  end if;
  -- REFERRAL is exempt from the one-promo-per-customer rule (it's a reward, not a signup code)
  if v_pct > 0 and (v_code = 'REFERRAL' or not public.promo_already_used(new.customer_id)) then
    v_discount := round(new.offer * v_pct);
  else
    new.promo_code := null;
  end if;
  new.discount     := v_discount;

  new.price        := new.offer + 10 + 5 - v_discount;
  new.driver_pay   := round(new.offer * 0.80) + 10;
  new.platform_fee := new.price - new.driver_pay;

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

-- ---------- 8. mark the referral reward redeemed once used ----------
-- After a job is created that actually took a REFERRAL discount, burn one reward.
create or replace function public.referral_on_redeem()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if upper(coalesce(new.promo_code, '')) = 'REFERRAL' and new.discount > 0 then
    update public.referrals
      set status = 'redeemed', redeemed_at = now()
      where id = (select id from public.referrals
                  where referrer_id = new.customer_id and status = 'earned'
                  order by earned_at asc limit 1);
  end if;
  return new;
end $$;
drop trigger if exists referral_on_redeem_trg on public.jobs;
create trigger referral_on_redeem_trg after insert on public.jobs
  for each row execute function public.referral_on_redeem();

-- ============================================================
--  PART A2 — SECURITY: lock down profile fields users must not set themselves
--  Extends the existing profile guard so a user can't make themselves Elite
--  (first-dibs on jobs), erase their own report count, or change their referral
--  code. Rebuilds the guard with the full protected set.
-- ============================================================
create or replace function public.profiles_driver_guard()
returns trigger language plpgsql as $$
begin
  if not public.is_system() then
    if new.stripe_customer_id is distinct from old.stripe_customer_id
    or new.stripe_account_id  is distinct from old.stripe_account_id
    or new.payouts_ready      is distinct from old.payouts_ready
    or new.suspended          is distinct from old.suspended
    or new.rating             is distinct from old.rating
    or new.ratings_count      is distinct from old.ratings_count
    or new.jobs_count         is distinct from old.jobs_count
    or new.late_cancels       is distinct from old.late_cancels
    or new.tier               is distinct from old.tier
    or coalesce(new.reports_count,0) is distinct from coalesce(old.reports_count,0)
    or (old.referral_code is not null and new.referral_code is distinct from old.referral_code)
    or (old.ref_source is not null and new.ref_source is distinct from old.ref_source) then
      raise exception 'That part of your profile is managed by DRIFT';
    end if;
  end if;
  if new.is_driver and not coalesce(old.is_driver, false) then
    if not exists (select 1 from public.legal_acceptances
                   where user_id = new.id and role = 'driver') then
      raise exception 'Accept the Independent Contractor Agreement before driving';
    end if;
  end if;
  if not new.is_driver or new.suspended then new.is_online := false; end if;
  return new;
end $$;

-- ============================================================
--  PART B — AUTO-PLOW (notify-to-confirm)
--  When snow that's already fallen crosses a property's auto_plow_threshold,
--  the daily job nudges that customer with a one-tap "send my plow" push.
--  We never charge without their tap — this column just stops us from nudging
--  the same driveway twice in one storm.
-- ============================================================
alter table public.properties add column if not exists last_auto_plow_at timestamptz;

-- ============================================================
--  PART C — SCHEDULER HEARTBEAT  (THE MOST IMPORTANT PART)
--  Everything time-sensitive runs off this: offers expiring at 45 min, the
--  20/35-minute "raise your offer" nudges, releasing card holds, scheduled-plow
--  reminders. Without it, those only advance when someone has the app open.
--  This pings DRIFT every 5 minutes so they run on their own. Safe to re-run.
-- ============================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- clear any previous copy, then (re)schedule
do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'drift-tick';
exception when others then null; end $$;

select cron.schedule('drift-tick', '*/5 * * * *', $$
  select net.http_get(url := 'https://driftplowing.com/api/pay?action=tick');
$$);

-- ============================================================
--  Done. VERIFY the heartbeat is running (this should return one row):
--    select jobname, schedule, active from cron.job where jobname = 'drift-tick';
--
--  Other quick checks (optional):
--    select referral_code from public.profiles limit 3;
--    select public.promo_pct('REFERRAL');   -- 0.15
--    select auto_plow, auto_plow_threshold, last_auto_plow_at from public.properties limit 3;
-- ============================================================
