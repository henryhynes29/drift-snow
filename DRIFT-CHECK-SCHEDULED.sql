-- Read-only: show the most recent scheduled jobs and exactly why they may be hidden.
-- Run in Supabase SQL Editor. Nothing is changed.
select
  id,
  status,
  payment_status,
  driver_id,
  scheduled_for,
  window_end,
  (window_end > now())                     as window_still_open,
  (driver_id is null)                       as unclaimed,
  (payment_status in ('authorized','not_required')) as payment_ok,
  created_at
from public.jobs
where status = 'scheduled'
   or scheduled_for is not null
order by created_at desc
limit 10;
