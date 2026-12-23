\set ON_ERROR_STOP on
begin;

-- shift_month_totals (20261223140000) against the calculation it took over from.
-- The cases below are the one list for both: src/lib/period-totals.test.ts reads
-- them out of this file and expects the same minutes and cents from
-- bucketWorkedShiftsByMonth. A shift's fourth value is its unpaid break. A job's pair is its minutes and its net cents.
grant usage on schema auth to authenticated;
insert into auth.users(id,email) values
  ('42000000-0000-4000-8000-000000000001','month-totals@example.com'),
  ('42000000-0000-4000-8000-000000000002','month-totals-other@example.com');
insert into public.legal_acceptances(user_id,version) values
  ('42000000-0000-4000-8000-000000000001','2026-12-13.1'),
  ('42000000-0000-4000-8000-000000000002','2026-12-13.1');
update public.profiles set global_weekly_limit_minutes = null where id::text like '42000000%';
create temp table month_cases (cases jsonb) on commit drop;
grant select on month_cases to authenticated;
insert into month_cases values ($cases$
[
  {"name":"one shift, tax and two deductions","timeZone":"America/Chicago","now":"2026-12-01T00:00:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"shifts":[["desk","2026-11-10T15:00:00Z","2026-11-10T19:17:00Z"]],"expected":{"2026-11":{"minutes":257,"gross":6583,"tax":691,"deductions":131,"net":5761,"jobs":{"desk":[257,5761]}}}},
  {"name":"over midnight at the end of a month: each side rounds by itself","timeZone":"America/Chicago","now":"2026-12-01T12:00:00Z","jobs":{"desk":{"rate":1001,"tax":0,"deductions":[]}},"shifts":[["desk","2026-09-01T03:30:00Z","2026-09-01T06:30:00Z"]],"expected":{"2026-08":{"minutes":90,"gross":1502,"tax":0,"deductions":0,"net":1502,"jobs":{"desk":[90,1502]}},"2026-09":{"minutes":90,"gross":1502,"tax":0,"deductions":0,"net":1502,"jobs":{"desk":[90,1502]}}}},
  {"name":"the clocks skip midnight: the new day starts at 1 AM","timeZone":"America/Santiago","now":"2026-12-01T00:00:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"shifts":[["desk","2026-09-06T01:00:00Z","2026-09-06T11:00:00Z"]],"expected":{"2026-09":{"minutes":600,"gross":15370,"tax":1614,"deductions":308,"net":13448,"jobs":{"desk":[600,13448]}}}},
  {"name":"midnight comes twice as a month starts: the day starts at the first","timeZone":"America/Havana","now":"2020-12-01T00:00:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"shifts":[["desk","2020-11-01T00:00:00Z","2020-11-01T08:00:00Z"]],"expected":{"2020-10":{"minutes":240,"gross":6148,"tax":646,"deductions":123,"net":5379,"jobs":{"desk":[240,5379]}},"2020-11":{"minutes":240,"gross":6148,"tax":646,"deductions":123,"net":5379,"jobs":{"desk":[240,5379]}}}},
  {"name":"24 hours over a 23 hour day touch three days","timeZone":"America/New_York","now":"2026-12-01T00:00:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"shifts":[["desk","2026-03-08T04:30:00Z","2026-03-09T04:30:00Z"]],"expected":{"2026-03":{"minutes":1440,"gross":36889,"tax":3874,"deductions":739,"net":32276,"jobs":{"desk":[1440,32276]}}}},
  {"name":"a shift under way counts up to now, a half minute rounded up","timeZone":"Asia/Kathmandu","now":"2026-08-15T11:00:30Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"shifts":[["desk","2026-08-15T09:00:00Z","2026-08-15T14:00:00Z"]],"expected":{"2026-08":{"minutes":121,"gross":3100,"tax":326,"deductions":62,"net":2712,"jobs":{"desk":[121,2712]}}}},
  {"name":"a shift that has not started counts nothing","timeZone":"UTC","now":"2026-08-15T09:00:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"shifts":[["desk","2026-08-15T09:00:00Z","2026-08-15T14:00:00Z"],["desk","2026-08-16T09:00:00Z","2026-08-16T14:00:00Z"]],"expected":{}},
  {"name":"an archived job is left out","timeZone":"UTC","now":"2026-12-01T00:00:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]},"shop":{"rate":1537,"tax":1050,"deductions":[125,75],"archived":true}},"shifts":[["desk","2026-08-15T09:00:00Z","2026-08-15T14:00:00Z"],["shop","2026-08-16T09:00:00Z","2026-08-16T14:00:00Z"]],"expected":{"2026-08":{"minutes":300,"gross":7685,"tax":807,"deductions":154,"net":6724,"jobs":{"desk":[300,6724]}}}},
  {"name":"a raise later leaves worked shifts alone","timeZone":"UTC","now":"2026-12-01T00:00:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75],"rateNow":9900}},"shifts":[["desk","2026-08-15T09:00:00Z","2026-08-15T14:00:00Z"]],"expected":{"2026-08":{"minutes":300,"gross":7685,"tax":807,"deductions":154,"net":6724,"jobs":{"desk":[300,6724]}}}},
  {"name":"tax and deductions at 100% never go below zero","timeZone":"UTC","now":"2026-12-01T00:00:00Z","jobs":{"desk":{"rate":60,"tax":5000,"deductions":[2500,2500]}},"shifts":[["desk","2026-08-15T09:00:00Z","2026-08-15T09:01:00Z"],["desk","2026-08-16T09:00:00Z","2026-08-16T09:07:00Z"]],"expected":{"2026-08":{"minutes":8,"gross":8,"tax":5,"deductions":4,"net":0,"jobs":{"desk":[8,0]}}}},
  {"name":"seconds: each slice to the nearest minute","timeZone":"UTC","now":"2026-12-01T00:00:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"shifts":[["desk","2026-08-15T09:00:00Z","2026-08-15T09:00:29.999Z"],["desk","2026-08-15T10:00:00Z","2026-08-15T10:10:30Z"]],"expected":{"2026-08":{"minutes":11,"gross":282,"tax":30,"deductions":6,"net":246,"jobs":{"desk":[11,246]}}}},
  {"name":"two jobs over two years","timeZone":"Europe/London","now":"2027-02-01T00:00:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]},"shop":{"rate":1111,"tax":777,"deductions":[333,1,1000]}},"shifts":[["desk","2025-12-31T20:00:00Z","2026-01-01T04:20:00Z"],["shop","2026-01-02T08:00:00Z","2026-01-02T16:45:00Z"],["shop","2026-10-25T00:30:00Z","2026-10-25T06:00:00Z"],["desk","2027-01-05T08:00:00Z","2027-01-05T09:00:00Z"]],"expected":{"2025-12":{"minutes":240,"gross":6148,"tax":646,"deductions":123,"net":5379,"jobs":{"desk":[240,5379]}},"2026-01":{"minutes":785,"gross":16381,"tax":1454,"deductions":1430,"net":13497,"jobs":{"desk":[260,5828],"shop":[525,7669]}},"2026-10":{"minutes":330,"gross":6111,"tax":475,"deductions":815,"net":4821,"jobs":{"shop":[330,4821]}},"2027-01":{"minutes":60,"gross":1537,"tax":161,"deductions":31,"net":1345,"jobs":{"desk":[60,1345]}}}},
  {"name":"an unpaid break, in the middle of the shift, comes off the month it falls in","timeZone":"America/Chicago","now":"2026-12-01T12:00:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"shifts":[["desk","2026-09-01T03:00:00Z","2026-09-01T09:00:00Z",60]],"expected":{"2026-08":{"minutes":120,"gross":3074,"tax":323,"deductions":61,"net":2690,"jobs":{"desk":[120,2690]}},"2026-09":{"minutes":180,"gross":4611,"tax":484,"deductions":93,"net":4034,"jobs":{"desk":[180,4034]}}}},
  {"name":"an unpaid break over the month's first midnight comes off both","timeZone":"America/Chicago","now":"2026-12-01T12:00:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"shifts":[["desk","2026-09-01T02:00:00Z","2026-09-01T08:01:00Z",45]],"expected":{"2026-08":{"minutes":158,"gross":4047,"tax":425,"deductions":81,"net":3541,"jobs":{"desk":[158,3541]}},"2026-09":{"minutes":158,"gross":4047,"tax":425,"deductions":81,"net":3541,"jobs":{"desk":[158,3541]}}}},
  {"name":"a shift under way has had its unpaid break only as far as now","timeZone":"UTC","now":"2026-08-15T11:10:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"shifts":[["desk","2026-08-15T09:00:00Z","2026-08-15T14:00:00Z",60]],"expected":{"2026-08":{"minutes":120,"gross":3074,"tax":323,"deductions":61,"net":2690,"jobs":{"desk":[120,2690]}}}},
  {"name":"an unpaid break the night the clocks go back, beside a shift without one","timeZone":"America/Chicago","now":"2026-12-01T12:00:00Z","jobs":{"desk":{"rate":1537,"tax":1050,"deductions":[125,75]}},"shifts":[["desk","2026-11-01T03:00:00Z","2026-11-01T12:00:00Z",30],["desk","2026-11-05T15:00:00Z","2026-11-05T19:00:00Z"]],"expected":{"2026-10":{"minutes":120,"gross":3074,"tax":323,"deductions":61,"net":2690,"jobs":{"desk":[120,2690]}},"2026-11":{"minutes":630,"gross":16139,"tax":1695,"deductions":323,"net":14121,"jobs":{"desk":[630,14121]}}}}
]
$cases$);

do $$
declare
  me constant uuid := '42000000-0000-4000-8000-000000000001';
  other constant uuid := '42000000-0000-4000-8000-000000000002';
  c jsonb;
  job record;
  shift jsonb;
  ids jsonb;
  job_id uuid;
  got jsonb;
  played integer := 0;
begin
  set local role authenticated;
  -- Somebody else's hours, which must never show up in the figures below.
  perform set_config('request.jwt.claim.sub', other::text, true);
  insert into public.jobs (user_id, name, hourly_rate_cents) values (other, 'desk', 5000) returning id into job_id;
  insert into public.shifts (user_id, job_id, starts_at, ends_at) values (other, job_id, '2026-08-15 09:00+00', '2026-08-15 14:00+00');

  perform set_config('request.jwt.claim.sub', me::text, true);
  if public.shift_month_totals('UTC', now()) <> '[]'::jsonb then raise exception 'an account with no shifts has totals'; end if;

  for c in select jsonb_array_elements(cases) from month_cases loop
    ids := '{}';
    for job in select key as name, value as pay from jsonb_each(c->'jobs') loop
      insert into public.jobs (user_id, name, hourly_rate_cents, tax_rate_basis_points)
        values (me, job.name, (job.pay->>'rate')::integer, (job.pay->>'tax')::integer) returning id into job_id;
      insert into public.job_deductions (job_id, name, rate_basis_points)
        select job_id, 'Deduction', rate::integer from jsonb_array_elements_text(job.pay->'deductions') rate;
      ids := ids || jsonb_build_object(job.name, job_id);
    end loop;
    for shift in select jsonb_array_elements(c->'shifts') loop
      insert into public.shifts (user_id, job_id, starts_at, ends_at, unpaid_break_minutes)
        values (me, (ids->>(shift->>0))::uuid, (shift->>1)::timestamptz, (shift->>2)::timestamptz, coalesce((shift->>3)::smallint, 0));
    end loop;
    for job in select key as name, value as pay from jsonb_each(c->'jobs') loop
      update public.jobs set hourly_rate_cents = coalesce((job.pay->>'rateNow')::integer, hourly_rate_cents),
          archived_at = case when job.pay ? 'archived' then now() end
        where id = (ids->>job.name)::uuid;
    end loop;

    select coalesce(jsonb_object_agg(month, figures), '{}') into got from (
      select r->>'month' as month, jsonb_build_object(
        'minutes', sum((r->>'minutes')::bigint), 'gross', sum((r->>'grossCents')::bigint), 'tax', sum((r->>'taxCents')::bigint),
        'deductions', sum((r->>'deductionCents')::bigint), 'net', sum((r->>'netCents')::bigint),
        'jobs', jsonb_object_agg(r->>'jobName', jsonb_build_array(r->'minutes', r->'netCents'))) as figures
      from jsonb_array_elements(public.shift_month_totals(c->>'timeZone', (c->>'now')::timestamptz)) r
      group by r->>'month') months;
    if got is distinct from c->'expected' then
      raise exception '%: expected %, got %', c->>'name', c->'expected', got;
    end if;
    delete from public.shifts where user_id = me;
    delete from public.jobs where user_id = me;
    played := played + 1;
  end loop;
  if played < 16 then raise exception 'only % cases were played', played; end if;

  set local role postgres;
  if has_function_privilege('anon', 'public.shift_month_totals(text,timestamptz)', 'execute') then raise exception 'signed-out visitors can ask for month totals'; end if;
  raise notice 'month totals: % shared cases match to the cent, and hold only the caller''s own hours', played;
end;
$$;

rollback;
