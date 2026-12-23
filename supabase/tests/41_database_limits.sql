\set ON_ERROR_STOP on
begin;

-- Limits the database keeps by itself (20261223130000).
grant usage on schema auth to authenticated;
insert into auth.users(id,email) values
  ('41000000-0000-4000-8000-000000000001','limits@example.com'),
  ('41000000-0000-4000-8000-000000000002','limits-other@example.com');
insert into public.legal_acceptances(user_id,version) values
  ('41000000-0000-4000-8000-000000000001','2026-12-13.1'),
  ('41000000-0000-4000-8000-000000000002','2026-12-13.1');
update public.profiles set global_weekly_limit_minutes = null where id = '41000000-0000-4000-8000-000000000001';

-- Fails unless the statement is refused with this SQLSTATE.
create function pg_temp.refused(label text, statement text, code text) returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate <> code then raise exception '%: expected %, got % (%)', label, code, sqlstate, sqlerrm; end if;
    return;
  end;
  raise exception '% was accepted', label;
end;
$$;

-- ---- how many ---------------------------------------------------------------
do $$
declare
  me constant uuid := '41000000-0000-4000-8000-000000000001';
  other constant uuid := '41000000-0000-4000-8000-000000000002';
  job uuid;
  refusal text;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', me::text, true);

  insert into public.jobs (user_id, name) select me, 'Job ' || n from generate_series(1, 100) n;
  begin
    insert into public.jobs (user_id, name) values (me, 'One more');
    raise exception 'a 101st job was accepted';
  exception when check_violation then
    get stacked diagnostics refusal = message_text;
    if refusal <> 'You can keep up to 100 jobs.' then raise exception 'unexpected words: %', refusal; end if;
  end;
  -- At the limit, what is there can still be edited, and removing one makes room.
  update public.jobs set name = 'Renamed' where user_id = me;
  delete from public.jobs where id = (select id from public.jobs where user_id = me limit 1);
  insert into public.jobs (user_id, name) values (me, 'Fits again') returning id into job;

  insert into public.job_deductions (job_id, name, rate_basis_points) select job, 'D' || n, 10 from generate_series(1, 20) n;
  perform pg_temp.refused('a 21st deduction', format('insert into public.job_deductions (job_id, name, rate_basis_points) values (%L, ''x'', 1)', job), '23514');
  -- A deduction keeps its job. Its name and rate can be corrected at the limit too.
  perform pg_temp.refused('a deduction moved to a job', format('update public.job_deductions set job_id = %L where job_id = %L', job, job), '42501');
  update public.job_deductions set name = 'Dental', rate_basis_points = 25 where job_id = job and name = 'D1';
  if not exists (select 1 from public.job_deductions where job_id = job and name = 'Dental' and rate_basis_points = 25) then raise exception 'a deduction could not be corrected'; end if;

  insert into public.week_notes (user_id, week_start, body) select me, date '1950-01-01' + 7 * n, 'x' from generate_series(1, 5000) n;
  perform pg_temp.refused('a 5,001st week note', format('insert into public.week_notes (user_id, week_start, body) values (%L, ''2100-01-03'', ''x'')', me), '23514');
  -- The app saves a note as an upsert, which must keep working for one already there.
  insert into public.week_notes (user_id, week_start, body) values (me, date '1950-01-08', 'changed')
    on conflict (user_id, week_start) do update set body = excluded.body;

  insert into public.break_periods (user_id, start_date, end_date, weekly_limit_minutes)
    select me, date '2000-01-01' + n, date '2000-01-01' + n, 600 from generate_series(1, 500) n;
  perform pg_temp.refused('a 501st break period', format('insert into public.break_periods (user_id, start_date, end_date, weekly_limit_minutes) values (%L, ''2040-01-01'', ''2040-01-01'', 600)', me), '23514');

  -- Everyone has a count of their own.
  perform set_config('request.jwt.claim.sub', other::text, true);
  insert into public.jobs (user_id, name) values (other, 'First');
  raise notice 'row limits: jobs 100, deductions 20 a job, week notes 5,000, break periods 500; edits and upserts at the limit still work';
end;
$$;

-- 20,000 shifts through every trigger take a while, so the rows below the limit
-- go in with the triggers off, and the ones at it with them on.
set local role postgres;
set local session_replication_role = replica;
insert into public.shifts (user_id, job_id, starts_at, ends_at)
  select '41000000-0000-4000-8000-000000000001', (select id from public.jobs where user_id = '41000000-0000-4000-8000-000000000001' limit 1),
         timestamptz '2000-01-03 10:00+00' + n * interval '6 hours', timestamptz '2000-01-03 11:00+00' + n * interval '6 hours'
  from generate_series(1, 19999) n;
set local session_replication_role = origin;
do $$
declare
  me constant uuid := '41000000-0000-4000-8000-000000000001';
  job uuid;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', me::text, true);
  select id into job from public.jobs where user_id = me limit 1;
  insert into public.shifts (user_id, job_id, starts_at, ends_at) values (me, job, '2030-01-01 10:00+00', '2030-01-01 11:00+00');
  perform pg_temp.refused('a 20,001st shift', format('insert into public.shifts (user_id, job_id, starts_at, ends_at) values (%L, %L, ''2030-01-02 10:00+00'', ''2030-01-02 11:00+00'')', me, job), '23514');
  update public.shifts set notes = 'Still editable', ends_at = ends_at + interval '1 hour' where user_id = me and starts_at = '2030-01-01 10:00+00';
  raise notice 'row limits: 20,000 shifts, and a shift at the limit can still be edited';
end;
$$;

set local role postgres;
-- ---- how long, and which dates and zones ------------------------------------
do $$
declare
  me constant uuid := '41000000-0000-4000-8000-000000000002';
  job uuid;
  zone text;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', me::text, true);
  select id into job from public.jobs where user_id = me;

  update public.profiles set display_name = repeat('n', 100) where id = me;
  perform pg_temp.refused('a 101 character name', format('update public.profiles set display_name = repeat(''n'', 101) where id = %L', me), '23514');
  perform pg_temp.refused('a note padded with spaces', format('insert into public.week_notes (user_id, week_start, body) values (%L, ''2027-01-03'', ''x'' || repeat('' '', 4000))', me), '23514');
  perform pg_temp.refused('a label padded with spaces', format('insert into public.break_periods (user_id, start_date, end_date, weekly_limit_minutes, label) values (%L, ''2027-01-03'', ''2027-01-03'', 60, ''x'' || repeat('' '', 200))', me), '23514');
  perform pg_temp.refused('keywords padded with spaces', format('update public.jobs set google_keyword = ''desk'' || repeat('' '', 400) where id = %L', job), '23514');
  perform pg_temp.refused('a huge ignore list', format('update public.jobs set google_sync_ignored = array[repeat(''e'', 200001)] where id = %L', job), '23514');
  -- 500 events is the most a job keeps, at a length Google really uses.
  update public.jobs set google_sync_ignored = (select array_agg(repeat('c', 70) || ':' || lpad(n::text, 60, 'e')) from generate_series(1, 500) n) where id = job;

  insert into public.google_calendar_connections (user_id, google_email, refresh_token_ciphertext, access_token_ciphertext, scopes, sync_issues)
    select me, 'me@example.com', repeat('r', 3000), repeat('a', 3000), array['calendar.readonly'],
      jsonb_agg(jsonb_build_object('jobName', repeat('é', 80), 'startsAt', now(), 'endsAt', now(), 'reason', repeat('w', 80))) from generate_series(1, 20);
  perform pg_temp.refused('a huge refresh token', 'update public.google_calendar_connections set refresh_token_ciphertext = repeat(''r'', 4001)', '23514');
  perform pg_temp.refused('a huge access token', 'update public.google_calendar_connections set access_token_ciphertext = repeat(''a'', 4001)', '23514');
  perform pg_temp.refused('a huge scope', 'update public.google_calendar_connections set scopes = array[repeat(''s'', 8001)]', '23514');
  perform pg_temp.refused('a huge calendar id', 'update public.google_calendar_connections set selected_calendar_ids = array[repeat(''c'', 32001)]', '23514');
  perform pg_temp.refused('a huge sync note', 'update public.google_calendar_connections set sync_issues = jsonb_build_array(repeat(''w'', 16001))', '23514');

  perform pg_temp.refused('a shift in 1899', format('insert into public.shifts (user_id, job_id, starts_at, ends_at) values (%L, %L, ''1899-12-31 10:00+00'', ''1899-12-31 11:00+00'')', me, job), '23514');
  perform pg_temp.refused('a shift in 2200', format('insert into public.shifts (user_id, job_id, starts_at, ends_at) values (%L, %L, ''2200-01-01 10:00+00'', ''2200-01-01 11:00+00'')', me, job), '23514');
  perform pg_temp.refused('a pay period that starts at infinity', format('update public.jobs set pay_schedule = ''every_n_weeks'', pay_interval_weeks = 1, pay_anchor_date = ''infinity'' where id = %L', job), '23514');
  perform pg_temp.refused('a week note at infinity', format('insert into public.week_notes (user_id, week_start, body) values (%L, ''infinity'', ''x'')', me), '23514');

  foreach zone in array array['Mars/Base', '+05:30', 'posix/America/Chicago', 'Factory', 'CDT', ''] loop
    perform pg_temp.refused('the time zone "' || zone || '"', format('update public.profiles set time_zone = %L where id = %L', zone, me), '23514');
  end loop;
  foreach zone in array array['Asia/Kathmandu', 'Asia/Katmandu', 'America/Argentina/Salta', 'UTC', 'America/Chicago'] loop
    update public.profiles set time_zone = zone where id = me;
  end loop;
  raise notice 'lengths, dates and time zones: values the app sends are saved, the rest refused';
end;
$$;

set local role postgres;
-- A name past the limit is cut at sign-up, never a reason to refuse the account.
insert into auth.users (id, email, raw_user_meta_data) values
  ('41000000-0000-4000-8000-000000000003', 'long-name@example.com', jsonb_build_object('full_name', repeat('n', 300))),
  ('41000000-0000-4000-8000-000000000004', 'no-name@example.com', '{}');
do $$
begin
  if (select char_length(display_name) from public.profiles where id = '41000000-0000-4000-8000-000000000003') is distinct from 100
    then raise exception 'a long sign-up name was not cut to 100'; end if;
  if (select count(*) from public.profiles where id = '41000000-0000-4000-8000-000000000004' and display_name is null) <> 1
    then raise exception 'a sign-up without a name failed'; end if;
end;
$$;

-- ---- created_at, and table rights -------------------------------------------
do $$
declare
  me constant uuid := '41000000-0000-4000-8000-000000000002';
  job uuid;
  shift public.shifts%rowtype;
  joined timestamptz;
  t text;
  privilege text;
  held text;
  wanted text;
begin
  select created_at into joined from public.profiles where id = me;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', me::text, true);
  update public.profiles set created_at = '2001-01-01' where id = me;
  insert into public.jobs (user_id, name, created_at) values (me, 'Dated', '2001-01-01') returning id into job;
  insert into public.shifts (user_id, job_id, starts_at, ends_at, created_at) values (me, job, '2027-01-04 10:00+00', '2027-01-04 11:00+00', '2001-01-01') returning * into shift;
  if shift.created_at <> now() then raise exception 'a caller chose when a shift was made'; end if;
  update public.shifts set created_at = '2001-01-01', notes = 'x' where id = shift.id returning * into shift;
  if shift.created_at <> now() or shift.notes <> 'x' then raise exception 'a caller changed when a shift was made'; end if;
  if (select created_at from public.jobs where id = job) <> now() then raise exception 'a caller chose when a job was made'; end if;
  if (select created_at from public.profiles where id = me) <> joined then raise exception 'a caller changed when they joined'; end if;

  set local role postgres;
  foreach t in array array['profiles', 'jobs', 'shifts', 'job_deductions', 'audit_events'] loop
    held := '';
    foreach privilege in array array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger', 'maintain'] loop
      if has_table_privilege('anon', 'public.' || t, privilege) then raise exception 'signed-out visitors hold % on %', privilege, t; end if;
      if has_table_privilege('authenticated', 'public.' || t, privilege) then held := held || ' ' || privilege; end if;
    end loop;
    wanted := case t when 'profiles' then ' select update' when 'job_deductions' then ' select insert delete' when 'audit_events' then ' select' else ' select insert update delete' end;
    if held <> wanted then raise exception 'signed-in users hold% on %', held, t; end if;
  end loop;
  if not has_table_privilege('anon', 'public.legal_versions', 'select') then raise exception 'signed-out visitors can no longer read the terms'; end if;
  raise notice 'created_at is the database''s; signed-out visitors hold no right on the five oldest tables';
end;
$$;

rollback;
