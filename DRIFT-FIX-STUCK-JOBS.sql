-- ============================================================================
-- DRIFT — FIX: stuck / un-rescuable on-demand jobs
-- ----------------------------------------------------------------------------
-- Problem this fixes:
--   When the auto-expiry heartbeat (pg_cron "drift-tick") isn't firing, an
--   on-demand job that nobody accepted within 45 min stays status='requested'
--   forever. claim_job() refuses it (expires_at > now()), and the driver board
--   hides it (same filter), so NO driver can rescue it and the customer's card
--   hold is never released. Worst of both worlds.
--
-- What this does:
--   1. claim_rescue(p_job): lets a driver claim a still-unclaimed 'requested'
--      job whose offer window lapsed RECENTLY (within a grace window), even
--      though expires_at is in the past. Keeps the atomic "first tap wins".
--   2. release_stuck_jobs(): a one-shot manual sweep you can run right now to
--      expire+flag any ancient stuck jobs so holds can be released. (Does NOT
--      replace the cron — see DRIFT-RUN-ALL for the heartbeat.)
--
-- Safe to run more than once.
-- ============================================================================

-- ---------- 1. grace-window claim ----------
-- GRACE = how long past expiry a job can still be rescued by a late driver.
create or replace function public.claim_rescue(p_job uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare got uuid; grace interval := interval '3 hours';
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_driver) then
    raise exception 'Only drivers can accept jobs';
  end if;
  perform set_config('drift.claiming', 'on', true);
  update jobs
     set driver_id   = auth.uid(),
         status      = 'accepted',
         accepted_at = now(),
         -- push expiry forward so any downstream "is this stale?" logic is sane
         expires_at  = greatest(expires_at, now() + interval '45 minutes')
   where id = p_job
     and status = 'requested'
     and driver_id is null
     and customer_id <> auth.uid()
     -- still in window OR lapsed within the grace window (the rescue path)
     and expires_at > now() - grace
  returning id into got;
  perform set_config('drift.claiming', 'off', true);
  return got;
end $$;

revoke all on function public.claim_rescue(uuid) from public;
grant execute on function public.claim_rescue(uuid) to authenticated;

-- ---------- 2. manual sweep for ancient stuck jobs ----------
-- Expires any 'requested' job that's been unclaimed past the grace window, so
-- the app's hold-release path can let the card go. Run once now to clear the
-- current backlog (e.g. the stuck job from this morning). Returns how many.
create or replace function public.release_stuck_jobs()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update jobs
     set status = 'expired'
   where status = 'requested'
     and driver_id is null
     and expires_at < now() - interval '3 hours';
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.release_stuck_jobs() from public;
-- owner runs this manually from the SQL editor; not granted to app users.

-- ---------- run the one-shot sweep now ----------
-- Comment this out if you only want to install the functions.
select public.release_stuck_jobs() as jobs_expired;
