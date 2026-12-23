-- The signed-in user's hours and pay per calendar month and job.
--
-- The Overview needed one figure per month and job, and downloaded every shift
-- ever worked, each with its deduction list, on every visit to add them up. This
-- adds them up next to the rows.
--
-- The rules are those of bucketWorkedShiftsByMonth in src/lib/period-totals.ts,
-- which stays as the reference: suite 42 and period-totals.test.ts run the same
-- cases through both and expect the same cents.
--
--   * Only started shifts of active jobs, each counted up to p_now.
--   * A shift is cut at the viewer's local midnights. Every slice is rounded to
--     minutes, then gross, tax and each deduction to cents, so a month here adds
--     up exactly like the week, the pay periods and the report, which cut the
--     same way.
--   * A local day begins at the first instant that reads midnight, or, where the
--     clocks skip midnight, at the first instant after it (startOfLocalDay in
--     src/lib/time.ts). The offsets a day either side give both candidates.
--   * Pay comes from each shift's own snapshot, never from the job's rate today.
--
-- Whole numbers throughout: (2n + d) / 2d is n / d rounded half up. One JSON
-- array, not a set, so the API's 1,000 row cap cannot cut it short. It runs as
-- the caller, under row security.
create function public.shift_month_totals(p_time_zone text, p_now timestamptz)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  with worked as (
    select s.job_id, j.name, j.color, s.hourly_rate_cents::bigint as rate, s.tax_rate_basis_points::bigint as tax_rate,
           s.deductions_snapshot as deductions,
           -- The app reads times to the millisecond.
           date_trunc('milliseconds', s.starts_at) as starts_at,
           least(date_trunc('milliseconds', s.ends_at), p_now) as ends_at,
           (s.starts_at at time zone p_time_zone)::date as first_day
    from public.shifts s
    join public.jobs j on j.id = s.job_id
    where s.user_id = (select auth.uid()) and j.archived_at is null and s.starts_at < p_now
  ),
  -- A shift is 24 hours at most, and a day can be 23, so it touches three at most.
  days as (
    select distinct first_day + n as day from worked cross join generate_series(0, 3) n
  ),
  readings as (
    select day, day::timestamp as midnight,
           (day::timestamp at time zone 'UTC') - (((day::timestamp at time zone 'UTC') - interval '1 day') at time zone p_time_zone - (day::timestamp - interval '1 day')) as by_offset_before,
           (day::timestamp at time zone 'UTC') - (((day::timestamp at time zone 'UTC') + interval '1 day') at time zone p_time_zone - (day::timestamp + interval '1 day')) as by_offset_after
    from days
  ),
  day_starts as (
    select day, coalesce(
      least(
        case when by_offset_before at time zone p_time_zone = midnight then by_offset_before end,
        case when by_offset_after at time zone p_time_zone = midnight then by_offset_after end),
      greatest(by_offset_before, by_offset_after)) as starts_at
    from readings
  ),
  slices as (
    select to_char(d.day, 'YYYY-MM') as month, w.job_id, w.name, w.color, w.rate, w.tax_rate, w.deductions,
           floor(extract(epoch from least(w.ends_at, next_day.starts_at) - greatest(w.starts_at, d.starts_at)) / 60 + 0.5)::bigint as minutes
    from worked w
    cross join generate_series(0, 2) n
    join day_starts d on d.day = w.first_day + n
    join day_starts next_day on next_day.day = w.first_day + n + 1
    where greatest(w.starts_at, d.starts_at) < least(w.ends_at, next_day.starts_at)
  ),
  gross as (
    select *, (minutes * rate * 2 + 60) / 120 as gross_cents from slices
  ),
  priced as (
    select month, job_id, name, color, minutes, gross_cents,
           (gross_cents * tax_rate * 2 + 10000) / 20000 as tax_cents,
           coalesce((
             select sum((gross_cents * (deduction ->> 'rateBasisPoints')::bigint * 2 + 10000) / 20000)
             from jsonb_array_elements(deductions) deduction
           ), 0)::bigint as deduction_cents
    from gross
  ),
  totals as (
    select month, job_id, name, color, sum(minutes) as minutes, sum(gross_cents) as gross_cents,
           sum(tax_cents) as tax_cents, sum(deduction_cents) as deduction_cents,
           sum(greatest(0, gross_cents - tax_cents - deduction_cents)) as net_cents
    from priced
    group by month, job_id, name, color
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'month', month, 'jobId', job_id, 'jobName', name, 'jobColor', color, 'minutes', minutes,
    'grossCents', gross_cents, 'taxCents', tax_cents, 'deductionCents', deduction_cents, 'netCents', net_cents
  ) order by month, job_id), '[]'::jsonb) from totals;
$$;

comment on function public.shift_month_totals(text, timestamptz) is
  'The caller''s worked minutes and estimated pay per local calendar month and active job, up to p_now. Mirrors bucketWorkedShiftsByMonth in src/lib/period-totals.ts.';

revoke execute on function public.shift_month_totals(text, timestamptz) from public, anon, authenticated;
grant execute on function public.shift_month_totals(text, timestamptz) to authenticated;
