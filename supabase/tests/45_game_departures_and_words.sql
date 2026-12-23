\set ON_ERROR_STOP on

-- What a departure settles, which word comes next, and what the screens are told
-- (20261223170000).

-- A: the only imposter leaves, in each phase before the vote is settled -------
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  deal record; round record; phase text; crew_wins integer; seats integer;
begin
  foreach phase in array array['CLUES', 'DISCUSSION', 'VOTING'] loop
    select * into deal from test_deal('NONE', false, true, 1, 1, 4, true, phase = 'DISCUSSION');
    -- The host stays, so the scoreboard can be read as them.
    perform test_keep_in_crew(deal.round_id, alice);
    if phase <> 'CLUES' then perform test_all_clues(deal.round_id); end if;
    execute 'set local role postgres';
    if (select status::text from public.game_rounds where id = deal.round_id) <> phase then raise exception 'A: setup did not reach %', phase; end if;

    perform public.depart_game_room(deal.room_id, (select user_id from public.game_round_secrets where round_id = deal.round_id and role = 'IMPOSTER'));
    select status::text as status, outcome, caught_user_id, ended_at into round from public.game_rounds where id = deal.round_id;
    if round.status <> 'REVEAL' or round.outcome <> 'CREW_WIN' or round.caught_user_id is not null or round.ended_at is null then
      raise exception 'A: the imposter left in % and the round is % / %', phase, round.status, round.outcome;
    end if;
    -- The host closes it as usual.
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', alice::text, true);
    perform public.finish_game_round(deal.round_id);
    select sum(wins), count(*) into crew_wins, seats from public.game_room_scoreboard(deal.room_id) where imposter_rounds = 0;
    if crew_wins <> 3 or seats <> 3 then raise exception 'A: % of % crew were given the win', crew_wins, seats; end if;
    execute 'set local role postgres';
  end loop;
  raise notice 'A: the crew win when the only imposter leaves';
end;
$$;

-- B: one of two imposters leaves, and the round goes on ------------------------
do $$
declare
  deal record;
begin
  select * into deal from test_deal('NONE', false, true, 2, 1, 5);
  perform public.depart_game_room(deal.room_id, deal.imposter_ids[1]);
  if (select status::text from public.game_rounds where id = deal.round_id) <> 'CLUES' then raise exception 'B: the round ended with an imposter still in it'; end if;
  -- Then the crew goes too, until only two are left: no vote to have.
  perform public.depart_game_room(deal.room_id, user_id) from (
    select user_id from public.game_round_secrets where round_id = deal.round_id and role = 'CREW' order by user_id limit 1) crew;
  if (select status::text from public.game_rounds where id = deal.round_id) <> 'CLUES' then raise exception 'B: the round ended with three players in it'; end if;
end;
$$;

-- C: too few left to vote, and the room is a lobby again with a new host -------
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob constant uuid := '22222222-2222-2222-2222-222222222222';
  carol constant uuid := '33333333-3333-3333-3333-333333333333';
  deal record; round record; room record;
begin
  select * into deal from test_deal('NONE', false, true, 1, 1, 3);
  perform test_keep_in_crew(deal.round_id, alice);
  -- Bob joined first but has been away for a while; Carol is here.
  update public.game_room_players set joined_at = now() - interval '2 hours', last_seen_at = now() - interval '1 hour' where room_id = deal.room_id and user_id = bob;
  update public.game_room_players set joined_at = now() - interval '1 hour', last_seen_at = now() where room_id = deal.room_id and user_id = carol;
  perform public.depart_game_room(deal.room_id, alice);
  select status::text as status, outcome, abandoned_at into round from public.game_rounds where id = deal.round_id;
  select status::text as status, host_id into room from public.game_rooms where id = deal.room_id;
  if round.status <> 'ENDED' or round.outcome is not null or round.abandoned_at is null then raise exception 'C: two players left and the round is % / %', round.status, round.outcome; end if;
  if room.status <> 'LOBBY' then raise exception 'C: the room is %', room.status; end if;
  if room.host_id <> carol then raise exception 'C: the host role went to somebody who is not there'; end if;
  -- Nobody there: whoever has been in the room longest.
  update public.game_room_players set last_seen_at = now() - interval '1 hour' where room_id = deal.room_id;
  insert into public.game_room_players (room_id, user_id, display_name, last_seen_at) values (deal.room_id, alice, 'Alice', now() - interval '1 hour');
  perform public.depart_game_room(deal.room_id, carol);
  if (select host_id from public.game_rooms where id = deal.room_id) <> bob then raise exception 'C: with nobody there the role should go by joining order'; end if;
  raise notice 'C: too few players ends the round without a result, and the host role goes to somebody present';
end;
$$;

-- D: a caught imposter's guess is not cut short by somebody else leaving -------
do $$
declare
  deal record; crew uuid[]; voter uuid;
begin
  select * into deal from test_deal('NONE', false, true, 1, 1, 3);
  perform test_all_clues(deal.round_id);
  select array_agg(user_id order by user_id) into crew from public.game_round_secrets where round_id = deal.round_id and role = 'CREW';
  execute 'set local role authenticated';
  foreach voter in array crew loop
    perform set_config('request.jwt.claim.sub', voter::text, true);
    perform public.submit_game_vote(deal.round_id, deal.imposter_ids[1]);
  end loop;
  perform set_config('request.jwt.claim.sub', deal.imposter_ids[1]::text, true);
  perform public.submit_game_vote(deal.round_id, crew[1]);
  execute 'set local role postgres';
  if (select status::text from public.game_rounds where id = deal.round_id) <> 'GUESSING' then raise exception 'D: setup did not reach the guess'; end if;
  perform public.depart_game_room(deal.room_id, crew[1]);
  if (select status::text from public.game_rounds where id = deal.round_id) <> 'GUESSING' then raise exception 'D: the guess was cut short'; end if;
end;
$$;

-- E: words ---------------------------------------------------------------------
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  deal record; before_id bigint; after_id bigint; before_version text; pool integer; kept integer; attempt integer; refused boolean := false; hints integer;
begin
  -- Dealt before the words below exist, so the first word is never one of them.
  select * into deal from test_deal('NONE', false, true, 1, 1, 4, true, false, 'EASY');
  insert into public.game_words (word, decoy_word, category, difficulty) values
    ('zz one', 'zz a', 'ZZ pair', 'EASY'), ('zz two', 'zz b', 'ZZ pair', 'EASY'),
    ('zz alone', 'zz c', 'ZZ single', 'EASY'),
    ('zz-shirt', 'zz d', 'ZZ hints', 'EASY'), ('zz hard hint', 'zz e', 'ZZ hints', 'HARD');
  update public.game_rooms set category_filter = 'ZZ pair' where id = deal.room_id;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', alice::text, true);
  -- Every swap changes the word and the fingerprint, also past the end of the pool.
  for attempt in 1..12 loop
    execute 'set local role postgres';
    select word_id into before_id from public.game_rounds where id = deal.round_id;
    execute 'set local role authenticated';
    before_version := public.game_room_version(deal.room_id);
    perform public.reroll_game_word(deal.round_id);
    if public.game_room_version(deal.room_id) = before_version then raise exception 'E: swap % did not change the fingerprint', attempt; end if;
    execute 'set local role postgres';
    select word_id into after_id from public.game_rounds where id = deal.round_id;
    if after_id = before_id then raise exception 'E: swap % gave the same word', attempt; end if;
  end loop;
  -- The word dealt from the whole bank is still remembered after the pair started over.
  select count(*) into kept from public.game_room_used_words used join public.game_words word on word.id = used.word_id
    where used.room_id = deal.room_id and word.category <> 'ZZ pair';
  if kept <> 1 then raise exception 'E: starting one category over forgot another (% kept)', kept; end if;

  -- With one word there is nothing to swap to, and nothing changes.
  update public.game_rooms set category_filter = 'ZZ single' where id = deal.room_id;
  execute 'set local role authenticated';
  perform public.reroll_game_word(deal.round_id);
  begin perform public.reroll_game_word(deal.round_id); exception when sqlstate 'P0001' then refused := sqlerrm like 'There is no other word%'; end;
  if not refused then raise exception 'E: a swap with nothing to swap to did not say so'; end if;
  execute 'set local role postgres';
  if (select word from public.game_words join public.game_rounds on word_id = game_words.id where game_rounds.id = deal.round_id) <> 'zz alone' then raise exception 'E: the word changed'; end if;

  -- A related hint keeps to the room's difficulty: here that leaves the category.
  update public.game_rooms set category_filter = 'ZZ hints' where id = deal.room_id;
  update public.game_rounds set imposter_hint = 'RELATED' where id = deal.round_id;
  execute 'set local role authenticated';
  perform public.reroll_game_word(deal.round_id);
  execute 'set local role postgres';
  select count(*) into hints from public.game_round_secrets where round_id = deal.round_id and category_hint_text = 'ZZ hints';
  if hints <> 1 then raise exception 'E: an easy room was given a hard hint'; end if;

  -- And at the deal.
  update public.game_rooms set status = 'LOBBY', imposter_hint = 'RELATED' where id = deal.room_id;
  update public.game_rounds set status = 'ENDED' where id = deal.round_id;
  execute 'set local role authenticated';
  before_id := null;
  deal.round_id := public.start_game_round(deal.room_id);
  execute 'set local role postgres';
  select count(*) into hints from public.game_round_secrets where round_id = deal.round_id and category_hint_text = 'ZZ hints';
  if hints <> 1 then raise exception 'E: an easy room was dealt a hard hint'; end if;
  raise notice 'E: swaps change the word, one category starts over alone, hints keep to the difficulty';
end;
$$;

-- F: the final guess by its letters and digits ----------------------------------
do $$
declare
  deal record; guess text; result text;
begin
  select * into deal from test_deal('NONE', false, true, 1, 1, 4);
  update public.game_rounds set word_id = (select id from public.game_words where word = 'zz-shirt'), caught_user_id = deal.imposter_ids[1] where id = deal.round_id;
  foreach guess in array array['zz-shirt', 'ZZSHIRT', ' zz  shirt ', 'zz' || chr(8209) || 'shirt.', 'ＺＺshirt', 'zz shirts', 'zz', '---'] loop
    update public.game_rounds set status = 'GUESSING', outcome = null, final_guess = null where id = deal.round_id;
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', deal.imposter_ids[1]::text, true);
    perform public.submit_game_final_guess(deal.round_id, guess);
    execute 'set local role postgres';
    select outcome into result from public.game_rounds where id = deal.round_id;
    if (result = 'IMPOSTER_WIN') <> (guess not in ('zz shirts', 'zz', '---')) then raise exception 'F: "%" was scored %', guess, result; end if;
  end loop;
  if (select final_guess from public.game_rounds where id = deal.round_id) <> '---' then raise exception 'F: the guess is not kept as it was typed'; end if;
  raise notice 'F: the guess is compared by letters and digits';
end;
$$;

-- G: names and joining ------------------------------------------------------------
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob constant uuid := '22222222-2222-2222-2222-222222222222';
  carol constant uuid := '33333333-3333-3333-3333-333333333333';
  dave constant uuid := '44444444-4444-4444-4444-444444444444';
  erin constant uuid := '55555555-5555-5555-5555-555555555555';
  room uuid; new_code text; names text; who uuid; said text;
begin
  update public.profiles set display_name = null where id in (alice, bob, carol);
  update public.profiles set display_name = 'Dave' where id = dave;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', alice::text, true);
  new_code := public.create_game_room();
  foreach who in array array[bob, dave, carol] loop
    perform set_config('request.jwt.claim.sub', who::text, true);
    perform public.join_game_room(new_code);
  end loop;
  execute 'set local role postgres';
  select id into room from public.game_rooms where game_rooms.code = new_code;
  select string_agg(display_name, ',' order by user_id) into names from public.game_room_players where room_id = room;
  if names <> 'Player 1,Player 2,Player 3,Dave' then raise exception 'G: seats read %', names; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', alice::text, true);
  perform public.start_game_round(room);
  perform set_config('request.jwt.claim.sub', erin::text, true);
  begin perform public.join_game_room(new_code); exception when sqlstate 'P0001' then said := sqlerrm; end;
  if said <> 'A round is being played. Try again when it finishes.' then raise exception 'G: joining mid-round said %', said; end if;
  -- Somebody already in is let back, with no second seat.
  perform set_config('request.jwt.claim.sub', bob::text, true);
  if public.join_game_room(new_code) <> new_code then raise exception 'G: a player was not let back in'; end if;
  execute 'set local role postgres';
  if (select count(*) from public.game_room_players where room_id = room) <> 4 then raise exception 'G: joining mid-round took a seat'; end if;
  update public.game_rooms set status = 'ENDED' where id = room;
  execute 'set local role authenticated';
  begin perform public.join_game_room(new_code); exception when sqlstate 'P0001' then said := sqlerrm; end;
  if said <> 'That code does not match a game that is waiting for players.' then raise exception 'G: an ended game said %', said; end if;
  execute 'set local role postgres';
  raise notice 'G: no name comes from the account, and a round in progress says so';
end;
$$;

delete from public.game_rooms where id in (
  select room_id from public.game_rounds join public.game_words on game_words.id = word_id where category like 'ZZ %');
delete from public.game_words where category like 'ZZ %';
do $$ begin raise notice 'ALL DEPARTURE AND WORD CHECKS PASSED'; end; $$;
