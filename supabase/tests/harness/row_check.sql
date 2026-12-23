-- Watches what a migration does to rows that are already in the database.
--
-- scripts/run-sql-tests.sh runs start() before a migration and problems()
-- after it, on a database that has rows in it. problems() lists every table
-- whose existing rows were removed or changed. Adding rows, columns, tables,
-- rules or functions is fine and is not listed.
--
-- Two nets, because each one misses something:
--   * a copy of every table, compared with the table afterwards. It sees any
--     changed value, however it was changed, but only in the test's own rows.
--   * a trigger that notes every UPDATE, DELETE and TRUNCATE. It fires even
--     when the statement matches none of the test's rows, which is the case
--     the copy cannot see: production may well have rows that do match.
create schema row_check;

create table row_check.tables (tbl oid primary key, name text not null, copy text not null);
create table row_check.cols (tbl oid, attnum smallint, name text not null, primary key (tbl, attnum));
create table row_check.statements (name text not null, op text not null);

create function row_check.note() returns trigger language plpgsql as $$
begin
  insert into row_check.statements values (tg_argv[0], tg_op);
  return null;
end;
$$;

-- Tables and columns are tracked by their internal numbers, so a rename is
-- followed instead of being mistaken for a drop.
create function row_check.start() returns void language plpgsql as $$
declare
  t record;
begin
  perform row_check.stop();
  for t in
    select c.oid as tbl, c.oid::regclass::text as ref, format('%s.%s', n.nspname, c.relname) as name,
           format('copy_%s', c.oid) as copy
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and n.nspname in ('public', 'auth')
  loop
    insert into row_check.tables values (t.tbl, t.name, t.copy);
    insert into row_check.cols
      select attrelid, attnum, attname from pg_attribute
      where attrelid = t.tbl and attnum > 0 and not attisdropped;
    execute format('create table row_check.%I as table %s', t.copy, t.ref);
    execute format(
      'create trigger row_check before update or delete or truncate on %s for each statement execute function row_check.note(%L)',
      t.ref, t.name);
  end loop;
end;
$$;

create function row_check.stop() returns void language plpgsql as $$
declare
  t record;
begin
  for t in select * from row_check.tables loop
    execute format('drop table row_check.%I', t.copy);
    if exists (select 1 from pg_class where oid = t.tbl) then
      execute format('drop trigger if exists row_check on %s', t.tbl::regclass);
    end if;
  end loop;
  truncate row_check.tables, row_check.cols, row_check.statements;
end;
$$;

create function row_check.problems() returns table (name text, problem text) language plpgsql as $$
declare
  t record;
  before_list text;
  after_list text;
  total bigint;
  lost bigint;
begin
  for t in select * from row_check.tables order by row_check.tables.name loop
    name := t.name;
    execute format('select count(*) from row_check.%I', t.copy) into total;
    if not exists (select 1 from pg_class where oid = t.tbl) then
      problem := format('the table was dropped, with %s row(s) in it', total);
      return next;
      continue;
    end if;

    for problem in
      select format('the column %s was dropped', c.name) from row_check.cols c
      join pg_attribute a on a.attrelid = c.tbl and a.attnum = c.attnum
      where c.tbl = t.tbl and a.attisdropped order by c.attnum
    loop
      return next;
    end loop;

    for problem in
      select format('%s ran on it %s time(s)', s.op, count(*)) from row_check.statements s
      where s.name = t.name group by s.op order by s.op
    loop
      return next;
    end loop;

    -- Compared as text, so a new column type is fine as long as every value
    -- still reads the same.
    select string_agg(format('%I::text', c.name), ', ' order by c.attnum),
           string_agg(format('%I::text', a.attname), ', ' order by c.attnum)
      into before_list, after_list
      from row_check.cols c
      join pg_attribute a on a.attrelid = c.tbl and a.attnum = c.attnum and not a.attisdropped
      where c.tbl = t.tbl;
    continue when before_list is null;
    execute format(
      'select count(*) from (select row(%s)::text from row_check.%I except all select row(%s)::text from %s) gone',
      before_list, t.copy, after_list, t.tbl::regclass) into lost;
    if lost > 0 then
      problem := format('%s of its %s existing row(s) were removed or changed', lost, total);
      return next;
    end if;
  end loop;
end;
$$;
