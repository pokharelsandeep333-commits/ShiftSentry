\set ON_ERROR_STOP on
begin;

-- The two nights a year the clocks change, as the app now stores them
-- (localToInstant in src/lib/time.ts). In Chicago they go forward at 2:00 AM on
-- Sun Mar 14, 2027 and back at 2:00 AM on Sun Nov 7, 2027. The triggers must
-- count and pay the same hours the form shows before Save.
insert into auth.users(id,email) values ('39000000-0000-4000-8000-000000000001','clock-change@example.com');
insert into public.legal_acceptances(user_id,version) values ('39000000-0000-4000-8000-000000000001','2026-12-13.1');
update public.profiles set time_zone = 'America/Chicago', week_starts_on = 0, global_weekly_limit_minutes = 240
  where id = '39000000-0000-4000-8000-000000000001';

do $$
declare
  owner_id constant uuid := '39000000-0000-4000-8000-000000000001';
  -- Sat Mar 13, 8 PM to 2 AM. The skipped 2 AM is the instant the clock reads 3.
  spring_start constant timestamptz := '2027-03-13 20:00'::timestamp at time zone 'America/Chicago';
  spring_end constant timestamptz := '2027-03-14 08:00+00';
  -- Sat Nov 6, 6 PM to the second 1:30 AM.
  fall_start constant timestamptz := '2027-11-06 18:00'::timestamp at time zone 'America/Chicago';
  fall_end constant timestamptz := '2027-11-07 07:30+00';
  desk_id uuid;
  spring_id uuid;
  fall_id uuid;
  saved public.shifts%rowtype;
begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  insert into public.jobs (user_id, name, hourly_rate_cents) values (owner_id, 'Desk', 2000) returning id into desk_id;

  -- PostgreSQL reads the skipped time as the app does: forward, never back.
  if ('2027-03-14 02:00'::timestamp at time zone 'America/Chicago') <> spring_end then raise exception 'the skipped hour reads differently here'; end if;

  -- Six real hours: four in the week that ends that night, two in the next. The
  -- cap is four hours a week, so it fits exactly, and a minute less refuses it.
  insert into public.shifts (user_id, job_id, starts_at, ends_at) values (owner_id, desk_id, spring_start, spring_end) returning id into spring_id;
  select * into saved from public.shifts where id = spring_id;
  if saved.gross_cents <> 12000 then raise exception 'six hours at $20 paid % cents', saved.gross_cents; end if;
  delete from public.shifts where id = spring_id;
  update public.profiles set global_weekly_limit_minutes = 239 where id = owner_id;
  begin
    insert into public.shifts (user_id, job_id, starts_at, ends_at) values (owner_id, desk_id, spring_start, spring_end);
    raise exception 'a week one minute over its cap was accepted';
  exception when sqlstate 'SH001' then
    if sqlerrm not like '%global weekly limit%' then raise; end if;
  end;

  -- Eight and a half real hours in autumn: six before midnight, two and a half after.
  update public.profiles set global_weekly_limit_minutes = 360 where id = owner_id;
  insert into public.shifts (user_id, job_id, starts_at, ends_at) values (owner_id, desk_id, fall_start, fall_end) returning id into fall_id;
  select * into saved from public.shifts where id = fall_id;
  if saved.gross_cents <> 17000 then raise exception 'eight and a half hours at $20 paid % cents', saved.gross_cents; end if;

  -- Saving only a note, with the times the form now sends back, changes neither.
  update public.shifts set notes = 'Closed up', starts_at = fall_start, ends_at = fall_end where id = fall_id;
  select * into saved from public.shifts where id = fall_id;
  if saved.gross_cents <> 17000 or saved.ends_at <> fall_end then raise exception 'a note changed the hours of an autumn shift'; end if;
end;
$$;

rollback;
