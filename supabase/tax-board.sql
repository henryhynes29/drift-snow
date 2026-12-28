-- ============================================================================
-- DRIFT — Tax board. Paste the WHOLE file into Supabase → SQL Editor → Run.
-- Safe to run more than once. It only adds things; no jobs or payouts change.
--
--   1. A private list of your business expenses (owner dashboard only)
--   2. Payout records survive when a driver is deleted. Until now, deleting a
--      driver also deleted the record of what you paid them.
-- ============================================================================

-- 1. expenses
create table if not exists public.business_expenses (
  id         uuid primary key default gen_random_uuid(),
  spent_on   date not null,
  amount     numeric(12,2) not null check (amount > 0),
  category   text not null,
  note       text,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index if not exists business_expenses_day_idx on public.business_expenses(spent_on);
alter table public.business_expenses enable row level security;   -- no policies: only DRIFT's server can read it
revoke all on public.business_expenses from anon, authenticated;
grant select, insert, update, delete on public.business_expenses to service_role;

-- 2. keep payout history, with the driver's name written on it
alter table public.manual_payouts add column if not exists driver_name text;
update public.manual_payouts m set driver_name = coalesce(nullif(p.name, ''), p.email)
  from public.profiles p where p.id = m.driver_id and m.driver_name is null;

create or replace function public.manual_payout_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.driver_name is null and new.driver_id is not null then
    select coalesce(nullif(name, ''), email) into new.driver_name from profiles where id = new.driver_id;
  end if;
  return new;
end $$;
drop trigger if exists manual_payout_name on public.manual_payouts;
create trigger manual_payout_name before insert on public.manual_payouts
  for each row execute function public.manual_payout_name();

alter table public.manual_payouts alter column driver_id drop not null;
alter table public.manual_payouts drop constraint if exists manual_payouts_driver_id_fkey;
alter table public.manual_payouts add constraint manual_payouts_driver_id_fkey
  foreign key (driver_id) references public.profiles(id) on delete set null;

notify pgrst, 'reload schema';
