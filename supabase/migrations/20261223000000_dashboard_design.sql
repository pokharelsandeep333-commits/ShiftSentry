-- Overview has a new default design; dashboard_options.design is 'bold' for
-- its ink-panel version or 'classic' for the previous design. No key means the
-- default, so existing accounts get the new design without a data change. The rest of the check is unchanged from
-- 20261215051023. The column is already in get_session_context() and
-- export_account_data(), so neither changes.
alter table public.profiles
  drop constraint dashboard_options_valid,
  add constraint dashboard_options_valid check (case when jsonb_typeof(dashboard_options) = 'object' then
    octet_length(dashboard_options::text) <= 3000
    and (dashboard_options - array['design','widths','capDetail','recentCount','nextCount','earningsDefault','historyJobs']) = '{}'
    and (not (dashboard_options ? 'design') or dashboard_options->'design' in ('"bold"', '"classic"'))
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
