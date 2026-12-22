-- ============================================================================
-- DRIFT — Per-city driver notifications
--   profiles.service_cities — the city ids a driver wants job alerts for.
--   Empty / null = every city (the safe default; nobody goes dark).
--
-- Matching happens in the API (api/_cities.js): a job's city is the nearest
-- service town to its pin; a driver matches if the job's city is in their list
-- or they picked none.
--
-- Safe to run more than once.
-- ============================================================================

alter table public.profiles
  add column if not exists service_cities text[];
