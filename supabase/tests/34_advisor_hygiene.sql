\set ON_ERROR_STOP on

-- Pins 20261206120000.
--
-- 1. Every foreign key in public has an index whose leading columns are the
--    key's columns. This covers the two the advisor found and any future one,
--    so an unindexed key fails here before it reaches the advisor.
-- 2. generate_game_room_code is internal: neither anon nor authenticated may
--    call it, and create_game_room, its one caller, still hands out a code.

do $$
declare
  missing text;
begin
  select string_agg(format('%s (%s)', c.conrelid::regclass, c.conname), ', ' order by c.conrelid::regclass::text, c.conname)
    into missing
    from pg_constraint c
   where c.contype = 'f'
     and c.connamespace = 'public'::regnamespace
     and not exists (
       select 1
         from pg_index i
        where i.indrelid = c.conrelid
          -- The index's first N key columns, as a set, are the FK's N columns.
          and (select array_agg(k order by k) from unnest((i.indkey::int2[])[0:cardinality(c.conkey) - 1]) as k)
            = (select array_agg(k order by k) from unnest(c.conkey) as k)
     );

  if missing is not null then
    raise exception 'foreign keys with no covering index: %', missing;
  end if;
  raise notice 'every public foreign key has a covering index';
end;
$$;

do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  refused boolean;
  code text;
begin
  if has_function_privilege('authenticated', 'public.generate_game_room_code()', 'execute') then
    raise exception 'LEAK: authenticated still holds EXECUTE on generate_game_room_code';
  end if;
  if has_function_privilege('anon', 'public.generate_game_room_code()', 'execute') then
    raise exception 'LEAK: anon holds EXECUTE on generate_game_room_code';
  end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', alice::text, true);

  refused := false;
  begin
    perform public.generate_game_room_code();
  exception when insufficient_privilege then
    refused := true;
  end;
  if not refused then raise exception 'LEAK: a signed-in user called generate_game_room_code directly'; end if;
  raise notice 'direct call to generate_game_room_code refused';

  -- Hosting still allocates a code through it, as the owner. Creating a room
  -- ends the host's other live rooms, so the block undoes itself by raising a
  -- private SQLSTATE once the check has passed.
  begin
    code := public.create_game_room('Alice');
    if code !~ '^[ABCDEFGHJKMNPQRSTVWXYZ23456789]{6}$' then
      raise exception 'create_game_room returned a bad code %', code;
    end if;
    raise exception using errcode = 'SS001', message = 'undo';
  exception when sqlstate 'SS001' then
    null;
  end;
  raise notice 'create_game_room still allocates a code as the owner';
end;
$$;
