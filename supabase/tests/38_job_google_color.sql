\set ON_ERROR_STOP on

-- Pins 20261216120000. A job may claim Google events by their colour id, one
-- of Google's eleven, and its keyword list may run to 200 characters. Both ride
-- along with the job's owner-only access and the account export.

do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob constant uuid := '22222222-2222-2222-2222-222222222222';
  job uuid;
  touched integer; refused boolean; exported jsonb;
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', alice::text, true);

  insert into public.jobs (user_id, name) values (alice, 'Colour fixture') returning id into job;
  if (select google_color from public.jobs where id = job) is not null then raise exception 'a new job claimed a colour'; end if;

  -- ---- only Google's eleven colour ids ---------------------------------------------
  update public.jobs set google_color = 10 where id = job;
  get diagnostics touched = row_count;
  if touched <> 1 then raise exception 'Alice could not choose a colour'; end if;

  foreach touched in array array[0, 12, -1] loop
    refused := false;
    begin
      update public.jobs set google_color = touched where id = job;
    exception when check_violation then refused := true;
    end;
    if not refused then raise exception 'colour id % was accepted', touched; end if;
  end loop;

  -- ---- a keyword list fits in 200 characters, not more -------------------------------
  update public.jobs set google_keyword = rpad('[Teams], ITS, Help desk', 200, 'x') where id = job;
  get diagnostics touched = row_count;
  if touched <> 1 then raise exception 'a 200-character keyword list was refused'; end if;

  refused := false;
  begin
    update public.jobs set google_keyword = rpad('k', 201, 'x') where id = job;
  exception when check_violation then refused := true;
  end;
  if not refused then raise exception 'a 201-character keyword list was accepted'; end if;

  refused := false;
  begin
    update public.jobs set google_keyword = '   ' where id = job;
  exception when check_violation then refused := true;
  end;
  if not refused then raise exception 'a blank keyword was accepted'; end if;

  -- ---- it is in the export -------------------------------------------------------
  exported := public.export_account_data();
  if not exists (
    select 1 from jsonb_array_elements(exported->'jobs') entry
    where entry->>'id' = job::text and (entry->>'google_color')::smallint = 10
  ) then raise exception 'the account export omits google_color'; end if;

  -- ---- another user cannot change it ---------------------------------------------
  perform set_config('request.jwt.claim.sub', bob::text, true);
  update public.jobs set google_color = 11 where id = job;
  get diagnostics touched = row_count;
  if touched <> 0 then raise exception 'Bob changed Alice''s job colour claim'; end if;

  perform set_config('request.jwt.claim.sub', alice::text, true);
  update public.jobs set google_color = null where id = job;
  get diagnostics touched = row_count;
  if touched <> 1 then raise exception 'Alice could not clear her colour claim'; end if;

  delete from public.jobs where id = job;
end;
$$;

reset role;
