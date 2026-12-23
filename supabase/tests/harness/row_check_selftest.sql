-- Tests the check in row_check.sql, by doing to the example rows what a careless
-- migration would do, and then what a careful one would. Changes nothing: every
-- case is rolled back.
create function pg_temp.try(p_what text, p_sql text, p_expect text) returns void language plpgsql as $$
declare
  found text;
begin
  begin
    perform row_check.start();
    execute p_sql;
    select string_agg(format('%s: %s', name, problem), '; ') into found from row_check.problems();
    raise exception using errcode = 'P0099';
  exception when sqlstate 'P0099' then
    null; -- undoes the case
  end;
  if p_expect is null and found is not null then
    raise exception 'row check: "%" is harmless but was reported: %', p_what, found;
  elsif p_expect is not null and coalesce(found, '') !~ p_expect then
    raise exception 'row check: "%" was not caught. Reported: %', p_what, coalesce(found, 'nothing');
  end if;
end;
$$;

do $$
begin
  perform pg_temp.try('delete one shift', $q$delete from public.shifts where notes = 'Next spring'$q$, 'public.shifts: 1 of its 4 existing');
  perform pg_temp.try('update that matches no row here', $q$update public.profiles set display_name = left(display_name, 100) where length(display_name) > 100$q$, 'public.profiles: UPDATE ran');
  perform pg_temp.try('change with triggers switched off', $q$set local session_replication_role = replica; update public.shifts set net_cents = net_cents + 1$q$, 'public.shifts: 4 of its 4 existing');
  perform pg_temp.try('delete that cascades', $q$delete from public.jobs where name = 'nobody has this'; delete from auth.users where email = 'ines@example.com'$q$, 'public.profiles: DELETE ran');
  perform pg_temp.try('empty a table', $q$truncate public.week_notes$q$, 'public.week_notes: TRUNCATE ran');
  perform pg_temp.try('drop a table', $q$drop table public.week_notes$q$, 'public.week_notes: the table was dropped, with 1 row');
  perform pg_temp.try('drop a column', $q$alter table public.shifts drop column notes$q$, 'public.shifts: the column notes was dropped');
  perform pg_temp.try('a new type that rounds', $q$alter table public.break_periods alter column created_at type date$q$, 'public.break_periods: 1 of its 1 existing');
  perform pg_temp.try('a data change inside a do block', $q$do 'begin update public.jobs set color = lower(color); end'$q$, 'public.jobs: UPDATE ran');

  perform pg_temp.try('new column, table, rule and function', $q$
    alter table public.shifts add column unpaid_minutes integer not null default 0;
    alter table public.shifts add constraint unpaid_minutes_valid check (unpaid_minutes >= 0);
    create table public.example (id uuid primary key, user_id uuid references public.profiles(id));
    create index on public.shifts (job_id);
    revoke all on public.jobs from anon;
    create function public.tidy() returns void language sql as 'delete from public.week_notes';
  $q$, null);
  perform pg_temp.try('a wider type', $q$alter table public.break_periods alter column weekly_limit_minutes type bigint$q$, null);
  perform pg_temp.try('a rename', $q$alter table public.week_notes rename column body to note; alter table public.week_notes rename to notes_by_week$q$, null);
  perform pg_temp.try('new rows', $q$insert into public.game_words (word, decoy_word, category) values ('Example one', 'Example two', 'Examples')$q$, null);
end;
$$;
