-- Raises the most one booking can offer from $500 to $3,000 (same number as OFFER_MAX in api/_extras.js).
-- Edits only that number in the live booking check, and changes nothing if it isn't found.
do $do$
declare def text; upd text;
begin
  def := pg_get_functiondef('public.jobs_before_insert()'::regprocedure);
  upd := replace(replace(def, 'new.offer > 500 ', 'new.offer > 3000 '), 'between $10 and $500', 'between $10 and $3000');
  if upd = def then
    if def like '%new.offer > 3000 %' then raise notice 'Already set to $3000'; return; end if;
    raise exception 'Could not find the $500 limit. Nothing was changed.';
  end if;
  execute upd;
end $do$;

select case when pg_get_functiondef('public.jobs_before_insert()'::regprocedure) like '%new.offer > 3000 %'
  then 'Done: bookings can go up to $3,000' else 'Not changed' end as result;
