-- ============================================================
-- DRIFT — add PayPal to the payout methods
-- Run ONCE in the Supabase SQL editor. Idempotent.
-- (You already ran add-manual-payouts.sql; this just widens the allowed set.)
-- ============================================================

alter table public.profiles drop constraint if exists profiles_payout_method_check;
alter table public.profiles add constraint profiles_payout_method_check
  check (payout_method in ('bank','venmo','cashapp','applepay','paypal'));
