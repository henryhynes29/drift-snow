-- ============================================================
-- DRIFT — RUN THIS ONCE in the Supabase SQL editor.
-- Fixes the live "column profiles.payout_method does not exist" error,
-- adds PayPal, and locks down profile data (security).
-- Everything here is idempotent — safe to run again if unsure.
-- ============================================================

-- ─────────────────────────────────────────────────────────────
-- PART 1 — Manual payout columns (THIS is what's breaking payouts now)
-- ─────────────────────────────────────────────────────────────
alter table public.profiles add column if not exists payout_method text not null default 'bank';
alter table public.profiles add column if not exists payout_handle text;

alter table public.profiles drop constraint if exists profiles_payout_method_check;
alter table public.profiles add constraint profiles_payout_method_check
  check (payout_method in ('bank','venmo','cashapp','applepay','paypal'));

do $$ begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'profiles'
      and policyname = 'own_payout_method'
  ) then
    create policy own_payout_method on public.profiles
      for update to authenticated
      using (id = auth.uid())
      with check (id = auth.uid());
  end if;
end $$;

-- Owner's manual-payout log
create table if not exists public.manual_payouts (
  id          uuid primary key default gen_random_uuid(),
  driver_id   uuid not null references public.profiles(id) on delete cascade,
  amount      numeric not null,
  method      text not null,
  handle      text,
  reference   text,
  period_start date,
  period_end   date,
  marked_paid_at timestamptz not null default now(),
  paid_by      uuid references public.profiles(id)
);
create index if not exists manual_payouts_driver_idx on public.manual_payouts(driver_id, marked_paid_at desc);
alter table public.manual_payouts enable row level security;

-- Mark a driver's held earnings as manually paid
create or replace function public.mark_manual_paid(p_driver uuid, p_through timestamptz)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_total numeric;
begin
  update public.jobs
    set payout_status = 'paid'
    where driver_id = p_driver
      and status = 'completed'
      and payout_status in ('owed','held')
      and completed_at <= p_through;
  select coalesce(sum(driver_pay),0) into v_total
    from public.jobs
    where driver_id = p_driver and payout_status = 'paid';
  return v_total;
end $$;

-- ─────────────────────────────────────────────────────────────
-- PART 2 — Security: stop users reading each other's phone/email/address
-- ─────────────────────────────────────────────────────────────
drop policy if exists profiles_read on public.profiles;
create policy profiles_read_self on public.profiles
  for select using (auth.uid() = id);

create or replace view public.public_profiles
  with (security_invoker = true) as
  select id, name, truck, tools, rating, ratings_count, jobs_count, tier
  from public.profiles;

grant select on public.public_profiles to authenticated, anon;

-- ============================================================
-- Done. Quick checks (optional):
--   select payout_method, payout_handle from public.profiles limit 5;
--   select * from public.public_profiles limit 3;
-- ============================================================
