\set ON_ERROR_STOP on

-- Pins 20261211120000. A job may claim every event of one Google calendar,
-- which needs that calendar named: the claim cannot be set without one, and
-- the calendar cannot be cleared from under it (Disconnect clears both). The
-- flag rides along with the job's owner-only access and the account export.

do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob constant uuid := '22222222-2222-2222-2222-222222222222';
  job uuid;
  touched integer; refused boolean; exported jsonb;
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', alice::text, true);

  insert into public.jobs (user_id, name) values (alice, 'Whole calendar fixture') returning id into job;
  if (select google_whole_calendar from public.jobs where id = job) then raise exception 'a new job claimed a whole calendar'; end if;

  -- ---- the claim needs a calendar ----------------------------------------------
  refused := false;
  begin
    update public.jobs set google_whole_calendar = true where id = job;
  exception when check_violation then refused := true;
  end;
  if not refused then raise exception 'a job claimed a whole calendar without naming one'; end if;

  update public.jobs set google_calendar_id = 'sling@import.calendar.google.com', google_whole_calendar = true where id = job;
  get diagnostics touched = row_count;
  if touched <> 1 then raise exception 'Alice could not claim a named calendar'; end if;

  refused := false;
  begin
    update public.jobs set google_calendar_id = null where id = job;
  exception when check_violation then refused := true;
  end;
  if not refused then raise exception 'the calendar was cleared from under a whole-calendar claim'; end if;

  -- ---- it is in the export -------------------------------------------------------
  exported := public.export_account_data();
  if not exists (
    select 1 from jsonb_array_elements(exported->'jobs') entry
    where entry->>'id' = job::text and (entry->>'google_whole_calendar')::boolean
  ) then raise exception 'the account export omits google_whole_calendar'; end if;

  -- ---- another user cannot change it ---------------------------------------------
  perform set_config('request.jwt.claim.sub', bob::text, true);
  update public.jobs set google_whole_calendar = false where id = job;
  get diagnostics touched = row_count;
  if touched <> 0 then raise exception 'Bob changed Alice''s whole-calendar claim'; end if;

  -- ---- Disconnect clears both together ---------------------------------------------
  perform set_config('request.jwt.claim.sub', alice::text, true);
  update public.jobs set google_sync = false, google_sync_ignored = '{}', google_calendar_id = null, google_whole_calendar = false where id = job;
  get diagnostics touched = row_count;
  if touched <> 1 then raise exception 'clearing the calendar and the claim together was refused'; end if;

  delete from public.jobs where id = job;
end;
$$;

reset role;
