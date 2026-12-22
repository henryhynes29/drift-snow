-- ============================================================================
-- DRIFT — Area alerts for drivers (ping even when offline)
-- ----------------------------------------------------------------------------
-- What this adds:
--   1. profiles.area_alerts  — a driver's opt-in to be pinged about jobs in
--      their home zone even when they're NOT toggled "online" (default ON).
--   2. app_settings.last_open_blast_at — cooldown timestamp so the "open jobs
--      piling up" mass blast to all drivers can't spam.
--
-- Safe to run more than once.
-- ============================================================================

-- 1. per-driver opt-in (default on so existing drivers start covered)
alter table public.profiles
  add column if not exists area_alerts boolean not null default true;

-- 2. cooldown slot for the open-jobs mass blast
alter table public.app_settings
  add column if not exists last_open_blast_at timestamptz;

grant select, update on public.app_settings to service_role;
