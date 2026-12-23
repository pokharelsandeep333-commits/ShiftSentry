-- A week that is already over its cap can be put right.
--
-- A week gets there in ordinary ways: a lower limit in Settings, a break period,
-- another first day of the week. The trigger then judged every edit in it like a
-- new shift, so adding a note, shortening a shift and clocking out early were all
-- refused, and the way out was to raise the limit or delete a shift.
--
--
-- 1. An edit is refused only when it adds minutes to a week that is over.
--
-- The rule is per week and per cap. A shift moved into a week adds its minutes
-- to that week; a shift moved to another job adds them to that job. A new shift
-- adds everything it has, so nothing changes for one. The messages stay word for
-- word, because the app recognises them. src/lib/limit-check.ts is the mirror.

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
    raise exception 'A shift must be longer than zero and no more than 24 hours.';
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
    raise exception 'A shift must belong to one of your jobs.';
  end if;

  -- Serialize competing writes for this user so two individually valid shifts
  -- cannot race past a weekly cap.
  perform pg_advisory_xact_lock(hashtext(new.user_id::text));

  week_start_date := (new.starts_at at time zone user_time_zone)::date
    - ((extract(dow from (new.starts_at at time zone user_time_zone))::integer - user_week_starts_on + 7) % 7);

  while (week_start_date::timestamp at time zone user_time_zone) < new.ends_at loop
    week_start_at := week_start_date::timestamp at time zone user_time_zone;
    week_end_at := (week_start_date + 7)::timestamp at time zone user_time_zone;
    candidate_minutes := round(extract(epoch from least(new.ends_at, week_end_at) - greatest(new.starts_at, week_start_at)) / 60)::integer;

    if candidate_minutes > 0 then
      -- What this shift already holds in the week. An edit that adds nothing to
      -- it cannot be what takes the week over, so it is never refused.
      own_minutes := 0;
      own_job_minutes := 0;
      if tg_op = 'UPDATE' then
        if old.user_id = new.user_id then
          own_minutes := greatest(0, round(extract(epoch from least(old.ends_at, week_end_at) - greatest(old.starts_at, week_start_at)) / 60)::integer);
          if old.job_id = new.job_id then own_job_minutes := own_minutes; end if;
        end if;
      end if;

      select coalesce((
        select weekly_limit_minutes
        from public.break_periods
        where user_id = new.user_id
          and daterange(start_date, end_date, '[]') @> week_start_date
      ), default_global_limit) into global_limit;

      select coalesce(sum(round(extract(epoch from least(shifts.ends_at, week_end_at) - greatest(shifts.starts_at, week_start_at)) / 60)::integer), 0)
        into existing_global_minutes
        from public.shifts
        where user_id = new.user_id
          and id is distinct from new.id
          and starts_at < week_end_at
          and ends_at > week_start_at;

      if global_limit is not null and candidate_minutes > own_minutes
         and existing_global_minutes + candidate_minutes > global_limit then
        raise exception 'This shift exceeds your global weekly limit.';
      end if;

      select coalesce(sum(round(extract(epoch from least(shifts.ends_at, week_end_at) - greatest(shifts.starts_at, week_start_at)) / 60)::integer), 0)
        into existing_job_minutes
        from public.shifts
        where user_id = new.user_id
          and job_id = new.job_id
          and id is distinct from new.id
          and starts_at < week_end_at
          and ends_at > week_start_at;

      if job_limit is not null and candidate_minutes > own_job_minutes
         and existing_job_minutes + candidate_minutes > job_limit then
        raise exception 'This shift exceeds the job weekly limit.';
      end if;
    end if;

    week_start_date := week_start_date + 7;
  end loop;

  return new;
end;
$$;


-- 2. change_break_period also adds a period (no p_id).
--
-- It already previewed an edit or a deletion and applied it in the transaction of
-- the last check. Adding went straight to the table, so a new, lower cap landed on
-- weeks that were already planned past it without a word. Calls that send p_id
-- behave as before.
--
-- p_new_id is the id the new period gets. A form whose answer was lost sends the
-- same one again, and then the period it already added takes the values sent now.
--
-- Replaced rather than overloaded, so calls without p_new_id reach it too.

drop function public.change_break_period(uuid, date, date, integer, text, text);
create function public.change_break_period(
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
      select s.starts_at, s.ends_at,
        (s.starts_at at time zone time_zone_name)::date
          - ((extract(dow from (s.starts_at at time zone time_zone_name))::integer - first_day + 7) % 7) as first_week
      from public.shifts s
      where s.user_id = actor
        and s.starts_at >= (least(period.start_date, p_start_date)::timestamp at time zone time_zone_name) - interval '24 hours'
        and s.starts_at < ((greatest(period.end_date, p_end_date) + 7)::timestamp at time zone time_zone_name)
    ), candidates as (
      -- Check both sides. At a repeated midnight, the earlier instant can
      -- have the new local date while still belonging to the preceding week.
      select w.week_start,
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
        sum(round(extract(epoch from clipped_end - clipped_start) / 60)::integer) as scheduled_minutes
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

revoke execute on function public.change_break_period(uuid, date, date, integer, text, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.change_break_period(uuid, date, date, integer, text, text, uuid) to authenticated;
