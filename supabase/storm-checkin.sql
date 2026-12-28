-- ============================================================================
-- DRIFT: "You plowing tomorrow?" check-in. Paste the WHOLE file into Supabase ->
-- SQL Editor -> Run. Safe to run more than once. It only adds things.
-- Until it's run, drivers simply aren't asked. Everything else works.
-- ============================================================================
alter table public.app_settings add column if not exists checkin_day    date;
alter table public.app_settings add column if not exists checkin_inches numeric;
grant select, update on public.app_settings to service_role;

create table if not exists public.storm_checkins (
  day         date not null,
  driver_id   uuid not null references public.profiles(id) on delete cascade,
  answer      text not null check (answer in ('yes', 'maybe', 'out')),
  alerts_on   boolean not null default false,
  answered_at timestamptz not null default now(),
  primary key (day, driver_id)
);
alter table public.storm_checkins enable row level security;   -- server only (no policies)
grant all on public.storm_checkins to service_role;

notify pgrst, 'reload schema';
select 'Done. Drivers get asked the evening before snow.' as result;
