\set ON_ERROR_STOP on

begin;
-- As in suite 30, the hosted role can resolve auth.uid() inside invoker triggers.
grant usage on schema auth to authenticated;
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob constant uuid := '22222222-2222-2222-2222-222222222222';
  prefs jsonb;
  bad text[];
  bad_options jsonb;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', alice::text, true);
  prefs := public.get_session_context()->'profile';
  if prefs->>'time_format' is distinct from '12h' or prefs->'dashboard_cards' is distinct from
    '["cap","climb","next","payday","earnings","history","periods","recent","clock"]'::jsonb
    or prefs->'dashboard_options' is distinct from '{}'::jsonb then raise exception 'wrong defaults'; end if;
  update public.profiles set time_format='24h', date_format='dmy', hours_format='decimal',
    dashboard_cards='{clock,history,cap}',
    dashboard_options='{"design":"classic","widths":{"clock":"pair","cap":"full"},"capDetail":"compact","nextCount":3,"recentCount":10,"earningsDefault":"payPeriod","historyJobs":["33333333-3333-4333-8333-333333333333"]}'
    where id=alice;
  if not found then raise exception 'save failed'; end if;
  prefs := public.get_session_context()->'profile';
  if not prefs @> '{"time_format":"24h","date_format":"dmy","hours_format":"decimal"}'::jsonb
    or prefs->'dashboard_cards' is distinct from '["clock","history","cap"]'::jsonb
    or prefs->'dashboard_options'->>'capDetail' is distinct from 'compact'
    or prefs->'dashboard_options'->>'design' is distinct from 'classic'
    then raise exception 'profile did not retain settings'; end if;
  if not (public.export_account_data()->'profile') @> prefs then raise exception 'incomplete export'; end if;
  update public.profiles set dashboard_options='{"design":"bold"}' where id=alice;
  update public.profiles set dashboard_options='{"design":"clean"}' where id=alice;
  update public.profiles set dashboard_options='{"design":"flow"}' where id=alice;
  update public.profiles set dashboard_options='{"design":"flow","layout":{"cap":[0,0,12,13],"next":[8,13,4,22],"clock":[0,4000,1,200]}}' where id=alice;
  prefs := public.get_session_context()->'profile';
  if prefs->'dashboard_options'->'layout'->'next' is distinct from '[8,13,4,22]'::jsonb then raise exception 'layout not kept'; end if;
  -- Each design keeps its own arrangement. The most four can hold still fits.
  update public.profiles set dashboard_options=(select jsonb_build_object('design','flow','earningsDefault','payPeriod','otherDesigns',jsonb_object_agg(design, one)) || (one - 'cards')
    from unnest(array['classic','clean','bold']) as design,
      cast('{"cards":["clock","recent","periods","history","earnings","payday","next","climb","cap"],"capDetail":"detailed","recentCount":10,"nextCount":4,"widths":{'
        || (select string_agg(format('"%s":"full"', card), ',') from unnest(array['cap','climb','next','payday','earnings','history','periods','recent','clock']) card)
        || '},"layout":{' || (select string_agg(format('"%s":[0,4000,12,200]', card), ',') from unnest(array['cap','climb','next','payday','earnings','history','periods','recent','clock']) card) || '}}' as jsonb) as one
    group by one) where id=alice;
  prefs := public.get_session_context()->'profile';
  if prefs->'dashboard_options'->'otherDesigns'->'bold'->'cards'->>0 is distinct from 'clock' or (select count(*) from jsonb_object_keys(prefs->'dashboard_options'->'otherDesigns')) <> 3
    then raise exception 'designs not kept apart'; end if;
  if not (public.export_account_data()->'profile') @> prefs then raise exception 'incomplete export of the designs'; end if;
  update public.profiles set time_format='24h' where id=bob;
  if found then raise exception 'updated another user'; end if;
  for bad in select unnest(array['{}','{cap,cap}','{other}','{clock,NULL}'])::text[] loop
    begin
      update public.profiles set dashboard_cards=bad where id=alice;
      raise exception 'invalid layout accepted';
    exception when check_violation then null; end;
  end loop;
  for bad_options in select unnest(array[
    'null', '[]', '{"unknown":true}', '{"design":"new"}', '{"design":null}', '{"nextCount":5}', '{"nextCount":0}', '{"recentCount":2}', '{"recentCount":11}', '{"recentCount":"10"}',
    '{"widths":{"recent":"wide"}}', '{"widths":{"unknown":"full"}}', '{"widths":{"recent":null}}',
    '{"historyJobs":"all"}', '{"historyJobs":["not-a-job-id"]}', '{"historyJobs":[1]}',
    '{"layout":null}', '{"layout":[]}', '{"layout":{"other":[0,0,6,10]}}', '{"layout":{"cap":null}}', '{"layout":{"cap":{"x":0}}}',
    '{"layout":{"cap":[0,0,6]}}', '{"layout":{"cap":[0,0,6,10,1]}}', '{"layout":{"cap":[[0],0,6,10]}}', '{"layout":{"cap":["0",0,6,10]}}', '{"layout":{"cap":[0,null,6,10]}}',
    '{"layout":{"cap":[0.5,0,6,10]}}', '{"layout":{"cap":[-1,0,6,10]}}', '{"layout":{"cap":[0,4001,6,10]}}', '{"layout":{"cap":[7,0,6,10]}}',
    '{"layout":{"cap":[0,0,0,10]}}', '{"layout":{"cap":[0,0,6,0]}}', '{"layout":{"cap":[0,0,6,201]}}', '{"layout":{"next":[0,0,6,10],"cap":[0,0,13,10]}}',
    '{"cards":["cap"]}', '{"otherDesigns":null}', '{"otherDesigns":[]}', '{"otherDesigns":{"new":{}}}', '{"otherDesigns":{"bold":null}}', '{"otherDesigns":{"bold":{"design":"flow"}}}', '{"otherDesigns":{"bold":{"otherDesigns":{}}}}',
    '{"otherDesigns":{"flow":{"cards":[]}}}', '{"otherDesigns":{"flow":{"cards":null}}}', '{"otherDesigns":{"flow":{"cards":["cap","cap"]}}}', '{"otherDesigns":{"flow":{"cards":["other"]}}}', '{"otherDesigns":{"flow":{"cards":[["cap"]]}}}',
    '{"otherDesigns":{"classic":{"recentCount":11}}}', '{"otherDesigns":{"clean":{"layout":{"cap":[0,0,13,10]}}}}', '{"otherDesigns":{"clean":{},"bold":{"widths":{"cap":"wide"}}}}'
  ]::jsonb[]) loop
    begin
      update public.profiles set dashboard_options=bad_options where id=alice;
      raise exception 'invalid dashboard options accepted: %', bad_options;
    exception when check_violation then null; end;
  end loop;
  begin
    update public.profiles set date_format='invalid' where id=alice;
    raise exception 'invalid format accepted';
  exception when check_violation then null; end;
  set local role anon;
  if has_function_privilege('anon', 'public.dashboard_arrangement_valid(jsonb)', 'execute') then raise exception 'signed-out callers can run the check'; end if;
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    update public.profiles set dashboard_cards='{clock}' where id=alice;
    if found then raise exception 'anon updated preferences'; end if;
  exception when insufficient_privilege then null; end;
end $$;
rollback;
