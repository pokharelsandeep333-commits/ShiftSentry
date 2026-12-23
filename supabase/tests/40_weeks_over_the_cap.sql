\set ON_ERROR_STOP on
begin;

-- A week that is already over its cap can be put right (20261223120000). An
-- edit is refused only when it adds minutes to a week that is over, for the cap
-- it goes past. src/lib/limit-check.test.ts plays the same edits in TypeScript.
grant usage on schema auth to authenticated;
insert into auth.users(id,email) values ('40000000-0000-4000-8000-000000000001','over-cap@example.com');
insert into public.legal_acceptances(user_id,version) values ('40000000-0000-4000-8000-000000000001','2026-12-13.1');
update public.profiles set time_zone = 'America/Chicago', week_starts_on = 0, global_weekly_limit_minutes = null
  where id = '40000000-0000-4000-8000-000000000001';

-- Runs one statement and says how it ended: 'saved', or the refusal's own words.
create function pg_temp.attempt(statement text) returns text language plpgsql as $$
begin
  execute statement;
  return 'saved';
exception when raise_exception then
  return sqlerrm;
end;
$$;

create function pg_temp.expect(label text, statement text, wanted text) returns void language plpgsql as $$
declare
  got text := pg_temp.attempt(statement);
begin
  if got <> wanted then raise exception '%: expected "%", got "%"', label, wanted, got; end if;
end;
$$;

do $$
declare
  owner_id constant uuid := '40000000-0000-4000-8000-000000000001';
  over_global constant text := 'This shift exceeds your global weekly limit.';
  over_job constant text := 'This shift exceeds the job weekly limit.';
  desk constant uuid := '40000000-0000-4000-8000-0000000000d1';
  shop constant uuid := '40000000-0000-4000-8000-0000000000d2';
  -- The week of Sun Jan 10, 2027: 10 hours at the desk on Monday and Tuesday, 5
  -- in the shop on Wednesday. The week after holds one 5 hour desk shift.
  monday constant uuid := '40000000-0000-4000-8000-0000000000a1';
  tuesday constant uuid := '40000000-0000-4000-8000-0000000000a2';
  wednesday constant uuid := '40000000-0000-4000-8000-0000000000a3';
  next_monday constant uuid := '40000000-0000-4000-8000-0000000000a4';
  before_pay integer;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  insert into public.jobs (id, user_id, name, hourly_rate_cents) values (desk, owner_id, 'Desk', 2000), (shop, owner_id, 'Shop', 1500);
  insert into public.shifts (id, user_id, job_id, starts_at, ends_at) values
    (monday, owner_id, desk, '2027-01-11 15:00+00', '2027-01-12 01:00+00'),
    (tuesday, owner_id, desk, '2027-01-12 15:00+00', '2027-01-13 01:00+00'),
    (wednesday, owner_id, shop, '2027-01-13 15:00+00', '2027-01-13 20:00+00'),
    (next_monday, owner_id, desk, '2027-01-18 15:00+00', '2027-01-18 20:00+00');

  -- 25 hours planned, and now the limit is 20.
  update public.profiles set global_weekly_limit_minutes = 1200 where id = owner_id;
  select net_cents into before_pay from public.shifts where id = monday;

  perform pg_temp.expect('a note, with the times the form sends back',
    format('update public.shifts set notes = %L, job_id = job_id, starts_at = starts_at, ends_at = ends_at where id = %L', 'Ask about Friday', monday), 'saved');
  if (select net_cents from public.shifts where id = monday) <> before_pay then raise exception 'a note changed the pay'; end if;
  perform pg_temp.expect('an hour later, same length',
    format('update public.shifts set starts_at = starts_at + interval ''1 hour'', ends_at = ends_at + interval ''1 hour'' where id = %L', monday), 'saved');
  perform pg_temp.expect('two hours shorter',
    format('update public.shifts set ends_at = ends_at - interval ''2 hours'' where id = %L', tuesday), 'saved');
  perform pg_temp.expect('a minute longer, still over',
    format('update public.shifts set ends_at = ends_at + interval ''1 minute'' where id = %L', tuesday), over_global);
  perform pg_temp.expect('a new shift in that week',
    format('insert into public.shifts (user_id, job_id, starts_at, ends_at) values (%L, %L, ''2027-01-15 15:00+00'', ''2027-01-15 15:01+00'')', owner_id, desk), over_global);
  perform pg_temp.expect('a shift moved into that week',
    format('update public.shifts set starts_at = ''2027-01-15 15:00+00'', ends_at = ''2027-01-15 20:00+00'' where id = %L', next_monday), over_global);
  perform pg_temp.expect('the same hours under another job',
    format('update public.shifts set job_id = %L where id = %L', shop, monday), 'saved');
  perform pg_temp.expect('a shift moved out of that week',
    format('update public.shifts set starts_at = ''2027-01-20 15:00+00'', ends_at = ''2027-01-20 20:00+00'' where id = %L', wednesday), 'saved');

  -- 18 hours are left, so the week is under its limit again and the rule is the old one.
  perform pg_temp.expect('up to the limit exactly',
    format('update public.shifts set ends_at = ends_at + interval ''2 hours'' where id = %L', tuesday), 'saved');
  perform pg_temp.expect('one minute past it',
    format('update public.shifts set ends_at = ends_at + interval ''1 minute'' where id = %L', tuesday), over_global);

  -- A job's own cap: 10 of the desk's hours that week, then a cap of 4.
  update public.profiles set global_weekly_limit_minutes = null where id = owner_id;
  update public.jobs set weekly_limit_minutes = 240 where id = desk;
  perform pg_temp.expect('shorter, still over the job''s cap',
    format('update public.shifts set ends_at = ends_at - interval ''1 hour'' where id = %L', tuesday), 'saved');
  perform pg_temp.expect('longer, over the job''s cap',
    format('update public.shifts set ends_at = ends_at + interval ''1 minute'' where id = %L', tuesday), over_job);
  perform pg_temp.expect('a shift brought to a job that is over its cap adds all its hours to it',
    format('update public.shifts set job_id = %L where id = %L', desk, monday), over_job);

  -- Over midnight between two weeks. Only the week that gains is judged.
  update public.jobs set weekly_limit_minutes = null where id = desk;
  delete from public.shifts where user_id = owner_id;
  insert into public.shifts (id, user_id, job_id, starts_at, ends_at)
    values (monday, owner_id, desk, '2027-01-17 04:00+00', '2027-01-17 08:00+00');
  update public.profiles set global_weekly_limit_minutes = 60 where id = owner_id;
  perform pg_temp.expect('two hours each side, both weeks over: a note',
    format('update public.shifts set starts_at = starts_at, notes = ''x'' where id = %L', monday), 'saved');
  perform pg_temp.expect('an hour earlier: the same length, but more of it in the first week',
    format('update public.shifts set starts_at = starts_at - interval ''1 hour'', ends_at = ends_at - interval ''1 hour'' where id = %L', monday), over_global);
  raise notice 'weeks over a cap: notes, shorter and moved shifts are saved; more minutes, new shifts and shifts moved in are refused';
end;
$$;

-- Adding a break period shows the weeks it would put over, like an edit does.
do $$
declare
  owner_id constant uuid := '40000000-0000-4000-8000-000000000001';
  desk constant uuid := '40000000-0000-4000-8000-0000000000d1';
  new_id constant uuid := '40000000-0000-4000-8000-0000000000e1';
  other_id constant uuid := '40000000-0000-4000-8000-0000000000e2';
  token text;
  affected jsonb;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  delete from public.shifts where user_id = owner_id;
  update public.profiles set global_weekly_limit_minutes = 1200 where id = owner_id;
  insert into public.shifts (user_id, job_id, starts_at, ends_at) values
    (owner_id, desk, '2027-02-08 14:00+00', '2027-02-09 02:00+00'),
    (owner_id, desk, '2027-02-16 14:00+00', '2027-02-16 20:00+00');

  select confirmation, weeks into token, affected from public.change_break_period(null, '2027-02-07', '2027-02-20', 600, 'Reading weeks');
  if token is null or affected is distinct from '[{"week_start":"2027-02-07","scheduled_minutes":720,"cap_minutes":600}]'::jsonb
    then raise exception 'adding a break did not show the week it puts over: %', affected; end if;
  if exists (select 1 from public.break_periods where user_id = owner_id) then raise exception 'a break was added before it was confirmed'; end if;
  -- The confirmation is for exactly these dates and this cap.
  select confirmation into affected from (select to_jsonb(confirmation) as confirmation from public.change_break_period(null, '2027-02-07', '2027-02-20', 500, 'Reading weeks', token)) other;
  if affected is null or exists (select 1 from public.break_periods where user_id = owner_id) then raise exception 'an old confirmation added a different break'; end if;
  select confirmation into token from public.change_break_period(null, '2027-02-07', '2027-02-20', 600, 'Reading weeks', token);
  if token is not null or not exists (select 1 from public.break_periods where user_id = owner_id and weekly_limit_minutes = 600 and label = 'Reading weeks')
    then raise exception 'a confirmed break was not added'; end if;

  -- Nothing over: added at once. Overlapping dates and an empty change are refused.
  select confirmation into token from public.change_break_period(null, '2027-03-07', '2027-03-20', 600);
  if token is not null or (select count(*) from public.break_periods where user_id = owner_id) <> 2 then raise exception 'a break over empty weeks asked for a confirmation'; end if;
  begin
    perform public.change_break_period(null, '2027-02-20', '2027-02-27', 600);
    raise exception 'an overlapping break was added';
  exception when exclusion_violation then null;
  end;
  begin
    perform public.change_break_period(null);
    raise exception 'an empty change was accepted';
  exception when invalid_parameter_value then null;
  end;

  -- A form that lost its answer sends the same new id again: one period, with the values sent last.
  select confirmation into token from public.change_break_period(null, '2027-04-04', '2027-04-10', 900, 'Easter', p_new_id => new_id);
  if token is not null or not exists (select 1 from public.break_periods where id = new_id) then raise exception 'the new period did not get the id it was sent with'; end if;
  perform public.change_break_period(null, '2027-04-04', '2027-04-10', 900, 'Easter', p_new_id => new_id);
  perform public.change_break_period(null, '2027-04-04', '2027-04-17', 600, 'Easter break', p_new_id => new_id);
  if (select count(*) from public.break_periods where user_id = owner_id) <> 3
    or not exists (select 1 from public.break_periods where id = new_id and end_date = '2027-04-17' and weekly_limit_minutes = 600 and label = 'Easter break')
    then raise exception 'sending a new period again did not correct the first one'; end if;
  -- The same when it had to be confirmed, with the confirmation it was added with.
  delete from public.break_periods where user_id = owner_id and label = 'Reading weeks';
  select confirmation into token from public.change_break_period(null, '2027-02-07', '2027-02-20', 600, p_new_id => other_id);
  perform public.change_break_period(null, '2027-02-07', '2027-02-20', 600, p_confirmation => token, p_new_id => other_id);
  select confirmation into token from public.change_break_period(null, '2027-02-07', '2027-02-20', 600, p_confirmation => token, p_new_id => other_id);
  if token is not null or (select count(*) from public.break_periods where id = other_id) <> 1 then raise exception 'a confirmed period could not be sent again'; end if;

  if (select count(*) from public.shifts where user_id = owner_id) <> 2 then raise exception 'adding a break touched the shifts'; end if;
  raise notice 'adding a break: weeks it puts over are shown first, and it is saved only with that confirmation';
end;
$$;

rollback;
