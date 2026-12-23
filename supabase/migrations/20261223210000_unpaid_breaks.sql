-- An unpaid break in a shift, and the usual one of a job.
--
-- A shift with half an hour of lunch counted as half an hour more than was paid,
-- in its pay and against the weekly limits. A shift now says how long its unpaid
-- break was, and hours, pay and limits go by the time that is left.
--
-- Nobody notes when the break was, so it counts as the middle of the shift. One
-- rule for where it lies means that a shift cut in two, at midnight, at a week's
-- end or at the present moment, still adds up to its own hours. paid_minutes_within
-- below and paidMinutesWithin in src/lib/time.ts are that rule.
--
-- Every shift already saved has no break and keeps its hours and its pay: no row
-- is touched, and without a break each expression below is the one it was. A job's
-- usual break is only what the app fills in on a new shift. It never reaches back.
-- An app from before this keeps working: it saves shifts without a break, and one
-- that has a break keeps it.
--
--   SH006  the unpaid break is as long as the shift, or longer
--
-- This is not a break period (break_periods), which is a stretch of weeks with
-- another weekly limit.

alter table public.shifts
  add column unpaid_break_minutes smallint not null default 0
    constraint shifts_unpaid_break_choice check (unpaid_break_minutes in (0, 15, 30, 45, 60));
alter table public.jobs
  add column usual_unpaid_break_minutes smallint not null default 0
    constraint jobs_usual_unpaid_break_choice check (usual_unpaid_break_minutes in (0, 15, 30, 45, 60));

comment on column public.shifts.unpaid_break_minutes is
  'Unpaid break inside the shift, taken off its hours and pay. It counts as the middle of the shift (paid_minutes_within).';
comment on column public.jobs.usual_unpaid_break_minutes is
  'The unpaid break the app fills in on a new shift of this job. Saved shifts keep their own.';

-- The paid minutes of a shift inside [p_from, p_to), rounded once per shift.
create function public.paid_minutes_within(p_starts_at timestamptz, p_ends_at timestamptz, p_break_minutes integer, p_from timestamptz, p_to timestamptz)
returns integer
language plpgsql stable set search_path = '' as $$
declare
  first constant timestamptz := greatest(p_starts_at, p_from);
  last constant timestamptz := least(p_ends_at, p_to);
  break_starts_at timestamptz;
  unpaid numeric := 0;
begin
  if last <= first then
    return 0;
  end if;
  if p_break_minutes > 0 then
    break_starts_at := p_starts_at + floor((floor(extract(epoch from p_ends_at - p_starts_at) / 60) - p_break_minutes) / 2) * interval '1 minute';
    unpaid := greatest(0, extract(epoch from least(last, break_starts_at + p_break_minutes * interval '1 minute') - greatest(first, break_starts_at)));
  end if;
  return round((extract(epoch from last - first) - unpaid) / 60)::integer;
end;
$$;
comment on function public.paid_minutes_within(timestamptz, timestamptz, integer, timestamptz, timestamptz) is
  'A shift''s minutes inside a stretch of time without its unpaid break. Mirrors paidMinutesWithin in src/lib/time.ts.';
-- The limit trigger and change_break_period run as the person who is signed in.
revoke execute on function public.paid_minutes_within(timestamptz, timestamptz, integer, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.paid_minutes_within(timestamptz, timestamptz, integer, timestamptz, timestamptz) to authenticated, service_role;

-- What a shift is worth: the definition of 20260904143000, on paid time.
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
begin
  if tg_op = 'UPDATE' and new.job_id = old.job_id then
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

-- The weekly limits: the definition of 20261223200000, on paid time, and SH006.
create or replace function public.enforce_shift_weekly_limits()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  user_time_zone text;
  user_week_starts_on integer;
  default_global_limit integer;
  global_limit integer;
  job_limit integer;
  week_start_date date;
  week_start_at timestamptz;
  week_end_at timestamptz;
  candidate_minutes integer;
  existing_global_minutes integer;
  existing_job_minutes integer;
  own_minutes integer;
  own_job_minutes integer;
begin
  if new.ends_at <= new.starts_at or new.ends_at - new.starts_at > interval '24 hours' then
    raise exception 'A shift must be longer than zero and no more than 24 hours.' using errcode = 'SH003';
  end if;
  if new.unpaid_break_minutes > 0 and new.ends_at - new.starts_at <= make_interval(mins => new.unpaid_break_minutes) then
    raise exception 'The unpaid break must be shorter than the shift.' using errcode = 'SH006';
  end if;

  select time_zone, week_starts_on, global_weekly_limit_minutes
    into user_time_zone, user_week_starts_on, default_global_limit
    from public.profiles
    where id = new.user_id;

  if user_time_zone is null then
    raise exception 'User profile not found.';
  end if;

  select weekly_limit_minutes
    into job_limit
    from public.jobs
    where id = new.job_id
      and user_id = new.user_id;

  if not found then
    raise exception 'A shift must belong to one of your jobs.' using errcode = 'SH004';
  end if;

  -- Serialize competing writes for this user so two individually valid shifts
  -- cannot race past a weekly cap.
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));

  week_start_date := (new.starts_at at time zone user_time_zone)::date
    - ((extract(dow from (new.starts_at at time zone user_time_zone))::integer - user_week_starts_on + 7) % 7);

  while (week_start_date::timestamp at time zone user_time_zone) < new.ends_at loop
    week_start_at := week_start_date::timestamp at time zone user_time_zone;
    week_end_at := (week_start_date + 7)::timestamp at time zone user_time_zone;
    candidate_minutes := public.paid_minutes_within(new.starts_at, new.ends_at, new.unpaid_break_minutes, week_start_at, week_end_at);

    if candidate_minutes > 0 then
      -- What this shift already holds in the week. An edit that adds nothing to
      -- it cannot be what takes the week over, so it is never refused.
      own_minutes := 0;
      own_job_minutes := 0;
      if tg_op = 'UPDATE' then
        if old.user_id = new.user_id then
          own_minutes := public.paid_minutes_within(old.starts_at, old.ends_at, old.unpaid_break_minutes, week_start_at, week_end_at);
          if old.job_id = new.job_id then own_job_minutes := own_minutes; end if;
        end if;
      end if;

      select coalesce((
        select weekly_limit_minutes
        from public.break_periods
        where user_id = new.user_id
          and daterange(start_date, end_date, '[]') @> week_start_date
      ), default_global_limit) into global_limit;

      select coalesce(sum(public.paid_minutes_within(shifts.starts_at, shifts.ends_at, shifts.unpaid_break_minutes, week_start_at, week_end_at)), 0)
        into existing_global_minutes
        from public.shifts
        where user_id = new.user_id
          and id is distinct from new.id
          and starts_at < week_end_at
          and ends_at > week_start_at;

      if global_limit is not null and candidate_minutes > own_minutes
         and existing_global_minutes + candidate_minutes > global_limit then
        raise exception 'This shift exceeds your global weekly limit.' using errcode = 'SH001';
      end if;

      select coalesce(sum(public.paid_minutes_within(shifts.starts_at, shifts.ends_at, shifts.unpaid_break_minutes, week_start_at, week_end_at)), 0)
        into existing_job_minutes
        from public.shifts
        where user_id = new.user_id
          and job_id = new.job_id
          and id is distinct from new.id
          and starts_at < week_end_at
          and ends_at > week_start_at;

      if job_limit is not null and candidate_minutes > own_job_minutes
         and existing_job_minutes + candidate_minutes > job_limit then
        raise exception 'This shift exceeds the job weekly limit.' using errcode = 'SH002';
      end if;
    end if;

    week_start_date := week_start_date + 7;
  end loop;

  return new;
end;
$$;

-- A changed break counts too: taking one off adds minutes to the week.
drop trigger shifts_enforce_weekly_limits on public.shifts;
create trigger shifts_enforce_weekly_limits
before insert or update of user_id, job_id, starts_at, ends_at, unpaid_break_minutes on public.shifts
for each row execute procedure public.enforce_shift_weekly_limits();

-- The weeks a break period would put over its limit: the definition of
-- 20261223120000, on paid time.
create or replace function public.change_break_period(
  p_id uuid,
  p_start_date date default null,
  p_end_date date default null,
  p_weekly_limit_minutes integer default null,
  p_label text default null,
  p_confirmation text default null,
  p_new_id uuid default null
)
returns table(confirmation text, weeks jsonb)
language plpgsql security invoker set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  time_zone_name text;
  first_day integer;
  default_cap integer;
  target uuid := p_id;
  period public.break_periods%rowtype;
  affected jsonb := '[]'::jsonb;
  current_confirmation text;
begin
  if actor is null
    or not public.is_account_enabled()
    or not public.has_current_legal_acceptance() then
    raise exception 'The workspace is unavailable.' using errcode = '42501';
  end if;

  select p.time_zone, p.week_starts_on, p.global_weekly_limit_minutes
    into strict time_zone_name, first_day, default_cap
    from public.profiles p where p.id = actor for share;
  perform pg_advisory_xact_lock(hashtext(actor::text));
  -- No id is a new period: every week it covers has the default cap until now.
  if target is null and p_new_id is not null then
    select b.id into target from public.break_periods b
      where b.id = p_new_id and b.user_id = actor;
  end if;
  if target is not null then
    select b.* into strict period from public.break_periods b
      where b.id = target and b.user_id = actor for update;
  end if;

  if p_start_date is null then
    if p_id is null or p_end_date is not null or p_weekly_limit_minutes is not null or p_label is not null then
      raise exception 'Invalid break period change.' using errcode = '22023';
    end if;
  else
    if p_end_date is null or p_weekly_limit_minutes is null
      or p_start_date < date '0001-01-01' or p_end_date > date '9999-12-31'
      or p_start_date > p_end_date or p_weekly_limit_minutes not between 1 and 10080
      or (p_label is not null and char_length(btrim(p_label)) not between 1 and 100) then
      raise exception 'Invalid break period change.' using errcode = '22023';
    end if;
    if exists (
      select 1 from public.break_periods b
      where b.user_id = actor and b.id is distinct from target
        and daterange(b.start_date, b.end_date, '[]') && daterange(p_start_date, p_end_date, '[]')
    ) then
      raise exception 'Break periods overlap.' using errcode = '23P01';
    end if;
  end if;

  if (p_start_date, p_end_date, p_weekly_limit_minutes)
       is distinct from (period.start_date, period.end_date, period.weekly_limit_minutes) then
    -- The same local week and per-shift rounding as enforce_shift_weekly_limits
    -- and limit-check.ts. Include every shift, even an archived job's shift.
    -- Drive the calculation from existing shifts so empty weeks cost nothing.
    with spans as (
      select s.starts_at, s.ends_at, s.unpaid_break_minutes,
        (s.starts_at at time zone time_zone_name)::date
          - ((extract(dow from (s.starts_at at time zone time_zone_name))::integer - first_day + 7) % 7) as first_week
      from public.shifts s
      where s.user_id = actor
        and s.starts_at >= (least(period.start_date, p_start_date)::timestamp at time zone time_zone_name) - interval '24 hours'
        and s.starts_at < ((greatest(period.end_date, p_end_date) + 7)::timestamp at time zone time_zone_name)
    ), candidates as (
      -- Check both sides. At a repeated midnight, the earlier instant can
      -- have the new local date while still belonging to the preceding week.
      select w.week_start, s.starts_at, s.ends_at, s.unpaid_break_minutes,
        greatest(s.starts_at, w.week_start::timestamp at time zone time_zone_name) as clipped_start,
        least(s.ends_at, (w.week_start + 7)::timestamp at time zone time_zone_name) as clipped_end,
        case when w.week_start between period.start_date and period.end_date
          then period.weekly_limit_minutes else default_cap end as old_cap,
        case when w.week_start between p_start_date and p_end_date
          then p_weekly_limit_minutes else default_cap end as new_cap
      from spans s
      cross join lateral (values (s.first_week - 7), (s.first_week), (s.first_week + 7)) w(week_start)
    ), totals as (
      select week_start, new_cap as cap_minutes,
        sum(public.paid_minutes_within(starts_at, ends_at, unpaid_break_minutes, clipped_start, clipped_end)) as scheduled_minutes
      from candidates
      where clipped_start < clipped_end and new_cap is not null and new_cap is distinct from old_cap
      group by week_start, new_cap
    )
    select coalesce(jsonb_agg(to_jsonb(t) order by t.week_start), '[]'::jsonb)
      into affected from totals t where t.scheduled_minutes > t.cap_minutes;
  end if;

  if affected <> '[]'::jsonb then
    -- Bind the acknowledgement to the period, proposed values and the exact
    -- impact shown. If a shift or setting changes the impact, show it again.
    current_confirmation := encode(sha256(convert_to(jsonb_build_array(
      target, period.updated_at, p_start_date, p_end_date, p_weekly_limit_minutes, p_label,
      time_zone_name, first_day, affected
    )::text, 'UTF8')), 'hex');
    if p_confirmation is distinct from current_confirmation then
      return query select current_confirmation, affected;
      return;
    end if;
  end if;

  if p_start_date is null then
    delete from public.break_periods b where b.id = p_id and b.user_id = actor;
  elsif target is null then
    insert into public.break_periods (id, user_id, start_date, end_date, weekly_limit_minutes, label)
      values (coalesce(p_new_id, gen_random_uuid()), actor, p_start_date, p_end_date, p_weekly_limit_minutes, p_label);
  else
    update public.break_periods b
      set start_date = p_start_date, end_date = p_end_date, weekly_limit_minutes = p_weekly_limit_minutes, label = p_label
      where b.id = target and b.user_id = actor;
  end if;
  return query select null::text, '[]'::jsonb;
end;
$$;

-- Hours and pay per month: the definition of 20261223140000, on paid time.
create or replace function public.shift_month_totals(p_time_zone text, p_now timestamptz)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  with worked as (
    select s.job_id, j.name, j.color, s.hourly_rate_cents::bigint as rate, s.tax_rate_basis_points::bigint as tax_rate,
           s.deductions_snapshot as deductions,
           -- The app reads times to the millisecond.
           date_trunc('milliseconds', s.starts_at) as starts_at,
           least(date_trunc('milliseconds', s.ends_at), p_now) as ends_at,
           (s.starts_at at time zone p_time_zone)::date as first_day,
           -- The unpaid break in the middle of the whole shift, as in paid_minutes_within.
           s.unpaid_break_minutes as break_minutes,
           date_trunc('milliseconds', s.starts_at) + floor((floor(extract(epoch from date_trunc('milliseconds', s.ends_at) - date_trunc('milliseconds', s.starts_at)) / 60) - s.unpaid_break_minutes) / 2) * interval '1 minute' as break_starts_at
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
           floor((extract(epoch from least(w.ends_at, next_day.starts_at) - greatest(w.starts_at, d.starts_at))
             - case when w.break_minutes = 0 then 0 else greatest(0, extract(epoch from
                 least(w.ends_at, next_day.starts_at, w.break_starts_at + w.break_minutes * interval '1 minute')
                 - greatest(w.starts_at, d.starts_at, w.break_starts_at))) end) / 60 + 0.5)::bigint as minutes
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

-- The export lists columns by name: the definition of 20261223150000 with the two
-- new columns.
create or replace function public.export_account_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := (select auth.uid()); result jsonb;
begin
  if actor is null or not exists(select 1 from public.profiles where id = actor) then raise exception 'Sign in to export your account.'; end if;

  -- One statement, so two parallel requests cannot both take the last export.
  -- A new minute starts a fresh window; the same transaction is not counted
  -- twice. SQLSTATE PT429 makes PostgREST answer HTTP 429.
  insert into public.account_export_claims as claim (user_id, window_started_at, used, last_xact)
  values (actor, now(), 1, pg_current_xact_id())
  on conflict (user_id) do update set
    used = case
      when claim.last_xact = excluded.last_xact then claim.used
      when claim.window_started_at <= now() - interval '1 minute' then 1
      else claim.used + 1 end,
    window_started_at = case
      when claim.last_xact <> excluded.last_xact and claim.window_started_at <= now() - interval '1 minute' then now()
      else claim.window_started_at end,
    last_xact = excluded.last_xact
  where claim.last_xact = excluded.last_xact
     or claim.window_started_at <= now() - interval '1 minute'
     or claim.used < 3;
  if not found then
    raise exception 'Too many downloads. Wait a minute and try again.' using errcode = 'PT429';
  end if;

  select jsonb_build_object(
    'schemaVersion', 1, 'exportedAt', now(),
    'profile', (select to_jsonb(p) from (select id,email,display_name,role,time_zone,week_starts_on,date_format,time_format,hours_format,dashboard_cards,dashboard_options,global_weekly_limit_minutes,disabled_at,deletion_pending_at,created_at,updated_at from public.profiles where id = actor) p),
    'jobs', coalesce((select jsonb_agg(to_jsonb(j) order by j.id) from (select id,user_id,name,color,weekly_limit_minutes,hourly_rate_cents,tax_rate_basis_points,archived_at,google_keyword,google_color,google_calendar_id,google_whole_calendar,google_sync,google_sync_ignored,pay_schedule,pay_interval_weeks,pay_anchor_date,pay_month_day,payday_offset_days,usual_unpaid_break_minutes,created_at,updated_at from public.jobs where user_id = actor) j),'[]'::jsonb),
    'deductions', coalesce((select jsonb_agg(to_jsonb(d) order by d.id) from (select d.id,d.job_id,d.name,d.rate_basis_points,d.created_at,d.updated_at from public.job_deductions d join public.jobs j on j.id = d.job_id where j.user_id = actor) d),'[]'::jsonb),
    'shifts', coalesce((select jsonb_agg(to_jsonb(s) order by s.id) from (select id,user_id,job_id,starts_at,ends_at,unpaid_break_minutes,notes,hourly_rate_cents,tax_rate_basis_points,deductions_snapshot,gross_cents,tax_cents,deduction_cents,net_cents,google_calendar_id,google_event_id,google_adopted,google_former_event_id,google_made,created_at,updated_at from public.shifts where user_id = actor) s),'[]'::jsonb),
    'shiftTimer', (select to_jsonb(t) from (select job_id,started_at,shift_id from public.shift_timers where user_id = actor) t),
    'breakPeriods', coalesce((select jsonb_agg(to_jsonb(b) order by b.start_date) from (select id,user_id,start_date,end_date,weekly_limit_minutes,label,created_at,updated_at from public.break_periods where user_id = actor) b),'[]'::jsonb),
    'profilePhoto', (select to_jsonb(f) from (select content_type, encode(image, 'base64') as image_base64, updated_at from public.profile_photos where user_id = actor) f),
    'weekNotes', coalesce((select jsonb_agg(to_jsonb(n) order by n.week_start) from (select id,user_id,week_start,body,created_at,updated_at from public.week_notes where user_id = actor) n),'[]'::jsonb),
    'agreements', coalesce((select jsonb_agg(to_jsonb(a) order by a.accepted_at) from (select version,accepted_at from public.legal_acceptances where user_id = actor) a),'[]'::jsonb),
    'calendarSettings', (select to_jsonb(c) from (select google_email,scopes,selected_calendar_ids,status,created_at,updated_at from public.google_calendar_connections where user_id = actor) c),
    'gameMemberships', coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from (select id,room_id,display_name,joined_at,last_seen_at from public.game_room_players where user_id = actor) m),'[]'::jsonb),
    'gameParticipation', coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from (select id,round_id,turn_order,eliminated_at from public.game_round_players where user_id = actor) p),'[]'::jsonb),
    'gameClues', coalesce((select jsonb_agg(to_jsonb(c) order by c.id) from (select id,round_id,pass_no,clue,created_at from public.game_clues where user_id = actor) c),'[]'::jsonb),
    'gameVotes', coalesce((select jsonb_agg(to_jsonb(v) order by v.id) from (select id,round_id,target_id,created_at from public.game_votes where voter_id = actor) v),'[]'::jsonb),
    'hostedRooms', coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from (select id,status,decoy_mode,category_hint,imposter_final_guess,imposter_count,clue_passes,max_players,category_filter,imposter_hint,hide_roles,ban_repeat_clues,discussion_phase,word_difficulty,created_at,updated_at,ended_at from public.game_rooms where host_id = actor) r),'[]'::jsonb),
    'gameFinalGuesses', coalesce((select jsonb_agg(to_jsonb(g) order by g.id) from (select id,final_guess,ended_at from public.game_rounds where caught_user_id = actor and final_guess is not null) g),'[]'::jsonb),
    'supportNotes', coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at) from (select id,body,created_at from public.admin_user_notes where user_id = actor) s),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;
