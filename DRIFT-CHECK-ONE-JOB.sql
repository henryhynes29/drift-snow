-- Read-only: show exactly what data the newest scheduled job carries, so we know
-- whether the driver will see full info once his app loads the new code, or if
-- anything (like the driveway image) needs a manual patch. Nothing is changed.
select
  id,
  status,
  driver_id,
  address,
  lat,
  lng,
  (site->>'mapImg') is not null  as has_map_image,
  (site->'center') is not null   as has_center,
  (site->'zones')                as zones,
  scheduled_for,
  window_end
from public.jobs
where status = 'scheduled'
order by created_at desc
limit 3;
