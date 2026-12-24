-- The Overview layout a viewer arranged on the canvas (Settings > Dashboard):
-- dashboard_options.layout holds, per card, its column, row, width and height on
-- a grid of twelve columns (src/lib/dashboard-layout.ts). Left out, the design
-- places the cards as before, so nobody's Overview changes and no row does. The
-- two lists of shifts can also be any length up to their longest, because the
-- height of a card decides it. The rest of the check is unchanged from
-- 20261224080000. An older image reads options it does not know as none, and
-- draws the default Overview.
alter table public.profiles
  drop constraint dashboard_options_valid,
  add constraint dashboard_options_valid check (case when jsonb_typeof(dashboard_options) = 'object' then
    octet_length(dashboard_options::text) <= 3000
    and (dashboard_options - array['design','widths','capDetail','recentCount','nextCount','earningsDefault','historyJobs','layout']) = '{}'
    and (not (dashboard_options ? 'design') or dashboard_options->'design' in ('"classic"', '"clean"', '"bold"', '"flow"'))
    and (not (dashboard_options ? 'capDetail') or dashboard_options->'capDetail' in ('"compact"', '"standard"', '"detailed"'))
    and (not (dashboard_options ? 'recentCount') or dashboard_options->'recentCount' in ('3', '4', '5', '6', '7', '8', '9', '10'))
    and (not (dashboard_options ? 'nextCount') or dashboard_options->'nextCount' in ('1', '2', '3', '4'))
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
    and case jsonb_typeof(dashboard_options->'layout')
      when 'object' then ((dashboard_options->'layout') - array['cap','climb','next','payday','earnings','history','periods','recent','clock']) = '{}'
      and case when jsonb_path_exists(dashboard_options->'layout', 'strict $.* ? (@.type() != "array")') then false
        else not jsonb_path_exists(dashboard_options->'layout', 'strict $.* ? (@.size() != 4)')
        and not jsonb_path_exists(dashboard_options->'layout', 'strict $.*[*] ? (@.type() != "number")')
        and not jsonb_path_exists(dashboard_options->'layout', 'strict $.*[*] ? (@ != @.floor())')
        and not jsonb_path_exists(dashboard_options->'layout', 'strict $.* ? (@[0] < 0 || @[1] < 0 || @[1] > 4000 || @[2] < 1 || @[3] < 1 || @[3] > 200 || @[0] + @[2] > 12)')
      end
      else not (dashboard_options ? 'layout')
    end
  else false end);
