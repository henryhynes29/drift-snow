-- ============================================================================
-- DRIFT — Driver rig photo (customer sees who's on the way)
--   • profiles.rig_photo        — storage path of the driver's current photo
--   • public_profiles.rig_photo — so a customer can read their driver's photo
--   • driver-rigs bucket        — driver writes own; any signed-in user can view
--
-- Safe to run more than once.
-- ============================================================================

-- 1. column on the profile
alter table public.profiles
  add column if not exists rig_photo text;

-- 2. expose it through the public_profiles view (keep every existing column!)
create or replace view public.public_profiles
  with (security_invoker = true) as
  select id, name, truck, tools, rating, ratings_count, jobs_count, tier, rig_photo
  from public.profiles;

grant select on public.public_profiles to authenticated, anon;

-- 3. private storage bucket for rig photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-rigs', 'driver-rigs', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- driver writes only inside their own folder:  driver-rigs/<user id>/rig-<time>.jpg
drop policy if exists "drift rig upload own" on storage.objects;
create policy "drift rig upload own" on storage.objects for insert to authenticated with check (
  bucket_id = 'driver-rigs' and (storage.foldername(name))[1] = auth.uid()::text
);
drop policy if exists "drift rig update own" on storage.objects;
create policy "drift rig update own" on storage.objects for update to authenticated using (
  bucket_id = 'driver-rigs' and (storage.foldername(name))[1] = auth.uid()::text
);

-- any signed-in user can VIEW a rig photo (a customer needs to see their driver's).
-- Rig photos are non-sensitive (a truck meant to be recognized on arrival).
drop policy if exists "drift rig view" on storage.objects;
create policy "drift rig view" on storage.objects for select to authenticated using (
  bucket_id = 'driver-rigs'
);
