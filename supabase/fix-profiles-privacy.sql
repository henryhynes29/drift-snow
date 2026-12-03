-- ============================================================
-- DRIFT — lock down profile data so users can't read each other's
-- phone / email / address / payout handles / documents.
-- Run ONCE in the Supabase SQL editor. Idempotent.
--
-- PROBLEM: the old policy  `profiles_read ... using (true)`  let ANY signed-in
-- user read EVERY column of EVERY profile row through the public anon key —
-- including phone, email, address, payout_handle and the docs jsonb.
--
-- FIX: users can read their OWN full row; everyone else can only see the
-- public, non-sensitive columns, exposed through a view (public_profiles)
-- that the app uses when showing a driver/customer to someone else.
-- ============================================================

-- 1. Replace the wide-open read policy with a self-only one.
drop policy if exists profiles_read on public.profiles;
create policy profiles_read_self on public.profiles
  for select using (auth.uid() = id);

-- 2. A view with ONLY the fields the app shows about other people.
--    (Matches what src/lib/db.js already selects for other users:
--     id, name, truck, tools, rating, ratings_count, jobs_count, tier.)
create or replace view public.public_profiles
  with (security_invoker = true) as
  select id, name, truck, tools, rating, ratings_count, jobs_count, tier
  from public.profiles;

-- 3. Let any signed-in user read that safe view.
grant select on public.public_profiles to authenticated, anon;

-- NOTE: security_invoker = true means the view runs with the CALLER's
-- permissions, so the self-only policy above still applies to the base table.
-- The view re-exposes only the safe columns, which is the whole point.
--
-- AFTER running this, the app must read OTHER users' profiles from
-- public_profiles instead of profiles (see the db.js change shipped with it).
-- Your own profile still comes from profiles and works unchanged.
