-- ============================================================================
-- DRIFT — Accept safety: push expires_at forward when a driver accepts.
-- ----------------------------------------------------------------------------
-- Today an accepted job can't be expired (every expiry query checks
-- status='requested'), but claim_job left expires_at sitting in the past. This
-- updates claim_job to move expires_at forward on accept, so even a future code
-- path that keys off expires_at alone can never wrongly expire a live job.
--
-- Safe to run more than once.
-- ============================================================================

create or replace function public.claim_job(p_job uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare got uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_driver) then
    raise exception 'Only drivers can accept jobs';
  end if;
  perform set_config('drift.claiming', 'on', true);
  update jobs
     set driver_id = auth.uid(),
         status = 'accepted',
         accepted_at = now(),
         -- belt-and-suspenders: keep expires_at in the future for a live job
         expires_at = greatest(expires_at, now() + interval '2 hours')
   where id = p_job
     and status = 'requested'
     and driver_id is null
     and expires_at > now()
     and customer_id <> auth.uid()
  returning id into got;
  perform set_config('drift.claiming', 'off', true);
  return got;
end $$;

revoke all on function public.claim_job(uuid) from public;
grant execute on function public.claim_job(uuid) to authenticated;
