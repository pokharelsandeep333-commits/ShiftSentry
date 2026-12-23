-- The rows a new migration meets: a made-up account that uses everything, two
-- more to play the game with, and one that signed up and never came back.
--
-- This describes the database as it was after 20261223020000, the newest
-- migration when this check was added, and it is loaded at exactly that point.
-- Leave it as it is when the schema moves on. Later migrations have to cope
-- with these rows, the way they have to cope with production's.
insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-4000-8000-000000000001', 'maya@example.com', '{"full_name": "Maya Example"}'),
  ('a0000000-0000-4000-8000-000000000002', 'theo@example.com', '{}'),
  ('a0000000-0000-4000-8000-000000000003', 'ines@example.com', '{}'),
  ('a0000000-0000-4000-8000-000000000004', 'noor@example.com', '{}');
insert into auth.sessions (id, user_id) values
  ('a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001');
insert into auth.refresh_tokens (token, user_id, session_id) values
  ('example', 'a0000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001');

insert into public.legal_acceptances (user_id, version) values
  ('a0000000-0000-4000-8000-000000000001', '2026-11-23.1'),
  ('a0000000-0000-4000-8000-000000000001', '2026-12-13.1'),
  ('a0000000-0000-4000-8000-000000000002', '2026-12-13.1'),
  ('a0000000-0000-4000-8000-000000000003', '2026-12-13.1');

update public.profiles set
  display_name = 'Maya Example', time_zone = 'America/Chicago', global_weekly_limit_minutes = 1200,
  date_format = 'iso', time_format = '24h', hours_format = 'decimal',
  dashboard_options = '{"design": "clean", "recentCount": 5}'
  where id = 'a0000000-0000-4000-8000-000000000001';

insert into public.jobs (id, user_id, name, color, weekly_limit_minutes, hourly_rate_cents, tax_rate_basis_points,
    google_keyword, google_calendar_id, google_sync, google_sync_ignored, google_whole_calendar, google_color,
    pay_schedule, pay_interval_weeks, pay_anchor_date, payday_offset_days) values
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Library desk', '#2563EB', 600, 1437, 1050,
    'library, desk', 'work@example.com', true, '{ignored-event}', true, 7, 'every_n_weeks', 2, '2026-11-01', 5);
insert into public.jobs (id, user_id, name, hourly_rate_cents, pay_schedule, pay_month_day, archived_at) values
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Cafe', 1150, 'monthly_day', 31, '2026-12-01');
insert into public.job_deductions (job_id, name, rate_basis_points) values
  ('b0000000-0000-4000-8000-000000000001', 'Union dues', 125),
  ('b0000000-0000-4000-8000-000000000001', 'Parking', 75);

insert into public.break_periods (user_id, start_date, end_date, weekly_limit_minutes, label) values
  ('a0000000-0000-4000-8000-000000000001', '2026-12-16', '2027-01-04', 2400, 'Winter break');

-- Across a daylight-saving change, over midnight, and still to come.
insert into public.shifts (user_id, job_id, starts_at, ends_at, notes, google_calendar_id, google_event_id, google_adopted) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', '2026-11-01 05:00+00', '2026-11-01 09:17+00', 'Clock change', null, null, false),
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', '2026-11-13 23:30+00', '2026-11-14 07:15+00', null, 'work@example.com', 'event-1', true),
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000002', '2026-11-20 15:00+00', '2026-11-20 19:00+00', '', null, null, false),
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', '2027-03-14 06:00+00', '2027-03-14 10:00+00', 'Next spring', 'work@example.com', 'event-2', false);
insert into public.shift_timers (user_id, job_id) values
  ('a0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001');
insert into public.week_notes (user_id, week_start, body) values
  ('a0000000-0000-4000-8000-000000000001', '2026-11-08', 'Swapped with Theo');
insert into public.profile_photos (user_id, image) values
  ('a0000000-0000-4000-8000-000000000001', '\x524946460000000057454250');

insert into public.google_calendar_connections (user_id, google_email, refresh_token_ciphertext, access_token_ciphertext, access_token_expires_at, scopes, sync_issues) values
  ('a0000000-0000-4000-8000-000000000001', 'maya@example.com', 'example', 'example', '2026-12-23 12:00+00', '{calendar.readonly}', '[{"reason": "over your weekly limit"}]');
insert into public.google_sync_claims (user_id, claimed_at) values
  ('a0000000-0000-4000-8000-000000000001', '2026-12-23 11:00+00');
insert into public.account_export_claims (user_id, window_started_at, used, last_xact) values
  ('a0000000-0000-4000-8000-000000000001', '2026-12-23 11:00+00', 2, pg_current_xact_id());

insert into public.audit_events (actor_id, target_user_id, action, metadata) values
  ('a0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'PASSWORD_RESET_SENT', '{"example": true}');
insert into public.admin_user_notes (user_id, author_id, body) values
  ('a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'Asked about exports');
insert into public.site_announcements (message, tone, created_by) values
  ('Example announcement', 'warning', 'a0000000-0000-4000-8000-000000000002');

-- One finished game round.
insert into public.game_rooms (id, code, host_id, status) values
  ('c0000000-0000-4000-8000-000000000001', 'ABCDEF', 'a0000000-0000-4000-8000-000000000001', 'LOBBY');
insert into public.game_room_players (room_id, user_id, display_name)
  select 'c0000000-0000-4000-8000-000000000001', id, split_part(email, '@', 1) from public.profiles where email <> 'noor@example.com';
insert into public.game_room_used_words (room_id, word_id)
  select 'c0000000-0000-4000-8000-000000000001', min(id) from public.game_words;
insert into public.game_rounds (id, room_id, round_no, word_id, status, decoy_mode, category_hint, imposter_final_guess, imposter_count, clue_passes, ended_at, caught_user_id, final_guess, outcome)
  select 'd0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 1, min(id), 'ENDED', false, true, true, 1, 1, now(),
    'a0000000-0000-4000-8000-000000000003', 'lantern', 'CREW_WIN' from public.game_words;
insert into public.game_round_players (round_id, user_id, turn_order)
  select 'd0000000-0000-4000-8000-000000000001', user_id, row_number() over (order by user_id) from public.game_room_players;
insert into public.game_round_secrets (round_id, user_id, role, assigned_word, category_hint_text) values
  ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'CREW', 'lantern', null),
  ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'CREW', 'lantern', null),
  ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003', 'IMPOSTER', null, 'Objects');
insert into public.game_clues (round_id, user_id, pass_no, clue)
  select 'd0000000-0000-4000-8000-000000000001', user_id, 1, 'bright' from public.game_room_players;
insert into public.game_votes (round_id, voter_id, target_id) values
  ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000003');

-- A table nobody put a row in would be a blind spot, so refuse one.
do $$
declare
  t record;
  filled boolean;
begin
  for t in select oid::regclass as ref from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' loop
    execute format('select exists (select 1 from %s)', t.ref) into filled;
    if not filled then
      raise exception 'existing_rows.sql puts no row in %', t.ref;
    end if;
  end loop;
end;
$$;
