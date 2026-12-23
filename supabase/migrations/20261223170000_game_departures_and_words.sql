-- The game keeps going when somebody leaves, and every screen hears about it.
--
-- Functions only: no table, column or saved row changes. The messages that
-- were here before keep their wording.
--
--   1. The fingerprint notices a swapped word.
--   2. A departure can settle a round that has nobody left to catch, or too
--      few players to go on, and the host role goes to somebody who is there.
--   3. Drawing a word never repeats the one in play, and starting a category
--      over forgets that category alone.
--   4. A related-word hint respects the room's difficulty.
--   5. The final guess is compared by its letters and digits.
--   6. A player with no name on their profile is "Player N", and joining
--      during a round says a round is being played.

-- 1. Fingerprint. -------------------------------------------------------------
--
-- A swapped word changes nothing else a player may see. Each draw writes one
-- row to game_room_used_words, so when and how many says a swap happened. It
-- does not say which word: ids are guessable, so one here would give it away.
create or replace function public.game_room_version(p_room_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select concat_ws('|',
    room.status::text,
    room.imposter_hint,
    room.hide_roles::text,
    room.imposter_final_guess::text,
    room.imposter_count::text,
    room.clue_passes::text,
    room.max_players::text,
    room.ban_repeat_clues::text,
    room.discussion_phase::text,
    room.word_difficulty,
    coalesce(room.category_filter, ''),
    room.host_id::text,
    (select count(*) from public.game_room_players seat where seat.room_id = room.id)::text,
    (
      select count(*) from public.game_room_players seat
      where seat.room_id = room.id
        and seat.last_seen_at > now() - interval '20 seconds'
    )::text,
    -- Names, hashed rather than concatenated so the fingerprint stays short and
    -- carries nothing readable. Ordered by user_id so the same roster always
    -- hashes the same way.
    coalesce((
      select md5(string_agg(seat.display_name, chr(31) order by seat.user_id))
      from public.game_room_players seat
      where seat.room_id = room.id
    ), ''),
    coalesce(latest.id::text, ''),
    coalesce(latest.status::text, ''),
    coalesce(latest.current_pass::text, ''),
    coalesce(latest.caught_user_id::text, ''),
    coalesce(latest.outcome, ''),
    (select count(*) from public.game_clues clue where clue.round_id = latest.id)::text,
    (select count(*) from public.game_votes vote where vote.round_id = latest.id)::text,
    (select count(*) from public.game_round_players seat where seat.round_id = latest.id and seat.eliminated_at is not null)::text,
    (
      select concat(count(*), '@', extract(epoch from max(used.used_at)))
      from public.game_room_used_words used
      where used.room_id = room.id
    )
  )
  from public.game_rooms room
  left join lateral (
    select round.id, round.status, round.current_pass, round.caught_user_id, round.outcome
    from public.game_rounds round
    where round.room_id = room.id
    order by round.round_no desc
    limit 1
  ) latest on true
  where room.id = p_room_id
    and public.is_game_room_member(p_room_id);
$$;

-- 2. Departures. --------------------------------------------------------------
--
-- With no imposter left the crew has won: the round used to go on, and whoever
-- the crew then voted out handed the win to an imposter who was not there. With
-- fewer than three players, or nobody but imposters, there is no vote to have,
-- so the round ends without a result and the room goes back to the lobby. A
-- caught imposter's guess is left alone: that round only needs them.
--
-- Lock order is unchanged: profile, room, round.
create or replace function public.depart_game_room(p_room_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  room_host uuid;
  successor uuid;
  live record;
  active integer;
  ballots integer;
  still_seated integer;
  still_owing integer;
  imposters_here integer;
  crew_here integer;
begin
  -- Taken before the room is read, not after: two players leaving at once must
  -- serialise, and the host check below has to be made against the host as it
  -- is inside the lock.
  perform pg_advisory_xact_lock(hashtext(p_room_id::text));

  select host_id into room_host
    from public.game_rooms
    where id = p_room_id
      and status <> 'ENDED';

  if not found then
    return;
  end if;

  delete from public.game_room_players
   where room_id = p_room_id
     and user_id = p_user_id;

  if not found then
    return;
  end if;

  -- Any round still being played. Locked whatever its phase, not only the ones
  -- that need settling: read unlocked, a DISCUSSION round can open its vote, or
  -- a CLUES round take its last clue, between this read and the commit.
  select id into live
    from public.game_rounds
    where room_id = p_room_id
      and status not in ('REVEAL', 'ENDED')
    order by round_no desc
    limit 1;

  if found then
    -- The lock submit_game_clue, submit_game_vote and submit_game_final_guess
    -- take, so nothing lands between the clean-up and the count. Room, then
    -- round -- the order every function that takes both now uses.
    perform pg_advisory_xact_lock(hashtext(live.id::text));

    select id, status, current_pass, clue_passes, discussion_phase, caught_user_id
      into live
      from public.game_rounds
      where id = live.id;

    select count(*) filter (where secret.role = 'IMPOSTER'),
           count(*) filter (where secret.role = 'CREW')
      into imposters_here, crew_here
      from public.game_round_players seat
      join public.game_round_secrets secret
        on secret.round_id = seat.round_id and secret.user_id = seat.user_id
      where seat.round_id = live.id
        and seat.eliminated_at is null
        and exists (
          select 1 from public.game_room_players member
          where member.room_id = p_room_id and member.user_id = seat.user_id
        );

    if live.status in ('CLUES', 'DISCUSSION', 'VOTING') and imposters_here = 0 and crew_here > 0 then
      update public.game_rounds
         set status = 'REVEAL', outcome = 'CREW_WIN', ended_at = now()
       where id = live.id;
    elsif live.status in ('CLUES', 'DISCUSSION', 'VOTING') and (crew_here = 0 or imposters_here + crew_here < 3) then
      -- The same marking as abandon_game_round.
      update public.game_rounds
         set status = 'ENDED', ended_at = now(), abandoned_at = now()
       where id = live.id;
      update public.game_rooms
         set status = 'LOBBY'
       where id = p_room_id and status = 'PLAYING';
    elsif live.status = 'CLUES' then
      -- Who is left, and who of them still owes a clue this pass. The same
      -- predicate as game_round_turn, minus its check on the caller.
      select count(*),
             count(*) filter (
               where not exists (
                 select 1 from public.game_clues clue
                 where clue.round_id = live.id
                   and clue.user_id = seat.user_id
                   and clue.pass_no = live.current_pass
               )
             )
        into still_seated, still_owing
        from public.game_round_players seat
        where seat.round_id = live.id
          and seat.eliminated_at is null
          and exists (
            select 1 from public.game_room_players member
            where member.room_id = p_room_id and member.user_id = seat.user_id
          );

      -- An empty table has nobody owing anything, and nobody to play the next
      -- phase either; leave that round alone.
      if still_seated > 0 and still_owing = 0 then
        if live.current_pass < live.clue_passes then
          update public.game_rounds set current_pass = current_pass + 1 where id = live.id;
        elsif live.discussion_phase then
          update public.game_rounds set status = 'DISCUSSION' where id = live.id;
        else
          update public.game_rounds set status = 'VOTING' where id = live.id;
        end if;
      end if;
    elsif live.status = 'VOTING' then
      delete from public.game_votes
       where round_id = live.id
         and (voter_id = p_user_id or target_id = p_user_id);

      select count(*) into active
        from public.game_round_players seat
        where seat.round_id = live.id
          and seat.eliminated_at is null
          and exists (
            select 1 from public.game_room_players member
            where member.room_id = p_room_id and member.user_id = seat.user_id
          );

      select count(*) into ballots
        from public.game_votes
        where round_id = live.id;

      if active > 0 and ballots >= active then
        perform public.resolve_game_round(live.id);
      end if;
    elsif live.status = 'GUESSING' and live.caught_user_id = p_user_id then
      update public.game_rounds
         set status = 'REVEAL', outcome = 'CREW_WIN', ended_at = now()
       where id = live.id;
    end if;
  end if;

  if room_host <> p_user_id then
    return;
  end if;

  select user_id into successor
    from public.game_room_players
    where room_id = p_room_id
    -- Somebody whose screen is open now, before whoever has been here longest:
    -- the same window the lobby's dots use.
    order by (last_seen_at > now() - interval '20 seconds') desc, joined_at, user_id
    limit 1;

  if successor is null then
    update public.game_rooms
       set status = 'ENDED', ended_at = now()
     where id = p_room_id;
  else
    update public.game_rooms
       set host_id = successor
     where id = p_room_id;
  end if;
end;
$$;

comment on function public.depart_game_room(uuid, uuid) is
  'Internal. Removes a player from a room and settles what they leave behind: a round with no imposter or too few players, a clue pass they were last to owe, their live ballots, a pending guess, the host role.';

-- 3. Drawing a word. ----------------------------------------------------------
create or replace function public.draw_game_word(p_room_id uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  room_filter text;
  difficulty_cap text;
  allowed text[];
  drawn_word_id bigint;
  current_word_id bigint;
begin
  select category_filter, word_difficulty
    into room_filter, difficulty_cap
    from public.game_rooms
    where id = p_room_id
      and host_id = (select auth.uid())
      and status <> 'ENDED';

  if not found then
    raise exception 'Only the host of an active room can draw a word.';
  end if;

  -- A ceiling, not an exact match.
  allowed := case difficulty_cap
    when 'EASY' then array['EASY']
    when 'NORMAL' then array['EASY', 'NORMAL']
    else array['EASY', 'NORMAL', 'HARD']
  end;

  perform pg_advisory_xact_lock(hashtext(p_room_id::text));

  -- The word in play, or the last one played.
  select word_id into current_word_id
    from public.game_rounds
    where room_id = p_room_id
    order by round_no desc
    limit 1;

  select game_words.id
    into drawn_word_id
    from public.game_words
    where (room_filter is null or game_words.category = room_filter)
      and game_words.difficulty = any(allowed)
      and not exists (
        select 1
        from public.game_room_used_words
        where game_room_used_words.room_id = p_room_id
          and game_room_used_words.word_id = game_words.id
      )
    order by random()
    limit 1;

  if drawn_word_id is null then
    -- Every word these settings allow has been played, so those start over.
    -- Words from another category stay used.
    delete from public.game_room_used_words
      using public.game_words
      where game_room_used_words.room_id = p_room_id
        and game_words.id = game_room_used_words.word_id
        and (room_filter is null or game_words.category = room_filter)
        and game_words.difficulty = any(allowed);

    select game_words.id
      into drawn_word_id
      from public.game_words
      where (room_filter is null or game_words.category = room_filter)
        and game_words.difficulty = any(allowed)
      -- The last word again only when it is the only one there is.
      order by (game_words.id is not distinct from current_word_id), random()
      limit 1;
  end if;

  if drawn_word_id is null then
    raise exception 'No words are available for that category and difficulty.';
  end if;

  insert into public.game_room_used_words (room_id, word_id)
  values (p_room_id, drawn_word_id);

  return drawn_word_id;
end;
$$;

-- 4. The related-word hint, at the deal and at a swap. -------------------------
--
-- A swap that could only bring back the same word says so instead.
create or replace function public.reroll_game_word(p_round_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  round_room uuid;
  round record;
  drawn_id bigint;
  secret record;
  related text;
begin
  -- A round never changes room, so this can be read before either lock is held.
  select room_id into round_room from public.game_rounds where id = p_round_id;

  if not found then
    raise exception 'Only the host can swap the word, and only before the first clue.';
  end if;

  -- Room, then round: the order depart_game_room takes them in.
  perform pg_advisory_xact_lock(hashtext(round_room::text));
  perform pg_advisory_xact_lock(hashtext(p_round_id::text));

  select game_rounds.id, game_rounds.room_id, game_rounds.status,
         game_rounds.imposter_hint, game_rounds.current_pass, game_rounds.word_id
    into round
    from public.game_rounds
    join public.game_rooms on game_rooms.id = game_rounds.room_id
    where game_rounds.id = p_round_id
      and game_rooms.host_id = actor;

  if not found or round.status <> 'CLUES' or round.current_pass <> 1 then
    raise exception 'Only the host can swap the word, and only before the first clue.';
  end if;

  if exists (select 1 from public.game_clues where round_id = p_round_id) then
    raise exception 'Too late to swap the word -- someone has already given a clue.';
  end if;

  drawn_id := public.draw_game_word(round.room_id);

  if drawn_id = round.word_id then
    raise exception 'There is no other word in that category and difficulty.';
  end if;

  select word, decoy_word, category into secret
    from public.game_words where id = drawn_id;

  if round.imposter_hint = 'RELATED' then
    select other.word into related
      from public.game_words other
      where other.category = secret.category
        and other.id <> drawn_id
        and other.difficulty = any(case (select word_difficulty from public.game_rooms where id = round.room_id)
          when 'EASY' then array['EASY']
          when 'NORMAL' then array['EASY', 'NORMAL']
          else array['EASY', 'NORMAL', 'HARD']
        end)
      order by random() limit 1;
    related := coalesce(related, secret.category);
  end if;

  update public.game_rounds set word_id = drawn_id where id = p_round_id;

  update public.game_round_secrets
     set assigned_word = case
           when role = 'CREW' then secret.word
           when round.imposter_hint = 'DECOY' then secret.decoy_word
           else null
         end,
         category_hint_text = case
           when role = 'CREW' then null
           when round.imposter_hint = 'CATEGORY' then secret.category
           when round.imposter_hint = 'RELATED' then related
           else null
         end
   where round_id = p_round_id;
end;
$$;

create or replace function public.start_game_round(p_room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  room record;
  seated integer;
  next_number integer;
  new_round uuid;
  drawn_id bigint;
  secret record;
  related text;
begin
  if actor is null then
    raise exception 'You must be signed in.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_room_id::text));

  select id, status, imposter_hint, hide_roles, ban_repeat_clues, discussion_phase,
         imposter_final_guess, imposter_count, clue_passes
    into room
    from public.game_rooms
    where id = p_room_id
      and host_id = actor
      and status = 'LOBBY';

  if not found then
    raise exception 'Only the host can start a round, and only from the lobby.';
  end if;

  select count(*) into seated from public.game_room_players where room_id = p_room_id;

  if seated < 3 then
    raise exception 'A round needs at least 3 players.';
  end if;

  if room.imposter_count > seated - 2 then
    raise exception '% imposters needs at least % players.', room.imposter_count, room.imposter_count + 2;
  end if;

  drawn_id := public.draw_game_word(p_room_id);

  select word, decoy_word, category into secret
    from public.game_words where id = drawn_id;

  -- The RELATED rung: another word from the same category, which points at the
  -- right area without being nearly-right the way a decoy is. Falls back to the
  -- category name if the category somehow holds only this word, so the rung
  -- never silently degrades to no hint at all.
  if room.imposter_hint = 'RELATED' then
    select other.word into related
      from public.game_words other
      where other.category = secret.category
        and other.id <> drawn_id
        and other.difficulty = any(case (select word_difficulty from public.game_rooms where id = p_room_id)
          when 'EASY' then array['EASY']
          when 'NORMAL' then array['EASY', 'NORMAL']
          else array['EASY', 'NORMAL', 'HARD']
        end)
      order by random()
      limit 1;

    related := coalesce(related, secret.category);
  end if;

  select coalesce(max(round_no), 0) + 1 into next_number
    from public.game_rounds where room_id = p_room_id;

  insert into public.game_rounds (
    room_id, round_no, word_id, status,
    imposter_hint, hide_roles, ban_repeat_clues, discussion_phase,
    imposter_final_guess, imposter_count, clue_passes,
    decoy_mode, category_hint
  )
  values (
    p_room_id, next_number, drawn_id, 'CLUES',
    room.imposter_hint, room.hide_roles, room.ban_repeat_clues, room.discussion_phase,
    room.imposter_final_guess, room.imposter_count, room.clue_passes,
    room.imposter_hint = 'DECOY', room.imposter_hint = 'CATEGORY'
  )
  returning id into new_round;

  insert into public.game_round_players (round_id, user_id, turn_order)
  select new_round, user_id, row_number() over (order by random())
    from public.game_room_players
    where room_id = p_room_id;

  with chosen as (
    select user_id
      from public.game_round_players
      where round_id = new_round
      order by random()
      limit room.imposter_count
  )
  insert into public.game_round_secrets (round_id, user_id, role, assigned_word, category_hint_text)
  select
    new_round,
    seat.user_id,
    case when chosen.user_id is null then 'CREW' else 'IMPOSTER' end::public.game_player_role,
    case
      when chosen.user_id is null then secret.word
      when room.imposter_hint = 'DECOY' then secret.decoy_word
      else null
    end,
    case
      when chosen.user_id is null then null
      when room.imposter_hint = 'CATEGORY' then secret.category
      when room.imposter_hint = 'RELATED' then related
      else null
    end
  from public.game_round_players seat
  left join chosen on chosen.user_id = seat.user_id
  where seat.round_id = new_round;

  update public.game_rooms set status = 'PLAYING' where id = p_room_id;

  return new_round;
end;
$$;

-- 5. The final guess. ---------------------------------------------------------
--
-- "tshirt", "T shirt" and "t-shirt" are the same answer: case, spaces and
-- punctuation are not what the guess is about.
create or replace function public.submit_game_final_guess(p_round_id uuid, p_guess text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  round record;
  answer text;
  cleaned text := btrim(p_guess);
begin
  if actor is null then
    raise exception 'You must be signed in.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_round_id::text));

  select id, room_id, status, caught_user_id, word_id into round
    from public.game_rounds where id = p_round_id;

  if not found or round.status <> 'GUESSING' then
    raise exception 'This round is not waiting for a guess.';
  end if;

  -- depart_game_room forfeits the guess of a caught imposter who leaves, so
  -- this should be unreachable. It is checked anyway: the guess is the one
  -- write in the game that can flip an outcome by itself.
  if round.caught_user_id is distinct from actor
     or not public.is_game_room_member(round.room_id) then
    raise exception 'Only the caught imposter can guess.';
  end if;

  if char_length(cleaned) < 1 or char_length(cleaned) > 40 then
    raise exception 'Enter the word you think it was.';
  end if;

  select word into answer from public.game_words where id = round.word_id;

  update public.game_rounds
     set status = 'REVEAL',
         final_guess = cleaned,
         outcome = case when lower(regexp_replace(normalize(cleaned, nfkc), '[^[:alnum:]]', '', 'g'))
                             = lower(regexp_replace(normalize(answer, nfkc), '[^[:alnum:]]', '', 'g')) then 'IMPOSTER_WIN' else 'CREW_WIN' end,
         ended_at = now()
   where id = p_round_id;
end;
$$;

-- 6. Names and joining. -------------------------------------------------------
--
-- A name on a seat is shown to the whole room, so a missing one becomes the
-- seat's number rather than anything from the account. Seats already taken keep
-- the name they have.
create or replace function public.create_game_room(
  p_display_name text default null,
  p_decoy_mode boolean default false,
  p_category_hint boolean default false,
  p_imposter_final_guess boolean default true,
  p_imposter_count integer default 1,
  p_clue_passes integer default 1,
  p_max_players integer default 12,
  p_category_filter text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  seat_name text;
  new_room_id uuid;
  new_code text;
  attempts integer := 0;
begin
  if actor is null then
    raise exception 'You must be signed in to host a game.';
  end if;

  perform public.lock_enabled_game_account(actor);

  select coalesce(
    nullif(btrim(p_display_name), ''),
    nullif(btrim(profiles.display_name), ''),
    'Player 1'
  )
  into seat_name
  from public.profiles
  where profiles.id = actor;

  if seat_name is null then
    raise exception 'Your profile is not ready yet. Reload and try again.';
  end if;

  seat_name := left(seat_name, 40);

  update public.game_rooms
     set status = 'ENDED', ended_at = now()
   where host_id = actor
     and status <> 'ENDED';

  loop
    new_code := public.generate_game_room_code();

    begin
      insert into public.game_rooms (
        code, host_id, decoy_mode, category_hint, imposter_final_guess,
        imposter_count, clue_passes, max_players, category_filter
      )
      values (
        new_code, actor, p_decoy_mode, p_category_hint, p_imposter_final_guess,
        p_imposter_count, p_clue_passes, p_max_players,
        nullif(btrim(p_category_filter), '')
      )
      returning id into new_room_id;

      exit;
    exception when unique_violation then
      -- generate_game_room_code probes but does not reserve, so two hosts can
      -- still land on the same code between the probe and the insert. The
      -- partial unique index is the real guarantee; this just tries again.
      attempts := attempts + 1;
      if attempts >= 5 then
        raise exception 'Could not allocate a room code. Please try again.';
      end if;
    end;
  end loop;

  insert into public.game_room_players (room_id, user_id, display_name)
  values (new_room_id, actor, seat_name);

  return new_code;
end;
$$;

create or replace function public.join_game_room(
  p_code text,
  p_display_name text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  explicit_name text := left(nullif(btrim(p_display_name), ''), 40);
  seat_name text;
  found_room_id uuid;
  target_room record;
  seated integer;
begin
  if actor is null then
    raise exception 'You must be signed in to join a game.';
  end if;

  perform public.lock_enabled_game_account(actor);

  select coalesce(explicit_name, left(nullif(btrim(profiles.display_name), ''), 40))
  into seat_name
  from public.profiles
  where profiles.id = actor;

  if not found then
    raise exception 'Your profile is not ready yet. Reload and try again.';
  end if;

  select id
    into found_room_id
    from public.game_rooms
    where code = upper(btrim(p_code))
      and status <> 'ENDED';

  if not found then
    raise exception 'That code does not match a game that is waiting for players.';
  end if;

  -- Serialise joins for this room so two players cannot both read a seat count
  -- below the cap and both take the last seat -- and so a join cannot land in
  -- the middle of a deal.
  perform pg_advisory_xact_lock(hashtext(found_room_id::text));

  select id, code, status, max_players
    into target_room
    from public.game_rooms
    where id = found_room_id;

  if target_room.status = 'ENDED' then
    raise exception 'That code does not match a game that is waiting for players.';
  end if;

  -- The code is right, the moment is not. Somebody already in the game is let
  -- back to it.
  if target_room.status <> 'LOBBY' then
    if exists (
      select 1 from public.game_room_players
      where room_id = target_room.id and user_id = actor
    ) then
      return target_room.code;
    end if;
    raise exception 'A round is being played. Try again when it finishes.';
  end if;

  select count(*)
    into seated
    from public.game_room_players
    where room_id = target_room.id;

  if seated >= target_room.max_players
     and not exists (
       select 1
       from public.game_room_players
       where room_id = target_room.id
         and user_id = actor
     ) then
    raise exception 'That game is full.';
  end if;

  -- The lowest number nobody in the room is using.
  if seat_name is null then
    select 'Player ' || candidate into seat_name
      from generate_series(1, seated + 1) candidate
      where not exists (
        select 1 from public.game_room_players
        where room_id = target_room.id
          and lower(display_name) = 'player ' || candidate
      )
      order by candidate
      limit 1;
  end if;

  insert into public.game_room_players (room_id, user_id, display_name)
  values (target_room.id, actor, seat_name)
  on conflict (room_id, user_id)
  do update set
    -- A name you chose in the lobby survives re-opening the invite link. Only
    -- an explicit name overrides it.
    display_name = coalesce(explicit_name, public.game_room_players.display_name),
    last_seen_at = now();

  return target_room.code;
end;
$$;

-- `create or replace` keeps the grants. Restated so this file says who may call
-- what: the first two are only ever called by other functions.
revoke execute on function public.draw_game_word(uuid) from public, anon, authenticated;
revoke execute on function public.depart_game_room(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.game_room_version(uuid) from public, anon;
revoke execute on function public.reroll_game_word(uuid) from public, anon;
revoke execute on function public.start_game_round(uuid) from public, anon;
revoke execute on function public.submit_game_final_guess(uuid, text) from public, anon;
revoke execute on function public.create_game_room(text, boolean, boolean, boolean, integer, integer, integer, text) from public, anon;
revoke execute on function public.join_game_room(text, text) from public, anon;
grant execute on function public.game_room_version(uuid) to authenticated;
grant execute on function public.reroll_game_word(uuid) to authenticated;
grant execute on function public.start_game_round(uuid) to authenticated;
grant execute on function public.submit_game_final_guess(uuid, text) to authenticated;
grant execute on function public.create_game_room(text, boolean, boolean, boolean, integer, integer, integer, text) to authenticated;
grant execute on function public.join_game_room(text, text) to authenticated;
