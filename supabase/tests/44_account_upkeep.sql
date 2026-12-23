\set ON_ERROR_STOP on
begin;

-- The profile's email follows the sign-in email, and a missing profile comes back
-- for its owner only (20261223160000).
do $$
declare
  owner_id constant uuid := '44000000-0000-4000-8000-000000000001';
  other_id constant uuid := '44000000-0000-4000-8000-000000000002';
  gone_id constant uuid := '44000000-0000-4000-8000-000000000003';
  refused boolean := false;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (owner_id, 'before@example.com', jsonb_build_object('full_name', repeat('n', 150))), (other_id, 'other@example.com', '{}');

  update auth.users set email = 'after@example.com' where id = owner_id;
  if (select email from public.profiles where id = owner_id) <> 'after@example.com' then raise exception 'the profile kept the old sign-in email'; end if;
  if (select email from public.profiles where id = other_id) <> 'other@example.com' then raise exception 'another profile changed too'; end if;

  -- The user still cannot write it.
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  begin update public.profiles set email = 'mine@example.com' where id = owner_id; exception when others then refused := true; end;
  if not refused then raise exception 'a user changed their own profile email'; end if;
  -- An existing row is left as it is.
  perform public.restore_own_profile();
  set local role postgres;
  perform set_config('request.jwt.claim.sub', '', true);
  update public.profiles set time_zone = 'Asia/Kathmandu' where id = owner_id;
  delete from public.profiles where id = other_id;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  perform public.restore_own_profile();
  set local role postgres;
  if (select time_zone from public.profiles where id = owner_id) <> 'Asia/Kathmandu' then raise exception 'an existing profile was replaced'; end if;
  if exists (select 1 from public.profiles where id = other_id) then raise exception 'a profile came back for someone else'; end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', other_id::text, true);
  perform public.restore_own_profile();
  if (select email from public.profiles where id = other_id) <> 'other@example.com' then raise exception 'the missing profile did not come back'; end if;
  perform set_config('request.jwt.claim.sub', gone_id::text, true);
  perform public.restore_own_profile();
  set local role postgres;
  if exists (select 1 from public.profiles where id = gone_id) then raise exception 'a deleted account got a profile'; end if;
  if has_function_privilege('anon', 'public.restore_own_profile()', 'execute') then raise exception 'signed-out callers can run it'; end if;
end $$;

rollback;
