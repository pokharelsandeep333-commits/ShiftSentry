\set ON_ERROR_STOP on

-- Profile photos: one per user, private to their owner, WebP only and small,
-- stamped by the database's clock, closed to a disabled account or one without
-- the current agreement, in the export, and gone with the profile. Alice owns
-- the fixture; Bob must not see or touch it. Throwaway accounts carry the
-- disabled and no-agreement cases, so no shared fixture moves.

do $$
declare
  alice constant uuid := '11111111-1111-1111-1111-111111111111';
  bob constant uuid := '22222222-2222-2222-2222-222222222222';
  jade constant uuid := 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  kai constant uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  -- A real 1x1 WebP, 44 bytes.
  webp constant bytea := '\x52494646240000005745425056503820180000005001009d012a0100010001402625a400058c0000fea28000';
  png constant bytea := '\x89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489';
  stored timestamptz; seen integer; touched integer; refused boolean; exported jsonb;
begin
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', alice::text, true);

  -- ---- adding stamps the database's clock, whatever the caller sends ---------
  insert into public.profile_photos (user_id, image, updated_at, created_at) values (alice, webp, now() - interval '3 days', now() - interval '3 days');
  select updated_at into stored from public.profile_photos where user_id = alice;
  if stored <> now() then raise exception 'a photo kept a client-supplied timestamp of %', stored; end if;

  -- ---- one per user: replacing is an update, a second insert is refused ------
  refused := false;
  begin
    insert into public.profile_photos (user_id, image) values (alice, webp);
  exception when unique_violation then refused := true;
  end;
  if not refused then raise exception 'a second photo row was accepted'; end if;
  update public.profile_photos set image = webp, created_at = now() - interval '9 days' where user_id = alice;
  get diagnostics touched = row_count;
  if touched <> 1 then raise exception 'the owner could not replace their photo'; end if;
  select created_at into stored from public.profile_photos where user_id = alice;
  if stored < now() - interval '1 day' then raise exception 'an update rewrote created_at'; end if;

  -- ---- only WebP, only small -------------------------------------------------
  refused := false;
  begin
    update public.profile_photos set image = png where user_id = alice;
  exception when check_violation then refused := true;
  end;
  if not refused then raise exception 'a PNG was stored as a profile photo'; end if;
  refused := false;
  begin
    update public.profile_photos set content_type = 'image/svg+xml' where user_id = alice;
  exception when check_violation then refused := true;
  end;
  if not refused then raise exception 'an SVG content type was accepted'; end if;
  refused := false;
  begin
    update public.profile_photos set image = webp || decode(repeat('00', 200001), 'hex') where user_id = alice;
  exception when check_violation then refused := true;
  end;
  if not refused then raise exception 'a photo over 200 kB was accepted'; end if;

  -- ---- the export carries it --------------------------------------------------
  exported := public.export_account_data();
  if exported->'profilePhoto'->>'image_base64' is distinct from encode(webp, 'base64') or exported->'profilePhoto'->>'content_type' <> 'image/webp' then
    raise exception 'the account export omits the photo: %', exported->'profilePhoto';
  end if;
  -- This migration redefines the whole export; it must keep every column the
  -- one before it added (20261211120000 added google_whole_calendar).
  if position('google_whole_calendar' in pg_get_functiondef('public.export_account_data()'::regprocedure)) = 0 then
    raise exception 'the export lost jobs.google_whole_calendar';
  end if;

  -- ---- Bob sees nothing, changes nothing, and cannot plant one for Alice -----
  perform set_config('request.jwt.claim.sub', bob::text, true);
  select count(*) into seen from public.profile_photos;
  if seen <> 0 then raise exception 'Bob can read Alice''s photo'; end if;
  update public.profile_photos set image = webp where user_id = alice;
  get diagnostics touched = row_count;
  if touched <> 0 then raise exception 'Bob replaced Alice''s photo'; end if;
  delete from public.profile_photos where user_id = alice;
  get diagnostics touched = row_count;
  if touched <> 0 then raise exception 'Bob removed Alice''s photo'; end if;
  refused := false;
  begin
    insert into public.profile_photos (user_id, image) values (alice, webp);
  exception when insufficient_privilege or unique_violation then refused := true;
  end;
  if not refused then raise exception 'Bob wrote a photo row for Alice'; end if;
  exported := public.export_account_data();
  if exported->'profilePhoto' <> 'null'::jsonb then raise exception 'Bob''s export carries a photo: %', exported->'profilePhoto'; end if;

  -- ---- the owner removes it ----------------------------------------------------
  perform set_config('request.jwt.claim.sub', alice::text, true);
  delete from public.profile_photos where user_id = alice;
  get diagnostics touched = row_count;
  if touched <> 1 then raise exception 'the owner could not remove their photo'; end if;

  -- ---- a disabled account is locked out ---------------------------------------
  execute 'set local role postgres';
  perform set_config('request.jwt.claim.sub', '', true);
  insert into auth.users (id, email) values (jade, 'jade.photo@example.com');
  insert into public.legal_acceptances (user_id, version) values (jade, '2026-12-13.1');
  insert into public.profile_photos (user_id, image) values (jade, webp);
  update public.profiles set disabled_at = now() where id = jade;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', jade::text, true);
  select count(*) into seen from public.profile_photos;
  if seen <> 0 then raise exception 'a disabled account can still read its photo'; end if;
  update public.profile_photos set image = webp where user_id = jade;
  get diagnostics touched = row_count;
  if touched <> 0 then raise exception 'a disabled account can still replace its photo'; end if;
  execute 'set local role postgres';
  perform set_config('request.jwt.claim.sub', '', true);
  delete from public.profile_photos where user_id = jade;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', jade::text, true);
  refused := false;
  begin
    insert into public.profile_photos (user_id, image) values (jade, webp);
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'a disabled account can still add a photo'; end if;

  -- ---- no current agreement, no photo -------------------------------------------
  execute 'set local role postgres';
  perform set_config('request.jwt.claim.sub', '', true);
  insert into auth.users (id, email) values (kai, 'kai.photo@example.com');
  insert into public.legal_acceptances (user_id, version) values (kai, '2026-11-23.1');
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', kai::text, true);
  refused := false;
  begin
    insert into public.profile_photos (user_id, image) values (kai, webp);
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'an account that accepted only the superseded agreement added a photo'; end if;

  -- ---- the photo goes with the profile ------------------------------------------
  execute 'set local role postgres';
  perform set_config('request.jwt.claim.sub', '', true);
  insert into public.legal_acceptances (user_id, version) values (kai, '2026-12-13.1');
  insert into public.profile_photos (user_id, image) values (kai, webp);
  delete from public.profiles where id = kai;
  select count(*) into seen from public.profile_photos where user_id = kai;
  if seen <> 0 then raise exception 'deleting a profile left its photo behind'; end if;
  delete from auth.users where id = kai;
  delete from public.profiles where id = jade;
  delete from auth.users where id = jade;

  -- ---- anon has no access at all ----------------------------------------------
  execute 'set local role anon';
  refused := false;
  begin
    perform 1 from public.profile_photos;
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'anon can select from profile_photos'; end if;

  execute 'set local role postgres';
  raise notice 'photos: database clock, one per user, owner-only, WebP under 200 kB, locked when disabled or unagreed, exported, cascaded';
end;
$$;
