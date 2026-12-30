-- A shift keeps the pay it was saved with, so one planned before a raise still
-- forecasts the old pay. This lets a person put a job's present pay (rate, tax
-- and deductions) on its planned shifts, when they ask for it.
--
-- Nothing changes when this is applied: only a call of the new function does
-- anything, and it leaves every shift that has started as it is.

-- The definition of 20261223210000 with one more case that reads the job's pay.
create or replace function public.sync_shift_earnings_snapshot()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  shift_minutes integer;
  hourly_rate integer;
  tax_rate integer;
  gross integer;
  keep_pay boolean := false;
begin
  if tg_op = 'UPDATE' and new.job_id = old.job_id then
    -- Set by use_job_pay_for_planned_shifts for its own update. The start is
    -- checked here as well, so a shift that has started can't be repriced.
    keep_pay := old.starts_at <= now()
      or coalesce(current_setting('shiftsentry.use_pay_of_job', true), '') <> old.job_id::text;
  end if;

  if keep_pay then
    -- Same job, existing row: the pay it was worked at is historical fact.
    hourly_rate := old.hourly_rate_cents;
    tax_rate := old.tax_rate_basis_points;
    new.deductions_snapshot := old.deductions_snapshot;
  else
    select
      jobs.hourly_rate_cents,
      jobs.tax_rate_basis_points,
      coalesce(
        jsonb_agg(
          jsonb_build_object('name', job_deductions.name, 'rateBasisPoints', job_deductions.rate_basis_points)
          order by job_deductions.id
        ) filter (where job_deductions.id is not null),
        '[]'::jsonb
      )
    into hourly_rate, tax_rate, new.deductions_snapshot
    from public.jobs
    left join public.job_deductions on job_deductions.job_id = jobs.id
    where jobs.id = new.job_id
    group by jobs.id;

    if hourly_rate is null or tax_rate is null then
      raise exception 'Job not found.';
    end if;
  end if;

  shift_minutes := greatest(0, floor(extract(epoch from new.ends_at - new.starts_at) / 60)::integer - new.unpaid_break_minutes);
  gross := round((shift_minutes::numeric * hourly_rate) / 60)::integer;

  new.hourly_rate_cents := hourly_rate;
  new.tax_rate_basis_points := tax_rate;
  new.gross_cents := gross;
  new.tax_cents := round((gross::numeric * tax_rate) / 10000)::integer;
  -- Summed from the snapshot rather than the live job_deductions rows, so a
  -- deduction added later cannot reprice a shift that predates it. Rounding is
  -- per deduction then summed, matching calculateEarnings() in src/lib/earnings.ts.
  new.deduction_cents := coalesce((
    select sum(round((gross::numeric * (deduction ->> 'rateBasisPoints')::integer) / 10000)::integer)
    from jsonb_array_elements(new.deductions_snapshot) as deduction
  ), 0);
  new.net_cents := greatest(0, new.gross_cents - new.tax_cents - new.deduction_cents);

  return new;
end;
$$;

-- Puts a job's present pay on its shifts that have not started and begin on or
-- after a local date. Returns how many it changed. It runs with the caller's own
-- rights, so the policies and the agreement trigger decide as for any edit.
create function public.use_job_pay_for_planned_shifts(p_job_id uuid, p_from date)
returns integer
language plpgsql security invoker
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  time_zone_name text;
  job_rate integer;
  job_tax integer;
  job_deduction_rates integer[];
  changed integer;
begin
  if p_from is null then
    raise exception 'A start date is needed.' using errcode = '22023';
  end if;

  select p.time_zone into time_zone_name from public.profiles p where p.id = actor;
  -- Held until the end, with the lock enforce_job_compensation_rate takes, so
  -- every shift gets the same pay even if the job is being edited meanwhile.
  select j.hourly_rate_cents, j.tax_rate_basis_points into job_rate, job_tax
    from public.jobs j
    where j.id = p_job_id and j.user_id = actor and j.archived_at is null
    for share;
  if not found or time_zone_name is null then
    raise exception 'Job not found.' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext('job_compensation:' || p_job_id::text));

  select coalesce(array_agg(d.rate_basis_points order by d.rate_basis_points), '{}') into job_deduction_rates
    from public.job_deductions d where d.job_id = p_job_id;

  perform set_config('shiftsentry.use_pay_of_job', p_job_id::text, true);
  -- Only the rate is named: sync_shift_earnings_snapshot fills in the rest, and
  -- the weekly limit has nothing to check because no hours change. A renamed
  -- deduction alone is not other pay (hasOlderPay in src/lib/planned-pay.ts).
  update public.shifts s
    set hourly_rate_cents = job_rate
    where s.user_id = actor
      and s.job_id = p_job_id
      and s.starts_at > now()
      and (s.starts_at at time zone time_zone_name)::date >= p_from
      and (
        s.hourly_rate_cents <> job_rate
        or s.tax_rate_basis_points <> job_tax
        or job_deduction_rates <> (
          select coalesce(array_agg((d.item ->> 'rateBasisPoints')::integer order by (d.item ->> 'rateBasisPoints')::integer), '{}')
          from jsonb_array_elements(s.deductions_snapshot) as d(item)
        )
      );
  get diagnostics changed = row_count;
  perform set_config('shiftsentry.use_pay_of_job', '', true);

  return changed;
end;
$$;

revoke execute on function public.use_job_pay_for_planned_shifts(uuid, date) from public, anon, authenticated;
grant execute on function public.use_job_pay_for_planned_shifts(uuid, date) to authenticated;
