\set ON_ERROR_STOP on
begin;

-- The milestone cards a person closed (20261230040000), and the years whose
-- story they were told about (20261230050000): theirs alone to change,
-- only known ids, and in their export.
grant usage on schema auth to authenticated;
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob constant uuid := '22222222-2222-2222-2222-222222222222';
  seen constant text[] := '{shifts:100,hours:500,week:2026-12-20,year:2026}';
  bad text[];
begin
  if (select milestones_seen from public.profiles where id = alice) <> '{}' then raise exception 'does not start empty'; end if;

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', alice::text, true);
  update public.profiles set milestones_seen = seen where id = alice;
  if not found then raise exception 'not saved'; end if;
  if public.export_account_data()->'profile'->'milestones_seen' is distinct from to_jsonb(seen) then raise exception 'not in the export'; end if;

  update public.profiles set milestones_seen = seen where id = bob;
  if found then raise exception 'changed for someone else'; end if;

  for bad in select value::text[] from unnest(array['{anything}', '{shifts:}', '{shifts:123456}', '{week:today}', '{year:26}', '{year:20266}', '{shifts:100,NULL}', '{{shifts:100},{hours:500}}']) as value
    union all select array_agg('shifts:' || n) from generate_series(1, 61) n
  loop
    begin
      update public.profiles set milestones_seen = bad where id = alice;
      raise exception 'accepted %', bad;
    exception when check_violation then null; end;
  end loop;
  -- The most there can be still fits.
  update public.profiles set milestones_seen = (select array_agg('shifts:' || n) from generate_series(1, 60) n) where id = alice;
end;
$$;

rollback;
