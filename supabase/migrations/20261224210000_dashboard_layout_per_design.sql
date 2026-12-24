-- Every Overview design keeps an arrangement of its own (Settings > Dashboard).
-- The one in use stays where it was, in dashboard_cards and dashboard_options;
-- dashboard_options.otherDesigns holds the others as the viewer left them, each
-- with its cards, layout and detail. No row changes. An older image reads
-- options it does not know as none, and draws the default Overview.

-- The rules for one arrangement, moved here from the check so that the design in
-- use and the ones put away follow the same.
create function public.dashboard_arrangement_valid(arrangement jsonb)
returns boolean language sql immutable parallel safe set search_path = '' as $$
  select coalesce(case when jsonb_typeof(arrangement) = 'object' then
    (arrangement - array['cards','layout','widths','capDetail','recentCount','nextCount']) = '{}'
    and (not (arrangement ? 'capDetail') or arrangement->'capDetail' in ('"compact"', '"standard"', '"detailed"'))
    and (not (arrangement ? 'recentCount') or arrangement->'recentCount' in ('3', '4', '5', '6', '7', '8', '9', '10'))
    and (not (arrangement ? 'nextCount') or arrangement->'nextCount' in ('1', '2', '3', '4'))
    and case jsonb_typeof(arrangement->'cards')
      when 'array' then jsonb_array_length(arrangement->'cards') between 1 and 9
        and arrangement->'cards' <@ '["cap","climb","next","payday","earnings","history","periods","recent","clock"]'
        and (select count(distinct card) = count(*) from jsonb_array_elements(arrangement->'cards') as card)
      else not (arrangement ? 'cards')
    end
    and case jsonb_typeof(arrangement->'widths')
      when 'object' then ((arrangement->'widths') - array['cap','climb','next','payday','earnings','history','periods','recent','clock']) = '{}'
        and not jsonb_path_exists(arrangement->'widths', '$.* ? (@ != "auto" && @ != "pair" && @ != "full" || @.type() != "string")')
      else not (arrangement ? 'widths')
    end
    and case jsonb_typeof(arrangement->'layout')
      when 'object' then ((arrangement->'layout') - array['cap','climb','next','payday','earnings','history','periods','recent','clock']) = '{}'
      and case when jsonb_path_exists(arrangement->'layout', 'strict $.* ? (@.type() != "array")') then false
        else not jsonb_path_exists(arrangement->'layout', 'strict $.* ? (@.size() != 4)')
        and not jsonb_path_exists(arrangement->'layout', 'strict $.*[*] ? (@.type() != "number")')
        and not jsonb_path_exists(arrangement->'layout', 'strict $.*[*] ? (@ != @.floor())')
        and not jsonb_path_exists(arrangement->'layout', 'strict $.* ? (@[0] < 0 || @[1] < 0 || @[1] > 4000 || @[2] < 1 || @[3] < 1 || @[3] > 200 || @[0] + @[2] > 12)')
      end
      else not (arrangement ? 'layout')
    end
  else false end, false);
$$;
comment on function public.dashboard_arrangement_valid(jsonb) is
  'Whether this is one arrangement of the Overview cards, as dashboard_options_valid and src/lib/dashboard-options.ts accept it.';
-- The check runs it as whoever saves the profile, so they need it. It reads nothing but its argument.
revoke execute on function public.dashboard_arrangement_valid(jsonb) from public, anon, authenticated;
grant execute on function public.dashboard_arrangement_valid(jsonb) to authenticated, service_role;

alter table public.profiles
  drop constraint dashboard_options_valid,
  add constraint dashboard_options_valid check (case when jsonb_typeof(dashboard_options) = 'object' then
    octet_length(dashboard_options::text) <= 6000
    and (dashboard_options - array['design','widths','capDetail','recentCount','nextCount','earningsDefault','historyJobs','layout','otherDesigns']) = '{}'
    and (not (dashboard_options ? 'design') or dashboard_options->'design' in ('"classic"', '"clean"', '"bold"', '"flow"'))
    and (not (dashboard_options ? 'earningsDefault') or dashboard_options->'earningsDefault' in ('"remember"', '"week"', '"thisMonth"', '"payPeriod"'))
    and case jsonb_typeof(dashboard_options->'historyJobs')
      when 'array' then jsonb_array_length(dashboard_options->'historyJobs') <= 50
        and not jsonb_path_exists(dashboard_options->'historyJobs', '$[*] ? (@.type() != "string" || !(@ like_regex "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$" flag "i"))')
      else not (dashboard_options ? 'historyJobs')
    end
    and public.dashboard_arrangement_valid(dashboard_options - array['design','earningsDefault','historyJobs','otherDesigns'])
    and case jsonb_typeof(dashboard_options->'otherDesigns')
      when 'object' then ((dashboard_options->'otherDesigns') - array['classic','clean','bold','flow']) = '{}'
        and public.dashboard_arrangement_valid(coalesce(dashboard_options->'otherDesigns'->'classic', '{}'))
        and public.dashboard_arrangement_valid(coalesce(dashboard_options->'otherDesigns'->'clean', '{}'))
        and public.dashboard_arrangement_valid(coalesce(dashboard_options->'otherDesigns'->'bold', '{}'))
        and public.dashboard_arrangement_valid(coalesce(dashboard_options->'otherDesigns'->'flow', '{}'))
      else not (dashboard_options ? 'otherDesigns')
    end
  else false end);
