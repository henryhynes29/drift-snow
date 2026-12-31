-- ============================================================================
-- DRIFT: plow companies with a crew. Paste the WHOLE file into Supabase ->
-- SQL Editor -> Run. Safe to run more than once. It only adds things.
-- Until it's run, nobody sees "I run a crew" and everything works as before.
--
--   * A driver in an approved crew does the job. The money is owed to the company
--     (jobs.payee_id = the company's owner). Everyone else is paid as always.
--   * New crew drivers can't take a job until DRIFT approves the company and their license.
-- ============================================================================
create table if not exists public.companies (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null unique references public.profiles(id) on delete cascade,
  name        text not null check (char_length(name) between 2 and 60),
  trucks      int not null default 1 check (trucks between 1 and 99),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'paused')),
  code        text not null unique,                  -- the crew invite link
  self_take   boolean not null default true,         -- drivers can take jobs themselves
  terms_at    timestamptz not null default now(),    -- when the owner agreed to pay their own crew
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz
);
create table if not exists public.company_members (
  user_id    uuid primary key references public.profiles(id) on delete cascade,   -- one crew at a time
  company_id uuid not null references public.companies(id) on delete cascade,
  role       text not null default 'driver' check (role in ('owner', 'driver')),
  cleared    boolean not null default false,         -- can take jobs
  share      int check (share between 0 and 100),    -- the driver's cut of each job. Only a number the company sees.
  joined_at  timestamptz not null default now()
);
create index if not exists company_members_company_idx on public.company_members(company_id);
alter table public.companies enable row level security;         -- server only (no policies)
alter table public.company_members enable row level security;   -- server only (no policies)
revoke all on public.companies, public.company_members from anon, authenticated;
grant all on public.companies, public.company_members to service_role;

alter table public.jobs add column if not exists company_id uuid references public.companies(id) on delete set null;
alter table public.jobs add column if not exists payee_id   uuid references public.profiles(id) on delete set null;
create index if not exists jobs_company_idx on public.jobs(company_id) where company_id is not null;
create index if not exists jobs_payee_idx on public.jobs(payee_id) where payee_id is not null;

-- Looks up a driver's crew. Separate so drivers never need to read the tables themselves.
create or replace function public.crew_of(p_user uuid)
returns table (company_id uuid, owner_id uuid, status text, role text, cleared boolean, self_take boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.owner_id, c.status, m.role, m.cleared, c.self_take
    from company_members m join companies c on c.id = m.company_id where m.user_id = p_user $$;
revoke all on function public.crew_of(uuid) from public, anon;
grant execute on function public.crew_of(uuid) to authenticated, service_role;

-- Whenever a job gets a driver: check they're allowed to work, and note who gets paid.
create or replace function public.jobs_company_guard()
returns trigger language plpgsql as $$
declare m record;
begin
  if tg_op = 'UPDATE' and new.driver_id is not distinct from old.driver_id then
    if not public.is_system() then new.company_id := old.company_id; new.payee_id := old.payee_id; end if;
    return new;
  end if;
  -- A finished job whose driver's account was deleted: the company is still owed.
  if tg_op = 'UPDATE' and new.driver_id is null and old.status = 'completed' then return new; end if;
  new.company_id := null; new.payee_id := null;
  if new.driver_id is null then return new; end if;
  select * into m from public.crew_of(new.driver_id);
  if not found then return new; end if;
  if not m.cleared then raise exception 'DRIFT is still checking your sign-up. You can take jobs once it''s approved'; end if;
  if m.status = 'paused' then raise exception 'Your company is paused. Contact DRIFT'; end if;
  if m.status = 'approved' then
    if m.role = 'driver' and not m.self_take and auth.uid() = new.driver_id then raise exception 'Your company hands out the jobs'; end if;
    new.company_id := m.company_id; new.payee_id := m.owner_id;
  end if;
  return new;
end $$;
drop trigger if exists jobs_company_guard on public.jobs;
create trigger jobs_company_guard before insert or update on public.jobs
  for each row execute function public.jobs_company_guard();

-- "Mark paid" covers the jobs someone is owed for, not just the ones they drove.
create or replace function public.mark_manual_paid(p_driver uuid, p_through timestamptz)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_total numeric;
begin
  update public.jobs set payout_status = 'paid'
    where coalesce(payee_id, driver_id) = p_driver and status = 'completed'
      and payout_status in ('owed', 'held') and completed_at <= p_through;
  select coalesce(sum(driver_pay), 0) into v_total
    from public.jobs where coalesce(payee_id, driver_id) = p_driver and payout_status = 'paid';
  return v_total;
end $$;
revoke all on function public.mark_manual_paid(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.mark_manual_paid(uuid, timestamptz) to service_role;

notify pgrst, 'reload schema';
select 'Done. Plow companies can sign up with a crew.' as result;
