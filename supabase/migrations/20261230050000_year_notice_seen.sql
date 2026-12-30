-- The year story's pop-up, shown from January 1 until it is played or put off,
-- is remembered beside the milestone cards: 'year:2026'. Only the list of ids
-- the column may hold grows, so every stored row still passes, and an older
-- image keeps such an id without reading anything into it.
create or replace function public.milestone_ids_valid(ids text[])
returns boolean language sql immutable parallel safe set search_path = '' as $$
  select coalesce(
    cardinality(ids) <= 60 and array_ndims(ids) is not distinct from case when cardinality(ids) > 0 then 1 end
    and not exists (select 1 from unnest(ids) as id where id is null or id !~ '^((shifts|hours):[0-9]{1,5}|week:[0-9]{4}-[0-9]{2}-[0-9]{2}|year:[0-9]{4})$'),
  false);
$$;
revoke execute on function public.milestone_ids_valid(text[]) from public, anon, authenticated;
grant execute on function public.milestone_ids_valid(text[]) to authenticated, service_role;

comment on column public.profiles.milestones_seen is
  'Ids of the milestone cards this person closed, and of the years whose story they were told about, so each shows once. Written by closeMilestones (src/app/actions/work.ts).';
