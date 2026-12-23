-- A shift that stops following a Google event remembers which one it was.
--
-- Turning a job's sync off, or changing its keywords, unlinks its shifts. Nothing
-- said afterwards which event a shift had followed, or whether sync had made it.
-- So when sync came back, an event that had moved in the meantime became a second
-- shift beside the first, and the shifts sync had made were taken for typed ones
-- and never followed Google again.
--
-- Two columns keep that, and one trigger fills them, so every way of unlinking a
-- shift is covered, also from an older version of the app. Shifts already saved
-- keep the defaults: whatever happened to them before, sync goes on treating the
-- unlinked ones as typed by hand, which it never changes.
--
-- The privacy policy says that disconnecting removes the stored Google
-- identifiers. The second trigger does that for the remembered ones too, and when
-- another Google account takes the place of the first.

alter table public.shifts
  add column google_former_event_id text
    constraint shifts_google_former_event_id_length check (char_length(google_former_event_id) <= 1024),
  add column google_made boolean not null default false;

comment on column public.shifts.google_former_event_id is
  'For a shift with no Google link: the event it last followed, so sync finds it again. Written by remember_google_link.';
comment on column public.shifts.google_made is
  'For a shift with no Google link: sync made it, and its times and job are unchanged since. Written by remember_google_link.';

create function public.remember_google_link() returns trigger
language plpgsql set search_path = '' as $$
declare
  as_it_was constant boolean := (new.starts_at, new.ends_at, new.job_id) is not distinct from (old.starts_at, old.ends_at, old.job_id);
begin
  if new.google_event_id is not null then
    -- Linked: the link itself says which event, and google_adopted who made it.
    new.google_former_event_id := null;
    new.google_made := false;
  elsif old.google_event_id is not null then
    new.google_former_event_id := old.google_event_id;
    new.google_made := as_it_was and not old.google_adopted;
  elsif not as_it_was then
    -- Changed by hand, so from now on it is the user's own.
    new.google_made := false;
  end if;
  return new;
end;
$$;
revoke execute on function public.remember_google_link() from public, anon, authenticated;

create trigger shifts_remember_google_link
  before update of google_event_id, starts_at, ends_at, job_id on public.shifts
  for each row execute function public.remember_google_link();

create function public.forget_former_google_events() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.shifts set google_former_event_id = null
    where user_id = old.user_id and google_former_event_id is not null;
  return null;
end;
$$;
revoke execute on function public.forget_former_google_events() from public, anon, authenticated;

create trigger google_connections_forget_events after delete on public.google_calendar_connections
  for each row execute function public.forget_former_google_events();
create trigger google_connections_forget_events_on_switch after update of google_email on public.google_calendar_connections
  for each row when (old.google_email is distinct from new.google_email)
  execute function public.forget_former_google_events();

-- The export lists columns by name. This is the definition of 20261216120000 with
-- the two new shift columns.
create or replace function public.export_account_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := (select auth.uid()); result jsonb;
begin
  if actor is null or not exists(select 1 from public.profiles where id = actor) then raise exception 'Sign in to export your account.'; end if;

  -- One statement, so two parallel requests cannot both take the last export.
  -- A new minute starts a fresh window; the same transaction is not counted
  -- twice. SQLSTATE PT429 makes PostgREST answer HTTP 429.
  insert into public.account_export_claims as claim (user_id, window_started_at, used, last_xact)
  values (actor, now(), 1, pg_current_xact_id())
  on conflict (user_id) do update set
    used = case
      when claim.last_xact = excluded.last_xact then claim.used
      when claim.window_started_at <= now() - interval '1 minute' then 1
      else claim.used + 1 end,
    window_started_at = case
      when claim.last_xact <> excluded.last_xact and claim.window_started_at <= now() - interval '1 minute' then now()
      else claim.window_started_at end,
    last_xact = excluded.last_xact
  where claim.last_xact = excluded.last_xact
     or claim.window_started_at <= now() - interval '1 minute'
     or claim.used < 3;
  if not found then
    raise exception 'Too many downloads. Wait a minute and try again.' using errcode = 'PT429';
  end if;

  select jsonb_build_object(
    'schemaVersion', 1, 'exportedAt', now(),
    'profile', (select to_jsonb(p) from (select id,email,display_name,role,time_zone,week_starts_on,date_format,time_format,hours_format,dashboard_cards,dashboard_options,global_weekly_limit_minutes,disabled_at,deletion_pending_at,created_at,updated_at from public.profiles where id = actor) p),
    'jobs', coalesce((select jsonb_agg(to_jsonb(j) order by j.id) from (select id,user_id,name,color,weekly_limit_minutes,hourly_rate_cents,tax_rate_basis_points,archived_at,google_keyword,google_color,google_calendar_id,google_whole_calendar,google_sync,google_sync_ignored,pay_schedule,pay_interval_weeks,pay_anchor_date,pay_month_day,payday_offset_days,created_at,updated_at from public.jobs where user_id = actor) j),'[]'::jsonb),
    'deductions', coalesce((select jsonb_agg(to_jsonb(d) order by d.id) from (select d.id,d.job_id,d.name,d.rate_basis_points,d.created_at,d.updated_at from public.job_deductions d join public.jobs j on j.id = d.job_id where j.user_id = actor) d),'[]'::jsonb),
    'shifts', coalesce((select jsonb_agg(to_jsonb(s) order by s.id) from (select id,user_id,job_id,starts_at,ends_at,notes,hourly_rate_cents,tax_rate_basis_points,deductions_snapshot,gross_cents,tax_cents,deduction_cents,net_cents,google_calendar_id,google_event_id,google_adopted,google_former_event_id,google_made,created_at,updated_at from public.shifts where user_id = actor) s),'[]'::jsonb),
    'shiftTimer', (select to_jsonb(t) from (select job_id,started_at,shift_id from public.shift_timers where user_id = actor) t),
    'breakPeriods', coalesce((select jsonb_agg(to_jsonb(b) order by b.start_date) from (select id,user_id,start_date,end_date,weekly_limit_minutes,label,created_at,updated_at from public.break_periods where user_id = actor) b),'[]'::jsonb),
    'profilePhoto', (select to_jsonb(f) from (select content_type, encode(image, 'base64') as image_base64, updated_at from public.profile_photos where user_id = actor) f),
    'weekNotes', coalesce((select jsonb_agg(to_jsonb(n) order by n.week_start) from (select id,user_id,week_start,body,created_at,updated_at from public.week_notes where user_id = actor) n),'[]'::jsonb),
    'agreements', coalesce((select jsonb_agg(to_jsonb(a) order by a.accepted_at) from (select version,accepted_at from public.legal_acceptances where user_id = actor) a),'[]'::jsonb),
    'calendarSettings', (select to_jsonb(c) from (select google_email,scopes,selected_calendar_ids,status,created_at,updated_at from public.google_calendar_connections where user_id = actor) c),
    'gameMemberships', coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from (select id,room_id,display_name,joined_at,last_seen_at from public.game_room_players where user_id = actor) m),'[]'::jsonb),
    'gameParticipation', coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from (select id,round_id,turn_order,eliminated_at from public.game_round_players where user_id = actor) p),'[]'::jsonb),
    'gameClues', coalesce((select jsonb_agg(to_jsonb(c) order by c.id) from (select id,round_id,pass_no,clue,created_at from public.game_clues where user_id = actor) c),'[]'::jsonb),
    'gameVotes', coalesce((select jsonb_agg(to_jsonb(v) order by v.id) from (select id,round_id,target_id,created_at from public.game_votes where voter_id = actor) v),'[]'::jsonb),
    'hostedRooms', coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from (select id,status,decoy_mode,category_hint,imposter_final_guess,imposter_count,clue_passes,max_players,category_filter,imposter_hint,hide_roles,ban_repeat_clues,discussion_phase,word_difficulty,created_at,updated_at,ended_at from public.game_rooms where host_id = actor) r),'[]'::jsonb),
    'gameFinalGuesses', coalesce((select jsonb_agg(to_jsonb(g) order by g.id) from (select id,final_guess,ended_at from public.game_rounds where caught_user_id = actor and final_guess is not null) g),'[]'::jsonb),
    'supportNotes', coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at) from (select id,body,created_at from public.admin_user_notes where user_id = actor) s),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;

revoke execute on function public.export_account_data() from public, anon;
grant execute on function public.export_account_data() to authenticated;
