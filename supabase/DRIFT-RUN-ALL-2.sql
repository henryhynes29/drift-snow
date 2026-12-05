-- ============================================================
--  DRIFT · RUN THIS ONCE  (round 2 — support & reports)
--  Paste this whole file into Supabase → SQL Editor → New query → Run.
--  Idempotent: safe to run again, safe to run in one shot.
--
--  Adds the pieces behind the new customer Help & support flow:
--    1. Reports can ask for a free REDO and be flagged URGENT (safety).
--    2. A filed report dings the driver's RELIABILITY (a reports counter) —
--       never their star rating, which only moves on a real rating.
-- ============================================================


-- ============================================================
--  PART 1 — job_issues: redo + urgent flags
-- ============================================================
alter table public.job_issues add column if not exists redo   boolean not null default false;
alter table public.job_issues add column if not exists urgent boolean not null default false;


-- ============================================================
--  PART 2 — profiles: reliability counter
--  Counts customer reports against a driver. Feeds the reliability badge
--  (New → Reliable → Top-rated). Does NOT touch rating / ratings_count.
-- ============================================================
alter table public.profiles add column if not exists reports_count int not null default 0;


-- ============================================================
--  Done. You should see "Success. No rows returned."
--  Quick check (optional):
--    select redo, urgent from public.job_issues limit 1;
--    select reports_count from public.profiles limit 1;
-- ============================================================
