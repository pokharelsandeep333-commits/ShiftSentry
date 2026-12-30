\set ON_ERROR_STOP on
begin;

-- Putting a job's present pay on its planned shifts (20261230030000): only when
-- asked, only shifts that have not started, only from the chosen local day.
grant usage on schema auth to authenticated;
insert into auth.users(id,email) values
  ('50000000-0000-4000-8000-000000000001','raise@example.com'),
  ('50000000-0000-4000-8000-000000000002','someone-else@example.com');
insert into public.legal_acceptances(user_id,version) values
  ('50000000-0000-4000-8000-000000000001','2026-12-13.1'),
  ('50000000-0000-4000-8000-000000000002','2026-12-13.1');

do $$
declare
  me constant uuid := '50000000-0000-4000-8000-000000000001';
  other constant uuid := '50000000-0000-4000-8000-000000000002';
  zone constant text := 'America/Chicago';
  today date := (now() at time zone zone)::date;
  media uuid;
  desk uuid;
  theirs uuid;
  worked uuid;
  running uuid;
  soon uuid;
  late_evening uuid;
  later uuid;
  desk_shift uuid;
  their_shift uuid;
  before_all jsonb;
  after_all jsonb;
  row public.shifts%rowtype;
  changed integer;
begin
  -- Someone else, with a planned shift of their own.
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', other::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', other, 'role', 'authenticated')::text, true);
  insert into public.jobs (user_id, name, hourly_rate_cents) values (other, 'Theirs', 1000) returning id into theirs;
  insert into public.shifts (user_id, job_id, starts_at, ends_at) values (other, theirs, now() + interval '3 days', now() + interval '3 days 4 hours') returning id into their_shift;
  update public.jobs set hourly_rate_cents = 2000 where id = theirs;

  perform set_config('request.jwt.claim.sub', me::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', me, 'role', 'authenticated')::text, true);
  update public.profiles set time_zone = zone, week_starts_on = 0, global_weekly_limit_minutes = null where id = me;
  insert into public.jobs (user_id, name, hourly_rate_cents, tax_rate_basis_points) values (me, 'Multimedia', 1700, 1000) returning id into media;
  insert into public.jobs (user_id, name, hourly_rate_cents) values (me, 'Desk', 1500) returning id into desk;
  insert into public.job_deductions (job_id, name, rate_basis_points) values (media, 'Retirement', 300);

  insert into public.shifts (user_id, job_id, starts_at, ends_at) values (me, media, now() - interval '2 days', now() - interval '2 days' + interval '4 hours') returning id into worked;
  insert into public.shifts (user_id, job_id, starts_at, ends_at) values (me, media, now() - interval '1 hour', now() + interval '3 hours') returning id into running;
  insert into public.shifts (user_id, job_id, starts_at, ends_at, unpaid_break_minutes) values (me, media, now() + interval '4 hours', now() + interval '8 hours 30 minutes', 30) returning id into soon;
  -- 11 PM on day 5 is already day 6 in UTC: the local day has to decide.
  insert into public.shifts (user_id, job_id, starts_at, ends_at) values (me, media, (today + 5 + time '23:00') at time zone zone, (today + 6 + time '03:00') at time zone zone) returning id into late_evening;
  insert into public.shifts (user_id, job_id, starts_at, ends_at, notes) values (me, media, (today + 6 + time '09:00') at time zone zone, (today + 6 + time '13:00') at time zone zone, 'Bring the camera') returning id into later;
  insert into public.shifts (user_id, job_id, starts_at, ends_at) values (me, desk, (today + 7 + time '09:00') at time zone zone, (today + 7 + time '13:00') at time zone zone) returning id into desk_shift;

  if public.use_job_pay_for_planned_shifts(media, today) <> 0 then raise exception 'shifts at the job''s own pay counted as changed'; end if;

  -- A raise by itself moves nothing, and nor does an edit after it.
  select jsonb_agg(to_jsonb(s) order by s.id) into before_all from public.shifts s;
  update public.jobs set hourly_rate_cents = 1850, tax_rate_basis_points = 1200 where id = media;
  insert into public.job_deductions (job_id, name, rate_basis_points) values (media, 'Parking', 100);
  update public.jobs set hourly_rate_cents = 9900 where id = desk;
  select jsonb_agg(to_jsonb(s) order by s.id) into after_all from public.shifts s;
  if after_all is distinct from before_all then raise exception 'a raise changed a saved shift by itself'; end if;
  update public.shifts set notes = 'Edited' where id = soon returning * into row;
  if row.hourly_rate_cents <> 1700 then raise exception 'an edit after a raise repriced a planned shift'; end if;

  -- The weekly limit is full, or was lowered since: pay adds no hours, so it has no say.
  update public.jobs set weekly_limit_minutes = 60 where id = media;

  -- From day 6: not the shift late on day 5.
  select jsonb_agg(to_jsonb(s) order by s.id) into before_all from public.shifts s where s.id <> later;
  changed := public.use_job_pay_for_planned_shifts(media, today + 6);
  if changed <> 1 then raise exception 'from day 6 it changed % shifts', changed; end if;
  select jsonb_agg(to_jsonb(s) order by s.id) into after_all from public.shifts s where s.id <> later;
  if after_all is distinct from before_all then raise exception 'a shift outside the chosen days changed'; end if;
  -- 4 h at 18.50: 74.00, less 12% (8.88), 3% (2.22) and 1% (0.74).
  select * into row from public.shifts where id = later;
  if (row.hourly_rate_cents, row.tax_rate_basis_points, row.gross_cents, row.tax_cents, row.deduction_cents, row.net_cents) is distinct from (1850, 1200, 7400, 888, 296, 6216)
    then raise exception 'the new pay came to % % % %', row.gross_cents, row.tax_cents, row.deduction_cents, row.net_cents; end if;
  if jsonb_array_length(row.deductions_snapshot) <> 2 or row.notes <> 'Bring the camera' then raise exception 'deductions or the note went missing'; end if;

  -- From long ago: the rest that is planned, never what was worked or is under way.
  select jsonb_agg(to_jsonb(s) order by s.id) into before_all from public.shifts s where s.id in (worked, running, desk_shift, later);
  changed := public.use_job_pay_for_planned_shifts(media, date '2020-01-01');
  if changed <> 2 then raise exception 'from long ago it changed % shifts', changed; end if;
  select jsonb_agg(to_jsonb(s) order by s.id) into after_all from public.shifts s where s.id in (worked, running, desk_shift, later);
  if after_all is distinct from before_all then raise exception 'a started shift, another job''s, or one already done changed'; end if;
  select * into row from public.shifts where id = soon;
  if row.gross_cents <> 7400 or row.unpaid_break_minutes <> 30 then raise exception 'the unpaid break was paid: %', row.gross_cents; end if;
  if public.use_job_pay_for_planned_shifts(media, date '2020-01-01') <> 0 then raise exception 'a second time changed something'; end if;

  -- The permission ends with the call, in the same transaction too.
  update public.jobs set hourly_rate_cents = 5000 where id = media;
  update public.shifts set notes = 'Edited again' where id = later returning * into row;
  if row.hourly_rate_cents <> 1850 then raise exception 'an edit after the call repriced a shift'; end if;
  -- Even with the setting on, a shift that has started keeps its pay.
  perform set_config('shiftsentry.use_pay_of_job', media::text, true);
  update public.shifts set notes = 'Worked' where id = worked returning * into row;
  if row.hourly_rate_cents <> 1700 then raise exception 'a worked shift was repriced'; end if;
  update public.shifts set notes = 'Under way' where id = running returning * into row;
  if row.hourly_rate_cents <> 1700 then raise exception 'a shift under way was repriced'; end if;
  perform set_config('shiftsentry.use_pay_of_job', '', true);

  -- Only tax or a deduction changed is other pay too; a new name for one is not.
  perform public.use_job_pay_for_planned_shifts(media, today);
  update public.job_deductions set name = 'Pension' where job_id = media and rate_basis_points = 300;
  if public.use_job_pay_for_planned_shifts(media, today) <> 0 then raise exception 'a renamed deduction counted as other pay'; end if;
  delete from public.job_deductions where job_id = media and rate_basis_points = 100;
  if public.use_job_pay_for_planned_shifts(media, today) <> 3 then raise exception 'a removed deduction was not picked up'; end if;

  begin
    perform public.use_job_pay_for_planned_shifts(theirs, today);
    raise exception 'someone else''s job was accepted';
  exception when no_data_found then null; end;
  update public.jobs set archived_at = now() where id = desk;
  begin
    perform public.use_job_pay_for_planned_shifts(desk, today);
    raise exception 'an archived job was accepted';
  exception when no_data_found then null; end;
  begin
    perform public.use_job_pay_for_planned_shifts(media, null);
    raise exception 'no date was accepted';
  exception when invalid_parameter_value then null; end;

  set local role postgres;
  select * into row from public.shifts where id = their_shift;
  if row.hourly_rate_cents <> 1000 then raise exception 'someone else''s shift changed'; end if;
  if has_function_privilege('anon', 'public.use_job_pay_for_planned_shifts(uuid,date)', 'execute') then raise exception 'signed-out visitors can call it'; end if;
  raise notice 'planned shifts take the job''s pay when asked, and started ones never do';
end;
$$;

rollback;
