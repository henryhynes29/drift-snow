-- ============================================================================
-- DRIFT: put back the accept rules (run once in Supabase -> SQL Editor)
-- ----------------------------------------------------------------------------
-- The Dec 22 fixes replaced claim_job and left out rules it used to have.
-- This keeps everything the Dec 22 version does and adds them back:
--   * suspended drivers can't accept
--   * 3 jobs at a time, even when tapping Accept on two phones at once
--   * only jobs whose card is held can be accepted
--   * first dibs: a favorite driver's head start is respected
-- Changes no jobs, drivers or customers. Safe to run more than once.
-- ============================================================================
create or replace function public.claim_job(p_job uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare got uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_driver and not suspended) then
    raise exception 'Only active drivers can accept jobs';
  end if;
  perform pg_advisory_xact_lock(hashtext('drift-claim:' || auth.uid()::text));
  if (select count(*) from jobs where driver_id = auth.uid() and status in ('accepted','enroute','plowing')) >= 3 then
    raise exception 'You already have 3 jobs lined up. Finish one first.';
  end if;
  perform set_config('drift.claiming', 'on', true);
  update jobs
     set driver_id = auth.uid(), status = 'accepted', accepted_at = now(),
         expires_at = greatest(expires_at, now() + interval '2 hours')
   where id = p_job and status = 'requested' and driver_id is null
     and expires_at > now() and customer_id <> auth.uid()
     and payment_status in ('authorized', 'not_required')
     and (exclusive_until is null or exclusive_until <= now() or auth.uid() = any(preferred_driver_ids))
  returning id into got;
  perform set_config('drift.claiming', 'off', true);
  return got;
end $$;

-- Same rules for jobs that ran past their window and are still waiting.
create or replace function public.claim_rescue(p_job uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare got uuid; grace interval := interval '3 hours';
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_driver and not suspended) then
    raise exception 'Only active drivers can accept jobs';
  end if;
  perform pg_advisory_xact_lock(hashtext('drift-claim:' || auth.uid()::text));
  if (select count(*) from jobs where driver_id = auth.uid() and status in ('accepted','enroute','plowing')) >= 3 then
    raise exception 'You already have 3 jobs lined up. Finish one first.';
  end if;
  perform set_config('drift.claiming', 'on', true);
  update jobs
     set driver_id = auth.uid(), status = 'accepted', accepted_at = now(),
         expires_at = greatest(expires_at, now() + interval '2 hours')
   where id = p_job and status = 'requested' and driver_id is null
     and customer_id <> auth.uid() and expires_at > now() - grace
     and payment_status in ('authorized', 'not_required')
     and (exclusive_until is null or exclusive_until <= now() or auth.uid() = any(preferred_driver_ids))
  returning id into got;
  perform set_config('drift.claiming', 'off', true);
  return got;
end $$;

revoke all on function public.claim_job(uuid) from public;
revoke all on function public.claim_rescue(uuid) from public;
grant execute on function public.claim_job(uuid) to authenticated;
grant execute on function public.claim_rescue(uuid) to authenticated;
