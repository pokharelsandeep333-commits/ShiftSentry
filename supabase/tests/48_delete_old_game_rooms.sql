\set ON_ERROR_STOP on

-- Old game rooms are deleted, and nothing else is.
--
-- Pins 20261223220000. A room goes 30 days after its game ended, with what was
-- played in it. A room that has not ended stays however old it is, and so does
-- every row outside the game.

-- Every public table that is not a game room's own, and the accounts, as one
-- fingerprint per table.
create or replace function test_outside_rooms() returns jsonb language plpgsql as $$
declare t record; mark text; found jsonb := '{}';
begin
  for t in
    select c.oid::regclass as ref from pg_class c
    where c.relkind = 'r' and (c.relnamespace = 'public'::regnamespace or c.oid = 'auth.users'::regclass)
      and c.relname not in ('game_rooms', 'game_room_players', 'game_room_used_words', 'game_rounds',
        'game_round_players', 'game_round_secrets', 'game_clues', 'game_votes')
  loop
    execute format('select md5(coalesce(string_agg(r::text, '','' order by r::text), '''')) || count(*) from %s r', t.ref) into mark;
    found := found || jsonb_build_object(t.ref::text, mark);
  end loop;
  return found;
end;
$$;

-- Everything one room holds, as one fingerprint, or null when nothing is left.
create or replace function test_room_mark(p_room uuid, p_rounds uuid[]) returns text language sql as $$
  select md5(string_agg(line, ',' order by line)) from (
    select r::text as line from public.game_rooms r where id = p_room
    union all select r::text from public.game_room_players r where room_id = p_room
    union all select r::text from public.game_room_used_words r where room_id = p_room
    union all select r::text from public.game_rounds r where id = any(p_rounds)
    union all select r::text from public.game_round_players r where round_id = any(p_rounds)
    union all select r::text from public.game_round_secrets r where round_id = any(p_rounds)
    union all select r::text from public.game_clues r where round_id = any(p_rounds)
    union all select r::text from public.game_votes r where round_id = any(p_rounds)
  ) everything;
$$;

do $$
declare
  host constant uuid := '11111111-1111-1111-1111-111111111111';
  deal record; label text; outside jsonb; deleted integer; before_mark text; after_mark text; old_code text; job uuid;
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role postgres';
  delete from public.game_rooms;
  create temp table room_case (label text primary key, room uuid, rounds uuid[], stays boolean, mark text) on commit drop;

  -- Something of the host's outside the game, so that "nothing else" has rows in it.
  insert into public.jobs(user_id, name) values (host, 'Beside the game') returning id into job;
  insert into public.shifts(user_id, job_id, starts_at, ends_at) values (host, job, '2036-02-04 15:00+00', '2036-02-04 17:00+00');

  foreach label in array array['ended long ago', 'ended just over 30 days ago', 'ended 30 days ago, less a minute', 'ended today',
    'never ended, in the lobby', 'never ended, in a round'] loop
    select * into deal from test_deal('NONE', false, true, 1, 1, 4);
    perform test_all_clues(deal.round_id);
    execute 'set local role postgres';
    perform set_config('request.jwt.claim.sub', '', true);
    insert into public.game_votes(round_id, voter_id, target_id)
      values (deal.round_id, host, '22222222-2222-2222-2222-222222222222');
    -- The next deal ends the host's other games, so every state is set after the loop.
    insert into room_case values (label, deal.room_id, array[deal.round_id], label not like 'ended long%' and label not like 'ended just%');
  end loop;

  alter table public.game_rooms disable trigger user;
  update public.game_rooms r set created_at = now() - interval '200 days', updated_at = now() - interval '100 days',
      status = case when c.label like '%lobby' then 'LOBBY' when c.label like '%round' then 'PLAYING' else 'ENDED' end::public.game_room_status,
      ended_at = case c.label
        when 'ended long ago' then now() - interval '100 days'
        when 'ended just over 30 days ago' then now() - interval '30 days 1 minute'
        when 'ended 30 days ago, less a minute' then now() - interval '30 days' + interval '1 minute'
        when 'ended today' then now() end
    from room_case c where c.room = r.id;
  -- The oldest game's code is in use again by a room that is still open.
  select code into old_code from public.game_rooms where id = (select room from room_case c where c.label = 'never ended, in the lobby');
  update public.game_rooms set code = old_code where id = (select room from room_case c where c.label = 'ended long ago');
  alter table public.game_rooms enable trigger user;
  update public.game_room_players set last_seen_at = now() - interval '100 days';
  update room_case set mark = test_room_mark(room, rounds);
  if exists (select 1 from room_case where mark is null) or not exists (select 1 from public.game_clues) then
    raise exception 'fixture: a room has nothing in it';
  end if;

  outside := test_outside_rooms();
  deleted := public.delete_old_game_rooms();
  if deleted <> 2 then raise exception 'deleted % rooms, not 2', deleted; end if;

  for deal in select * from room_case loop
    after_mark := test_room_mark(deal.room, deal.rounds);
    if deal.stays and after_mark is distinct from deal.mark then raise exception 'a room was touched: %', deal.label; end if;
    if not deal.stays and after_mark is not null then raise exception 'something is left of a room: %', deal.label; end if;
  end loop;
  raise notice 'a room goes 30 days after it ended, with its rounds; the others keep every row';

  if test_outside_rooms() is distinct from outside then raise exception 'a table outside the game changed'; end if;
  raise notice 'no account, job, shift or word was touched';

  if public.delete_old_game_rooms() <> 0 then raise exception 'a second run found more to delete'; end if;
  raise notice 'a second run has nothing to do';

  delete from public.shifts where job_id = job;
  delete from public.jobs where id = job;
end;
$$;

-- ---- an open room ends first, and has its 30 days from there ----------------
do $$
declare deal record;
begin
  select * into deal from test_deal('NONE', false, true, 1, 1, 4);
  execute 'set local role postgres';
  perform set_config('request.jwt.claim.sub', '', true);
  update public.game_room_players set last_seen_at = now() - interval '200 days' where room_id = deal.room_id;
  update public.game_rooms set created_at = now() - interval '200 days' where id = deal.room_id;
  perform public.cleanup_stale_game_rooms();
  perform public.delete_old_game_rooms();
  if not exists (select 1 from public.game_rooms where id = deal.room_id and status = 'ENDED') then
    raise exception 'a room was deleted as soon as it ended';
  end if;
  raise notice 'a room left open for months is ended first, not deleted';
end;
$$;

-- ---- an account deletion that holds the rows goes first ---------------------
do $$
declare room uuid; gave_up boolean := false;
begin
  -- Committed by the other connection, so both can see it.
  perform dblink_connect('deleting', format('dbname=%s user=postgres', current_database()));
  select id into room from dblink('deleting', $q$
    insert into public.game_rooms(code, host_id, status, ended_at)
    values ('WXYZ23', '11111111-1111-1111-1111-111111111111', 'ENDED', now() - interval '90 days') returning id $q$) as made(id uuid);
  perform dblink_exec('deleting', 'begin');
  perform * from dblink('deleting', format('select 1 from public.game_rooms where id = %L for update', room)) as held(one integer);
  begin
    perform public.delete_old_game_rooms();
  exception when lock_not_available then gave_up := true;
  end;
  perform dblink_exec('deleting', 'rollback');
  if not gave_up then raise exception 'the daily run waited on a row that was in use'; end if;
  if public.delete_old_game_rooms() < 1 then raise exception 'the next run did not pick the room up'; end if;
  perform dblink_disconnect('deleting');
  raise notice 'a run that meets a lock gives up, and the next one finishes';
end;
$$;

-- ---- nobody can call it through the API --------------------------------------
do $$
declare who text; refused boolean;
begin
  perform set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
  foreach who in array array['anon', 'authenticated', 'service_role'] loop
    execute format('set local role %I', who);
    refused := false;
    begin perform public.delete_old_game_rooms(); exception when insufficient_privilege then refused := true; end;
    if not refused then raise exception '% could delete game rooms', who; end if;
  end loop;
  execute 'set local role postgres';
  raise notice 'the deletion is not callable through the API';
end;
$$;

drop function test_outside_rooms();
drop function test_room_mark(uuid, uuid[]);
