-- ============================================================================
-- DRIFT — ALL PENDING FIXES, one file. Paste into Supabase → SQL Editor → Run.
-- Safe to run more than once. The last line prints how many stuck jobs cleared.
--
--  Part 1: stuck-job rescue + release held cards
--  Part 2: per-city driver notifications
--  Part 3: area alerts (offline in-zone pings) + open-jobs blast cooldown
--  Part 4: driver rig photo (customers see who's on the way)
-- ============================================================================


-- ████ PART 1 — STUCK JOBS ███████████████████████████████████████████████████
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


-- ████ PART 2 — PER-CITY NOTIFICATIONS ██████████████████████████████████████
-- Empty / null = every city (safe default).
alter table public.profiles
  add column if not exists service_cities text[];


-- ████ PART 3 — AREA ALERTS + BLAST COOLDOWN █████████████████████████████████
alter table public.profiles
  add column if not exists area_alerts boolean not null default true;
alter table public.app_settings
  add column if not exists last_open_blast_at timestamptz;
grant select, update on public.app_settings to service_role;


-- ████ PART 4 — DRIVER RIG PHOTO █████████████████████████████████████████████
alter table public.profiles
  add column if not exists rig_photo text;

-- expose rig_photo through public_profiles (keep every existing column!)
create or replace view public.public_profiles
  with (security_invoker = true) as
  select id, name, truck, tools, rating, ratings_count, jobs_count, tier, rig_photo
  from public.profiles;
grant select on public.public_profiles to authenticated, anon;

-- private bucket: driver writes own; any signed-in user can view (truck isn't sensitive)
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


-- ████ RUN THE ONE-SHOT SWEEP NOW (releases current stuck holds) █████████████
select public.release_stuck_jobs() as jobs_expired;
