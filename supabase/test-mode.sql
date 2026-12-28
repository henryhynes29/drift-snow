-- ============================================================================
-- DRIFT — Test mode + driver photos. Paste the WHOLE file into Supabase →
-- SQL Editor → Run. Safe to run more than once.
--
--   1. Owner switch: quiet notifications while you test
--   2. Bookings made by a test account are hidden from every other driver
--   3. Driver / rig photos (in case the earlier file was never run)
-- It only adds things. No existing jobs, accounts or rules are changed.
-- ============================================================================

-- 1. the switch
alter table public.app_settings add column if not exists test_mode  boolean not null default false;
alter table public.app_settings add column if not exists test_users uuid[]  not null default '{}';
insert into public.app_settings (id) values (1) on conflict (id) do nothing;
grant select, update on public.app_settings to service_role;

-- 2. test bookings
alter table public.jobs add column if not exists is_test boolean not null default false;

create or replace function public.is_tester(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p_user = any(test_users) from app_settings where id = 1), false) $$;

create or replace function public.test_mode_for(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select test_mode and p_user = any(test_users) from app_settings where id = 1), false) $$;

-- A booking is a test only if test mode is on and a test account made it. The phone can't
-- choose; only DRIFT's server can carry the mark over to a job split off from a test booking.
create or replace function public.jobs_test_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.is_test := public.test_mode_for(new.customer_id) or (public.is_system() and coalesce(new.is_test, false));
  else
    new.is_test := old.is_test;
  end if;
  return new;
end $$;
drop trigger if exists jobs_test_guard on public.jobs;
create trigger jobs_test_guard before insert or update on public.jobs
  for each row execute function public.jobs_test_guard();

-- "Restrictive" = checked on top of the normal rules, so it can only hide, never show more.
drop policy if exists jobs_hide_tests on public.jobs;
create policy jobs_hide_tests on public.jobs as restrictive for select using (
  not is_test or auth.uid() = customer_id or auth.uid() = driver_id or public.is_tester(auth.uid()));

-- 3. driver photos
alter table public.profiles add column if not exists rig_photo text;
do $$ begin
  create or replace view public.public_profiles with (security_invoker = true) as
    select id, name, truck, tools, rating, ratings_count, jobs_count, tier, rig_photo from public.profiles;
  grant select on public.public_profiles to authenticated, anon;
exception when others then raise notice 'public_profiles left as it was: %', sqlerrm;
end $$;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-rigs', 'driver-rigs', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do nothing;
drop policy if exists "drift rig upload own" on storage.objects;
create policy "drift rig upload own" on storage.objects for insert to authenticated with check (
  bucket_id = 'driver-rigs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "drift rig update own" on storage.objects;
create policy "drift rig update own" on storage.objects for update to authenticated using (
  bucket_id = 'driver-rigs' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "drift rig view" on storage.objects;
create policy "drift rig view" on storage.objects for select to authenticated using (bucket_id = 'driver-rigs');

select 'Done. The switch is on your owner dashboard.' as result;
