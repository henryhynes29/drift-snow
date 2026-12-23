-- ============================================================================
-- DRIFT — Track customer adoption: home-screen install + notifications on
--   profiles.app_installed  — true when they last opened DRIFT as a home-screen app
--   profiles.notifs_on       — true when they last had notifications granted
-- Updated on each customer heartbeat. Surfaced as counts in the admin Overview.
-- Safe to run more than once.
-- ============================================================================

alter table public.profiles add column if not exists app_installed boolean;
alter table public.profiles add column if not exists notifs_on    boolean;
