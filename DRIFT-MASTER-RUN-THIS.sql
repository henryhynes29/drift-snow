-- ============================================================================
-- DRIFT — MASTER FIX FILE (run this one, it has everything from today)
-- ----------------------------------------------------------------------------
-- Paste the WHOLE thing into Supabase → SQL Editor → Run. Safe to run more than
-- once (every statement is idempotent). This guarantees you have all of today's
-- database fixes, whether or not you ran the earlier individual files.
--
--  1. status constraint allows 'scheduled'  ← THE scheduled-job fix (most important)
--  2. scheduled columns exist
--  3. claim_job / claim_rescue (accept + rescue stuck jobs, push expiry forward)
--  4. release_stuck_jobs() + one-shot sweep
--  5. per-city driver alerts
--  6. area alerts + open-jobs blast cooldown
--  7. driver rig photo (column + bucket + view + policies)
-- ============================================================================


-- ████ 1. THE SCHEDULED-JOB FIX — allow 'scheduled' status ████████████████████
-- Without this, scheduling a plow is rejected by the DB and the job vanishes
-- (not on the live feed, not on the scheduled board). This is the keystone.
alter table public.jobs drop constraint if exists jobs_status_check;
alter table public.jobs add constraint jobs_status_check
  check (status in ('requested','scheduled','accepted','enroute','plowing','completed','cancelled','expired'));

-- ████ 2. SCHEDULED COLUMNS ███████████████████████████████████████████████████
alter table public.jobs add column if not exists scheduled_for timestamptz;
alter table public.jobs add column if not exists window_end    timestamptz;

-- ████ 3. CLAIM + RESCUE ██████████████████████████████████████████████████████
create or replace function public.claim_job(p_job uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare got uuid;
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_driver) then
    raise exception 'Only drivers can accept jobs';
  end if;
  perform set_config('drift.claiming', 'on', true);
  update jobs
     set driver_id = auth.uid(), status = 'accepted', accepted_at = now(),
         expires_at = greatest(expires_at, now() + interval '2 hours')
   where id = p_job and status = 'requested' and driver_id is null
     and expires_at > now() and customer_id <> auth.uid()
  returning id into got;
  perform set_config('drift.claiming', 'off', true);
  return got;
end $$;
revoke all on function public.claim_job(uuid) from public;
grant execute on function public.claim_job(uuid) to authenticated;

create or replace function public.claim_rescue(p_job uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare got uuid; grace interval := interval '3 hours';
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_driver) then
    raise exception 'Only drivers can accept jobs';
  end if;
  perform set_config('drift.claiming', 'on', true);
  update jobs
     set driver_id = auth.uid(), status = 'accepted', accepted_at = now(),
         expires_at = greatest(expires_at, now() + interval '45 minutes')
   where id = p_job and status = 'requested' and driver_id is null
     and customer_id <> auth.uid() and expires_at > now() - grace
  returning id into got;
  perform set_config('drift.claiming', 'off', true);
  return got;
end $$;
revoke all on function public.claim_rescue(uuid) from public;
grant execute on function public.claim_rescue(uuid) to authenticated;

-- ████ 4. RELEASE STUCK JOBS ██████████████████████████████████████████████████
create or replace function public.release_stuck_jobs()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update jobs set status = 'expired'
   where status = 'requested' and driver_id is null
     and expires_at < now() - interval '3 hours';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.release_stuck_jobs() from public;

-- ████ 5. PER-CITY ALERTS █████████████████████████████████████████████████████
alter table public.profiles add column if not exists service_cities text[];

-- ████ 6. AREA ALERTS + BLAST COOLDOWN ████████████████████████████████████████
alter table public.profiles add column if not exists area_alerts boolean not null default true;
alter table public.app_settings add column if not exists last_open_blast_at timestamptz;
grant select, update on public.app_settings to service_role;

-- ████ 7. DRIVER RIG PHOTO ████████████████████████████████████████████████████
alter table public.profiles add column if not exists rig_photo text;

create or replace view public.public_profiles
  with (security_invoker = true) as
  select id, name, truck, tools, rating, ratings_count, jobs_count, tier, rig_photo
  from public.profiles;
grant select on public.public_profiles to authenticated, anon;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-rigs', 'driver-rigs', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "drift rig upload own" on storage.objects;
create policy "drift rig upload own" on storage.objects for insert to authenticated with check (
  bucket_id = 'driver-rigs' and (storage.foldername(name))[1] = auth.uid()::text );
drop policy if exists "drift rig update own" on storage.objects;
create policy "drift rig update own" on storage.objects for update to authenticated using (
  bucket_id = 'driver-rigs' and (storage.foldername(name))[1] = auth.uid()::text );
drop policy if exists "drift rig view" on storage.objects;
create policy "drift rig view" on storage.objects for select to authenticated using (
  bucket_id = 'driver-rigs' );

-- ████ ONE-SHOT: clear any currently-stuck jobs (prints how many) █████████████
select public.release_stuck_jobs() as jobs_expired;
