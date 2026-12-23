-- Each rule for shifts, pay and row counts refuses under a code of its own.
--
--   SH001  over the overall weekly limit (or the break period's)
--   SH002  over the job's weekly limit
--   SH003  no time at all, or more than 24 hours
--   SH004  not one of the user's own jobs
--   SH005  tax and deductions together over 100%
--   SH010  at the most rows an account can keep; the message is for the user
--
-- An overlap (23P01) and a shift logged twice (23505) have Postgres's own codes.
-- The app goes by the code: src/lib/refusal.ts. The rules and the words are the
-- ones they were, because an app from before this still goes by the words, and one
-- runs for a moment in every release and after a roll back. No row is touched.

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
        raise exception 'This shift exceeds your global weekly limit.' using errcode = 'SH001';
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
        raise exception 'This shift exceeds the job weekly limit.' using errcode = 'SH002';
      end if;
    end if;

    week_start_date := week_start_date + 7;
  end loop;

  return new;
end;
$$;


create or replace function public.enforce_job_compensation_rate()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  job_tax_rate integer;
  deduction_rate integer;
begin
  -- Two branches rather than one lock above them: the trigger fires on two
  -- tables, and a reference to new.job_id fails outright on a jobs row.
  if tg_table_name = 'jobs' then
    perform pg_advisory_xact_lock(hashtext('job_compensation:' || new.id::text));

    select coalesce(sum(rate_basis_points), 0)
      into deduction_rate
      from public.job_deductions
      where job_id = new.id;

    if new.tax_rate_basis_points + deduction_rate > 10000 then
      raise exception 'Tax and deductions together cannot exceed 100%%.' using errcode = 'SH005';
    end if;
  else
    perform pg_advisory_xact_lock(hashtext('job_compensation:' || new.job_id::text));

    select tax_rate_basis_points
      into job_tax_rate
      from public.jobs
      where id = new.job_id;

    if job_tax_rate is null then
      raise exception 'Job not found.';
    end if;

    select coalesce(sum(rate_basis_points), 0)
      into deduction_rate
      from public.job_deductions
      where job_id = new.job_id
        and id is distinct from new.id;

    if job_tax_rate + deduction_rate + new.rate_basis_points > 10000 then
      raise exception 'Tax and deductions together cannot exceed 100%%.' using errcode = 'SH005';
    end if;
  end if;

  return new;
end;
$$;


create or replace function public.enforce_row_limit() returns trigger
language plpgsql set search_path = '' as $$
declare
  owner_column constant text := tg_argv[0];
  row_limit constant integer := tg_argv[1]::integer;
  over_limit boolean;
begin
  execute format(
    'select count(pg_advisory_xact_lock(hashtextextended(%L || owner::text, 0)))
       from (select distinct %I as owner from added order by 1) owners',
    'row_limit:' || tg_table_name || ':', owner_column);
  execute format(
    'select exists (select 1 from %I.%I kept where kept.%3$I in (select %3$I from added)
       group by kept.%3$I having count(*) > $1)',
    tg_table_schema, tg_table_name, owner_column) into over_limit using row_limit;
  if over_limit then
    raise exception '%', tg_argv[2] using errcode = 'SH010';
  end if;
  return null;
end;
$$;
