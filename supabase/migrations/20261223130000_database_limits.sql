-- Limits the database keeps by itself, whichever way a row arrives.
--
-- Every limit here is far above real use, and every saved row passed when this was
-- written. Nothing here changes a row that is already saved.


-- 1. How many rows one account may keep.
--
-- Counted once per statement, after it, so a bulk insert costs one count, and an
-- upsert that only updates an existing row is not an addition. The lock makes two
-- statements at the same moment count one after the other. Only inserts are
-- counted: whatever is already saved can always be edited.
create function public.enforce_row_limit() returns trigger
language plpgsql set search_path = '' as $$
declare
  owner_column constant text := tg_argv[0];
  row_limit constant integer := tg_argv[1]::integer;
  over_limit boolean;
begin
  execute format(
    'select count(pg_advisory_xact_lock(hashtextextended(%L || owner::text, 0)))
       from (select distinct %I as owner from added order by 1) owners',
    'row_limit:' || tg_table_name || ':', owner_column);
  execute format(
    'select exists (select 1 from %I.%I kept where kept.%3$I in (select %3$I from added)
       group by kept.%3$I having count(*) > $1)',
    tg_table_schema, tg_table_name, owner_column) into over_limit using row_limit;
  if over_limit then
    raise exception '%', tg_argv[2] using errcode = 'check_violation';
  end if;
  return null;
end;
$$;

comment on function public.enforce_row_limit() is
  'Statement trigger: (owner column, most rows per owner, message). Counts after an insert.';
revoke execute on function public.enforce_row_limit() from public, anon, authenticated;

create trigger jobs_row_limit after insert on public.jobs
  referencing new table as added for each statement
  execute function public.enforce_row_limit('user_id', '100', 'You can keep up to 100 jobs.');
create trigger job_deductions_row_limit after insert on public.job_deductions
  referencing new table as added for each statement
  execute function public.enforce_row_limit('job_id', '20', 'A job can have up to 20 deductions.');
create trigger shifts_row_limit after insert on public.shifts
  referencing new table as added for each statement
  execute function public.enforce_row_limit('user_id', '20000', 'You can keep up to 20,000 shifts.');
create trigger week_notes_row_limit after insert on public.week_notes
  referencing new table as added for each statement
  execute function public.enforce_row_limit('user_id', '5000', 'You can keep up to 5,000 week notes.');
create trigger break_periods_row_limit after insert on public.break_periods
  referencing new table as added for each statement
  execute function public.enforce_row_limit('user_id', '500', 'You can keep up to 500 break periods.');


-- 2. How long a text may be, spaces included.
--
-- These bound what is stored. The app's own limits are shorter.
alter table public.profiles
  add constraint profiles_display_name_length check (char_length(display_name) <= 100),
  add constraint profiles_time_zone_length check (char_length(time_zone) <= 64);
alter table public.week_notes
  add constraint week_notes_body_length check (char_length(body) <= 4000);
alter table public.break_periods
  add constraint break_periods_label_length check (char_length(label) <= 200);
alter table public.jobs
  add constraint jobs_google_keyword_length check (char_length(google_keyword) <= 400),
  add constraint jobs_google_sync_ignored_size check (octet_length(google_sync_ignored::text) <= 200000);
alter table public.google_calendar_connections
  add constraint google_connections_refresh_token_length check (char_length(refresh_token_ciphertext) <= 4000),
  add constraint google_connections_access_token_length check (char_length(access_token_ciphertext) <= 4000),
  add constraint google_connections_scopes_size check (octet_length(scopes::text) <= 8000),
  add constraint google_connections_calendar_ids_size check (octet_length(selected_calendar_ids::text) <= 32000),
  add constraint google_connections_sync_issues_size check (octet_length(sync_issues::text) <= 16000);

-- A name arrives with the sign-up, from Google or GitHub. One past the new limit
-- must be cut short, not stop the account from being made.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, left(nullif(new.raw_user_meta_data ->> 'full_name', ''), 100));
  return new;
end;
$$;


-- 3. Dates and time zones the app can draw.
--
-- The pay date range is the job form's. The others leave more than a century
-- either way.
alter table public.shifts
  add constraint shifts_date_range check (starts_at >= timestamptz '1900-01-01 00:00+00' and ends_at < timestamptz '2200-01-01 00:00+00');
alter table public.jobs
  add constraint jobs_pay_anchor_date_range check (pay_anchor_date between date '2000-01-01' and date '2100-12-31');
alter table public.week_notes
  add constraint week_notes_date_range check (week_start between date '1900-01-01' and date '2199-12-31');

create function public.require_known_time_zone() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- The names in this view, less two folders and a placeholder browsers do not
  -- know. It is read only when the zone changes.
  if not exists (
    select 1 from pg_catalog.pg_timezone_names zones
    where lower(zones.name) = lower(new.time_zone)
      and zones.name !~* '^(posix|right)/' and zones.name <> 'Factory'
  ) then
    raise exception 'Choose a valid time zone.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.require_known_time_zone() from public, anon, authenticated;

create trigger profiles_require_known_time_zone before update of time_zone on public.profiles
  for each row when (new.time_zone is distinct from old.time_zone)
  execute function public.require_known_time_zone();


-- 4. When a row was made is the database's to say.
--
-- A created_at sent by a signed-in caller is ignored. The server's own connection
-- can set it.
create function public.keep_created_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.created_at := case when tg_op = 'INSERT' then now() else old.created_at end;
  end if;
  return new;
end;
$$;
revoke execute on function public.keep_created_at() from public, anon, authenticated;

create trigger profiles_keep_created_at before update of created_at on public.profiles
  for each row execute function public.keep_created_at();
create trigger jobs_keep_created_at before insert or update of created_at on public.jobs
  for each row execute function public.keep_created_at();
create trigger shifts_keep_created_at before insert or update of created_at on public.shifts
  for each row execute function public.keep_created_at();


-- 5. Only the table rights the app uses.
--
-- Each right below is one the app uses, on top of row security. Signed-out pages
-- read no table but legal_versions, and sign-up fills profiles through a trigger
-- that runs as its owner.
revoke all on public.profiles, public.jobs, public.shifts, public.job_deductions, public.audit_events
  from public, anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.jobs, public.shifts to authenticated;
-- A deduction keeps its job. Adding one again with the same id corrects the other two.
grant select, insert, delete, update (name, rate_basis_points) on public.job_deductions to authenticated;
-- Row security shows it to administrators only.
grant select on public.audit_events to authenticated;
