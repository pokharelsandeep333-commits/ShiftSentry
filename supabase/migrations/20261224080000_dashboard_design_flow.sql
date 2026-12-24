-- A fourth Overview design: dashboard_options.design may now also be 'flow'.
-- The default stays 'classic' and no row changes, so everyone keeps the design
-- they have. The rest of the check is unchanged from 20261223020000. An older
-- image reads 'flow' as no choice and draws Classic.
alter table public.profiles
  drop constraint dashboard_options_valid,
  add constraint dashboard_options_valid check (case when jsonb_typeof(dashboard_options) = 'object' then
    octet_length(dashboard_options::text) <= 3000
    and (dashboard_options - array['design','widths','capDetail','recentCount','nextCount','earningsDefault','historyJobs']) = '{}'
    and (not (dashboard_options ? 'design') or dashboard_options->'design' in ('"classic"', '"clean"', '"bold"', '"flow"'))
    and (not (dashboard_options ? 'capDetail') or dashboard_options->'capDetail' in ('"compact"', '"standard"', '"detailed"'))
    and (not (dashboard_options ? 'recentCount') or dashboard_options->'recentCount' in ('3', '5', '10'))
    and (not (dashboard_options ? 'nextCount') or dashboard_options->'nextCount' in ('1', '3', '4'))
    and (not (dashboard_options ? 'earningsDefault') or dashboard_options->'earningsDefault' in ('"remember"', '"week"', '"thisMonth"', '"payPeriod"'))
    and case jsonb_typeof(dashboard_options->'widths')
      when 'object' then ((dashboard_options->'widths') - array['cap','climb','next','payday','earnings','history','periods','recent','clock']) = '{}'
      and not jsonb_path_exists(dashboard_options->'widths', '$.* ? (@ != "auto" && @ != "pair" && @ != "full" || @.type() != "string")')
      else not (dashboard_options ? 'widths')
    end
    and case jsonb_typeof(dashboard_options->'historyJobs')
      when 'array' then jsonb_array_length(dashboard_options->'historyJobs') <= 50
        and not jsonb_path_exists(dashboard_options->'historyJobs', '$[*] ? (@.type() != "string" || !(@ like_regex "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$" flag "i"))')
      else not (dashboard_options ? 'historyJobs')
    end
  else false end);
