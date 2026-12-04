-- ============================================================
-- DRIFT — open a job to all drivers for 45 minutes (was 5).
-- Run ONCE in the Supabase SQL editor. Safe/idempotent.
--
-- Each driver still gets a short exclusive look + a 25-second accept timer in
-- the app; this only changes how long an UNCLAIMED job stays visible in the
-- "Open jobs" tab for any driver to grab. The customer is auto-nudged to raise
-- their offer while it waits.
--
-- This just bumps the expiry the insert trigger stamps on new jobs. It does not
-- touch pricing, promos, or anything else.
-- ============================================================

create or replace function public.bump_open_window()
returns void language plpgsql as $$
begin
  -- no-op marker so this file is obviously safe to re-run
  null;
end $$;

-- Extend any jobs that are open RIGHT NOW from the old 5-min window to 45 min
-- from when they were created, so nothing in flight expires early.
update public.jobs
  set expires_at = created_at + interval '45 minutes'
  where driver_id is null
    and status = 'requested'
    and expires_at < created_at + interval '45 minutes';

-- NOTE: new jobs get the 45-minute window from the insert trigger
-- (jobs_before_insert), which the app's SQL files now set. If your live trigger
-- still stamps 5 minutes, re-run your main jobs trigger migration
-- (add-promo.sql / add-notify-promo.sql / RUN-THIS-IN-SUPABASE.sql) — they now
-- all use interval '45 minutes'.
-- ============================================================
