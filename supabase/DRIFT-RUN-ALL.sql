-- ============================================================
--  DRIFT · RUN THIS ONCE
--  Paste this whole file into Supabase → SQL Editor → New query → Run.
--  It is idempotent: safe to run again, safe to run in one shot.
--
--  Fixes / adds, in one go:
--    1. Manual payouts  — the missing payout_method/payout_handle columns that
--       are breaking the Payouts tab ("column profiles.payout_method does not
--       exist"), the manual_payouts log, PayPal, and Mark-paid.
--    2. Security         — stop users reading each other's phone/email/address.
--    3. NOTIFY promo     — 10% off first plow for turning on notifications.
--    4. 45-minute open window — unclaimed jobs stay claimable for 45 min, with
--       the full, correct jobs trigger as the LAST word.
-- ============================================================


-- ============================================================
--  PART 1 — MANUAL PAYOUTS  (fixes the live Payouts error)
-- ============================================================
alter table public.profiles add column if not exists payout_method text not null default 'bank';
alter table public.profiles add column if not exists payout_handle text;

alter table public.profiles drop constraint if exists profiles_payout_method_check;
alter table public.profiles add constraint profiles_payout_method_check
  check (payout_method in ('bank','venmo','cashapp','applepay','paypal'));

do $$ begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'profiles' and policyname = 'own_payout_method'
  ) then
    create policy own_payout_method on public.profiles
      for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
  end if;
end $$;

create table if not exists public.manual_payouts (
  id             uuid primary key default gen_random_uuid(),
  driver_id      uuid not null references public.profiles(id) on delete cascade,
  amount         numeric not null,
  method         text not null,
  handle         text,
  reference      text,
  period_start   date,
  period_end     date,
  marked_paid_at timestamptz not null default now(),
  paid_by        uuid references public.profiles(id)
);
create index if not exists manual_payouts_driver_idx on public.manual_payouts(driver_id, marked_paid_at desc);
alter table public.manual_payouts enable row level security;

create or replace function public.mark_manual_paid(p_driver uuid, p_through timestamptz)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_total numeric;
begin
  update public.jobs set payout_status = 'paid'
    where driver_id = p_driver and status = 'completed'
      and payout_status in ('owed','held') and completed_at <= p_through;
  select coalesce(sum(driver_pay),0) into v_total
    from public.jobs where driver_id = p_driver and payout_status = 'paid';
  return v_total;
end $$;


-- ============================================================
--  PART 2 — SECURITY  (profiles no longer world-readable)
-- ============================================================
drop policy if exists profiles_read on public.profiles;
drop policy if exists profiles_read_self on public.profiles;
create policy profiles_read_self on public.profiles
  for select using (auth.uid() = id);

create or replace view public.public_profiles with (security_invoker = true) as
  select id, name, truck, tools, rating, ratings_count, jobs_count, tier
  from public.profiles;
grant select on public.public_profiles to authenticated, anon;


-- ============================================================
--  PART 3 — PROMO HELPERS  (FOX21 + NOTIFY)
-- ============================================================
-- promo columns on jobs (safe if they already exist)
alter table public.jobs add column if not exists promo_code text;
alter table public.jobs add column if not exists discount   numeric not null default 0;
alter table public.jobs add column if not exists source     text;

create or replace function public.promo_pct(code text)
returns numeric language sql immutable as $$
  select case upper(coalesce(code, ''))
    when 'FOX21'  then 0.15
    when 'NOTIFY' then 0.10
    else 0
  end
$$;

-- one promo per customer
create or replace function public.promo_already_used(p_customer uuid)
returns boolean language sql stable as $$
  select exists (
    select 1 from public.jobs
    where customer_id = p_customer
      and discount > 0
      and status in ('requested','claimed','accepted','en_route','arrived','in_progress','completed')
  )
$$;

-- customer has notifications on (a push subscription) — required for NOTIFY
create or replace function public.has_push_subscription(p_customer uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.push_subscriptions where user_id = p_customer)
$$;


-- ============================================================
--  PART 4 — JOBS TRIGGER  (the LAST word: promo + 45-min window)
--  This redefines the booking trigger with everything above wired in.
-- ============================================================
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
  new.expires_at   := now() + interval '45 minutes';     -- open to any driver for 45 min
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

-- extend any jobs that are open right now to the new 45-minute window
update public.jobs
  set expires_at = created_at + interval '45 minutes'
  where driver_id is null and status = 'requested'
    and expires_at < created_at + interval '45 minutes';


-- ============================================================
--  Done. Quick checks (optional):
--    select payout_method, payout_handle from public.profiles limit 3;
--    select * from public.public_profiles limit 3;
--    select public.promo_pct('NOTIFY');   -- 0.10
-- ============================================================
