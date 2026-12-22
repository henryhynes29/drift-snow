-- ============================================================================
-- DRIFT — RUN NOW  (combines the two pending fixes)
--   Part 1: fix stuck / un-rescuable on-demand jobs + release held cards
--   Part 2: area alerts (ping in-zone drivers even when offline) + blast cooldown
--
-- Paste the whole thing into Supabase → SQL Editor → Run. Safe to run twice.
-- The last line prints how many stuck jobs it cleared (jobs_expired).
-- ============================================================================


-- ████ PART 1 — STUCK JOBS ███████████████████████████████████████████████████
-- Lets a late driver rescue a recently-lapsed job, and sweeps ancient ones so
-- their card holds release.

-- 1a. grace-window rescue claim (3h past expiry still claimable)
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
         expires_at  = greatest(expires_at, now() + interval '45 minutes')
   where id = p_job
     and status = 'requested'
     and driver_id is null
     and customer_id <> auth.uid()
     and expires_at > now() - grace
  returning id into got;
  perform set_config('drift.claiming', 'off', true);
  return got;
end $$;

revoke all on function public.claim_rescue(uuid) from public;
grant execute on function public.claim_rescue(uuid) to authenticated;

-- 1b. manual sweep: expire jobs unclaimed past the grace window (releases holds)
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


-- ████ PART 2 — AREA ALERTS ██████████████████████████████████████████████████
-- Driver opt-in to be pinged about in-zone jobs even when offline (default ON),
-- and a cooldown slot for the "2+ open jobs" mass blast.

alter table public.profiles
  add column if not exists area_alerts boolean not null default true;

alter table public.app_settings
  add column if not exists last_open_blast_at timestamptz;

grant select, update on public.app_settings to service_role;


-- ████ RUN THE ONE-SHOT SWEEP NOW ████████████████████████████████████████████
-- Clears the current backlog and releases those card holds (incl. mom's).
select public.release_stuck_jobs() as jobs_expired;
