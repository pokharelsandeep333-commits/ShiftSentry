\set ON_ERROR_STOP on
begin;

-- A shift that stops following a Google event remembers which one, and whether
-- sync had made it (20261223150000). Every way of unlinking goes through this.
do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  desk constant uuid := 'c0000000-0000-4000-8000-000000000043';
  synced constant uuid := 'c0000000-0000-4000-8000-000000000143';
  typed constant uuid := 'c0000000-0000-4000-8000-000000000243';
  saved public.shifts%rowtype;
  exported jsonb;
begin
  insert into public.jobs (id, user_id, name) values (desk, alice, 'Memory desk');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', alice::text, true);
  insert into public.google_calendar_connections (user_id, google_email, refresh_token_ciphertext, scopes)
    values (alice, 'first@example.com', 'v1:x', '{}');
  insert into public.shifts (id, user_id, job_id, starts_at, ends_at, google_calendar_id, google_event_id, google_adopted) values
    (synced, alice, desk, '2031-01-06 14:00+00', '2031-01-06 18:00+00', 'primary', 'made', false),
    (typed, alice, desk, '2031-01-07 14:00+00', '2031-01-07 18:00+00', 'primary', 'typed', true);

  -- The patch every version of the app sends (UNLINKED_SHIFT).
  update public.shifts set google_calendar_id = null, google_event_id = null, google_adopted = false where job_id = desk;
  if (select array_agg((google_former_event_id, google_made)::text order by starts_at) from public.shifts where job_id = desk) <> array['(made,t)', '(typed,f)'] then
    raise exception 'unlinking did not remember the events';
  end if;

  -- Notes are not a change of hands, other times are.
  update public.shifts set notes = 'bring key' where id = synced;
  select * into saved from public.shifts where id = synced;
  if not saved.google_made then raise exception 'a note made the shift the user''s own'; end if;
  update public.shifts set ends_at = '2031-01-06 17:00+00' where id = synced;
  select * into saved from public.shifts where id = synced;
  if saved.google_made or saved.google_former_event_id <> 'made' then raise exception 'an edited shift is still sync''s, or forgot its event'; end if;

  exported := public.export_account_data();
  if not exists (select 1 from jsonb_array_elements(exported->'shifts') s where s->>'google_former_event_id' = 'typed' and s ? 'google_made') then
    raise exception 'the export leaves out the remembered event';
  end if;

  -- Linked again: the link says it all.
  update public.shifts set google_calendar_id = 'primary', google_event_id = 'made', google_adopted = true where id = synced;
  select * into saved from public.shifts where id = synced;
  if saved.google_made or saved.google_former_event_id is not null then raise exception 'a linked shift still remembers an event'; end if;

  -- A renewed connection keeps them. Another account, or none, forgets them.
  update public.google_calendar_connections set google_email = 'first@example.com', status = 'active' where user_id = alice;
  if (select google_former_event_id from public.shifts where id = typed) <> 'typed' then raise exception 'reconnecting forgot the event'; end if;
  update public.google_calendar_connections set google_email = 'second@example.com' where user_id = alice;
  if (select google_former_event_id from public.shifts where id = typed) is not null then raise exception 'another account kept the first one''s events'; end if;
  update public.shifts set google_calendar_id = null, google_event_id = null, google_adopted = false where id = synced;
  delete from public.google_calendar_connections where user_id = alice;
  if exists (select 1 from public.shifts where user_id = alice and google_former_event_id is not null) then raise exception 'disconnecting left an event id behind'; end if;
  if (select count(*) from public.shifts where job_id = desk) <> 2 then raise exception 'a shift is missing'; end if;
end $$;

-- Forgetting the event ids changes nothing else on a shift, also when the job has
-- been repriced since, the week is over its limit by now, or two weeks have passed.
do $$
declare
  dana constant uuid := '43000000-0000-4000-8000-000000000001';
  other constant uuid := '43000000-0000-4000-8000-000000000002';
  desk uuid; cafe uuid; way text; before jsonb; others jsonb;
  whole constant text := $q$select jsonb_agg(to_jsonb(s) - 'google_former_event_id' - 'updated_at' order by s.id) from public.shifts s where user_id = $1$q$;
begin
  set local role postgres;
  insert into auth.users (id, email) values (dana, 'dana43@example.com'), (other, 'other43@example.com');
  insert into public.legal_acceptances (user_id, version) select u, (select version from public.legal_versions order by published_at desc limit 1) from unnest(array[dana, other]) u;
  insert into public.jobs (user_id, name, hourly_rate_cents, tax_rate_basis_points) values (other, 'Elsewhere', 1900, 700) returning id into cafe;
  insert into public.shifts (user_id, job_id, starts_at, ends_at, google_calendar_id, google_event_id, google_adopted, notes) values (other, cafe, '2031-02-03 14:00+00', '2031-02-03 18:00+00', 'primary', 'theirs', true, 'theirs');
  update public.shifts set google_calendar_id = null, google_event_id = null, google_adopted = false where user_id = other;
  select jsonb_agg(to_jsonb(s) order by s.id) into others from public.shifts s where user_id = other;

  insert into public.jobs (user_id, name, hourly_rate_cents, tax_rate_basis_points) values (dana, 'Desk', 1575, 1250) returning id into desk;
  insert into public.job_deductions (job_id, name, rate_basis_points) values (desk, 'Dues', 150);

  foreach way in array array['switch', 'disconnect'] loop
    insert into public.google_calendar_connections (user_id, google_email, refresh_token_ciphertext, scopes) values (dana, 'one@example.com', 'v1:x', '{}');
    delete from public.shifts where user_id = dana;
    insert into public.shifts (user_id, job_id, starts_at, ends_at, google_calendar_id, google_event_id, google_adopted, notes) values
      (dana, desk, now() - interval '14 days', now() - interval '14 days' + interval '260 minutes', 'primary', 'worked', true, 'typed, worked'),
      (dana, desk, '2031-02-03 14:50+00', '2031-02-03 19:10+00', 'primary', 'a', true, 'bring key'),
      (dana, desk, '2031-02-04 14:00+00', '2031-02-04 22:00+00', 'primary', 'b', false, null);
    update public.shifts set google_calendar_id = null, google_event_id = null, google_adopted = false where user_id = dana;
    if (select count(google_former_event_id) from public.shifts where user_id = dana) <> 3 then raise exception '%: setup remembered no events', way; end if;
    -- Priced as they were, not as the job is now, and over both limits.
    update public.jobs set hourly_rate_cents = 2500, tax_rate_basis_points = 0, weekly_limit_minutes = 60 where id = desk;
    update public.job_deductions set rate_basis_points = 900 where job_id = desk;
    update public.profiles set global_weekly_limit_minutes = 60 where id = dana;
    execute whole into before using dana;

    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub', dana::text, true);
    if way = 'switch' then update public.google_calendar_connections set google_email = 'two@example.com' where user_id = dana;
    end if;
    execute 'set local role postgres';
    if way = 'disconnect' then
      execute 'set local role authenticated';
      delete from public.google_calendar_connections where user_id = dana;
      execute 'set local role postgres';
    end if;

    if exists (select 1 from public.shifts where user_id = dana and google_former_event_id is not null) then raise exception '%: an event id is left', way; end if;
    execute format('select 1 where (%s) = $2', whole) into way using dana, before;
    if way is null then raise exception 'forgetting the event ids changed a time, a job, pay or a note'; end if;
    delete from public.google_calendar_connections where user_id = dana;
    update public.profiles set global_weekly_limit_minutes = null where id = dana;
    update public.jobs set hourly_rate_cents = 1575, tax_rate_basis_points = 1250, weekly_limit_minutes = null where id = desk;
  end loop;
  if (select jsonb_agg(to_jsonb(s) order by s.id) from public.shifts s where user_id = other) <> others then raise exception 'somebody else''s shifts changed'; end if;

  -- An account with remembered events and a connection can still be deleted.
  insert into public.google_calendar_connections (user_id, google_email, refresh_token_ciphertext, scopes) values (dana, 'one@example.com', 'v1:x', '{}');
  update public.shifts set google_calendar_id = 'primary', google_event_id = 'a' where user_id = dana and notes = 'bring key';
  update public.shifts set google_calendar_id = null, google_event_id = null where user_id = dana and notes = 'bring key';
  -- As Supabase Auth does it: nobody is signed in.
  perform set_config('request.jwt.claim.sub', '', true);
  delete from auth.users where id = dana;
  if exists (select 1 from public.shifts where user_id = dana) then raise exception 'deleting the account left shifts'; end if;
  raise notice 'forgetting the event ids changes no time, job, pay or note, on worked, repriced and over-limit shifts';
end $$;

rollback;
