-- ============================================================
--  DRIFT · RUN THIS ONCE  (round 3 — raise-offer nudges)
--  Paste this whole file into Supabase → SQL Editor → New query → Run.
--  Idempotent: safe to run again, safe to run in one shot.
--
--  Supports the new on-demand offer flow:
--    • An offer stays open to drivers for 45 minutes.
--    • The customer is nudged to raise their offer at 20 min and again at 35 min
--      (push notification if they have alerts on, plus the in-app card).
--    • At 45 min with no driver, the job expires, the card hold is released,
--      and the customer is told "no driver found — you weren't charged."
--
--  These two columns just remember which nudges already went out so the
--  customer never gets the same nudge twice.
-- ============================================================

alter table public.jobs add column if not exists nudged_1_at timestamptz;   -- 20-minute raise nudge sent
alter table public.jobs add column if not exists nudged_2_at timestamptz;   -- 35-minute raise nudge sent

-- ============================================================
--  Done. You should see "Success. No rows returned."
-- ============================================================
