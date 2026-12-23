\set ON_ERROR_STOP on
begin;

-- Unpaid breaks (20261223210000), besides the rules in 46 and the month totals
-- in 42: what an app from before them saves, that a job's usual one never
-- reaches a saved shift, and the other places that count or copy out a shift.
grant usage on schema auth to authenticated;
insert into auth.users(id,email) values ('47000000-0000-4000-8000-000000000001','unpaid-breaks@example.com');
insert into public.legal_acceptances(user_id,version) values ('47000000-0000-4000-8000-000000000001','2026-12-13.1');
insert into auth.sessions(id,user_id) values ('47000000-0000-4000-8000-0000000000e1','47000000-0000-4000-8000-000000000001');

do $$
declare
  me constant uuid := '47000000-0000-4000-8000-000000000001';
  desk uuid;
  plain public.shifts%rowtype;
  later public.shifts%rowtype;
  lunch public.shifts%rowtype;
  minutes integer;
  exported jsonb;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', me::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', me, 'session_id', '47000000-0000-4000-8000-0000000000e1', 'role', 'authenticated')::text, true);
  update public.profiles set time_zone = 'America/Chicago', week_starts_on = 0, global_weekly_limit_minutes = null where id = me;

  -- An app from before this names neither column.
  insert into public.jobs (user_id, name, hourly_rate_cents, tax_rate_basis_points) values (me, 'Desk', 1537, 1050) returning id into desk;
  if (select usual_unpaid_break_minutes from public.jobs where id = desk) <> 0 then raise exception 'a job began with a usual break'; end if;
  insert into public.shifts (user_id, job_id, starts_at, ends_at) values (me, desk, '2027-01-11 15:00+00', '2027-01-11 23:00+00') returning * into plain;
  if plain.unpaid_break_minutes <> 0 or plain.gross_cents <> 12296 then raise exception 'a shift saved without a break: % %', plain.unpaid_break_minutes, plain.gross_cents; end if;

  -- A usual break set later, and even an edit after it, leaves the shift whole.
  update public.jobs set usual_unpaid_break_minutes = 30 where id = desk;
  select * into later from public.shifts where id = plain.id;
  if later is distinct from plain then raise exception 'a job''s usual break changed a saved shift'; end if;
  update public.shifts set notes = 'Edited' where id = plain.id returning * into later;
  if (later.unpaid_break_minutes, later.gross_cents, later.tax_cents, later.deduction_cents, later.net_cents) is distinct from
     (plain.unpaid_break_minutes, plain.gross_cents, plain.tax_cents, plain.deduction_cents, plain.net_cents) then raise exception 'an edit gave a saved shift the usual break'; end if;

  -- Changing only the break reprices the shift, at the pay it was worked at.
  update public.jobs set hourly_rate_cents = 9900 where id = desk;
  update public.shifts set unpaid_break_minutes = 30 where id = plain.id returning * into lunch;
  if lunch.gross_cents <> 11528 or lunch.tax_cents <> 1210 or lunch.net_cents <> 10318 then raise exception 'a 30 minute break: % % %', lunch.gross_cents, lunch.tax_cents, lunch.net_cents; end if;
  -- The older app moves its end without a word about the break: it stays.
  update public.shifts set ends_at = '2027-01-12 00:00+00' where id = plain.id returning * into lunch;
  if lunch.unpaid_break_minutes <> 30 or lunch.gross_cents <> 13065 then raise exception 'an older app''s edit: % %', lunch.unpaid_break_minutes, lunch.gross_cents; end if;
  update public.shifts set unpaid_break_minutes = 0, ends_at = '2027-01-11 23:00+00' where id = plain.id returning * into later;
  if (later.gross_cents, later.net_cents) is distinct from (plain.gross_cents, plain.net_cents) then raise exception 'taking the break off again did not bring the pay back'; end if;

  begin
    update public.shifts set unpaid_break_minutes = 20 where id = plain.id;
    raise exception 'a break of 20 minutes was saved';
  exception when check_violation then null; end;
  begin
    update public.jobs set usual_unpaid_break_minutes = 90 where id = desk;
    raise exception 'a usual break of 90 minutes was saved';
  exception when check_violation then null; end;

  -- A shorter limit for a stretch of weeks asks first about weeks over it, and
  -- counts paid time too: 8 hours less 1 is exactly 7.
  update public.shifts set unpaid_break_minutes = 60 where id = plain.id;
  if (select confirmation from public.change_break_period(null, '2027-01-10', '2027-01-16', 420)) is not null
    then raise exception 'a week exactly at its new limit was asked about'; end if;
  delete from public.break_periods where user_id = me;
  if (select confirmation from public.change_break_period(null, '2027-01-10', '2027-01-16', 419)) is null
    then raise exception 'a week one minute over its new limit was not asked about'; end if;

  -- The parts of a shift add up to the whole, wherever it is cut.
  for minutes in 0..480 loop
    if public.paid_minutes_within('2027-01-11 15:00+00', '2027-01-11 23:00+00', 45, '-infinity', timestamptz '2027-01-11 15:00+00' + minutes * interval '1 minute')
       + public.paid_minutes_within('2027-01-11 15:00+00', '2027-01-11 23:00+00', 45, timestamptz '2027-01-11 15:00+00' + minutes * interval '1 minute', 'infinity') <> 435
      then raise exception 'cut at %, the parts do not add up', minutes; end if;
  end loop;

  exported := public.export_account_data();
  if exported->'shifts'->0->>'unpaid_break_minutes' is distinct from '60' then raise exception 'the export leaves out a shift''s unpaid break'; end if;
  if exported->'jobs'->0->>'usual_unpaid_break_minutes' is distinct from '30' then raise exception 'the export leaves out a job''s usual break'; end if;

  set local role postgres;
  if has_function_privilege('anon', 'public.paid_minutes_within(timestamptz,timestamptz,integer,timestamptz,timestamptz)', 'execute') then raise exception 'signed-out visitors can call paid_minutes_within'; end if;
  raise notice 'unpaid breaks: an older app keeps working, and a usual break never reaches a saved shift';
end;
$$;

rollback;
