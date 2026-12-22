-- ============================================================================
-- DRIFT — THE scheduled-booking bug fix (run in Supabase SQL Editor)
-- ----------------------------------------------------------------------------
-- Root cause: the jobs.status CHECK constraint did NOT include 'scheduled'.
-- So when a customer scheduled a plow, the insert with status='scheduled' was
-- REJECTED by the database — the job either failed to save as scheduled or fell
-- back to a live 'requested' job, which then expired on the 45-minute clock.
-- (This is why your mom's scheduled plow expired like a regular job.)
--
-- Fix: allow 'scheduled' as a valid status.
-- Safe to run more than once.
-- ============================================================================

alter table public.jobs drop constraint if exists jobs_status_check;
alter table public.jobs add constraint jobs_status_check
  check (status in ('requested','scheduled','accepted','enroute','plowing','completed','cancelled','expired'));
