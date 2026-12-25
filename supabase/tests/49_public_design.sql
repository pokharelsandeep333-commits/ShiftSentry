\set ON_ERROR_STOP on
begin;

-- The site's design (20261225223000): everyone reads it, signed out included,
-- nobody but the server changes it, and there is exactly one.

insert into auth.users(id,email) values ('49000000-0000-4000-8000-000000000001','design-reader@example.com');

-- Fails unless the statement is refused with this SQLSTATE.
create function pg_temp.refused(label text, statement text, code text) returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate <> code then raise exception '%: expected %, got % (%)', label, code, sqlstate, sqlerrm; end if;
    return;
  end;
  raise exception '% was accepted', label;
end;
$$;

do $$
declare
  visitor text;
begin
  if (select array_agg(public_design) from public.site_settings) <> array['new'] then raise exception 'the site does not start on the new design'; end if;

  perform pg_temp.refused('a second row', 'insert into public.site_settings default values', '23505');
  perform pg_temp.refused('a second row under another key', 'insert into public.site_settings (id) values (false)', '23514');
  perform pg_temp.refused('an unknown design', 'update public.site_settings set public_design = ''old''', '23514');
  perform pg_temp.refused('no design', 'update public.site_settings set public_design = null', '23502');

  update public.site_settings set public_design = 'current';
  foreach visitor in array array['anon', 'authenticated'] loop
    perform set_config('role', visitor, true);
    perform set_config('request.jwt.claim.sub', case visitor when 'anon' then '' else '49000000-0000-4000-8000-000000000001' end, true);
    if (select public_design from public.site_settings) is distinct from 'current' then raise exception '% can not read the design', visitor; end if;
    perform pg_temp.refused(visitor || ' reading when it changed', 'select updated_at from public.site_settings', '42501');
    perform pg_temp.refused(visitor || ' changing the design', 'update public.site_settings set public_design = ''new''', '42501');
    perform pg_temp.refused(visitor || ' adding a row', 'insert into public.site_settings (public_design) values (''new'')', '42501');
    perform pg_temp.refused(visitor || ' deleting the row', 'delete from public.site_settings', '42501');
    perform set_config('role', 'postgres', true);
  end loop;
  raise notice 'site design: starts on the new one, readable signed out, changed only by the server';
end;
$$;

reset role;
rollback;
