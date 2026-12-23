-- Delete game rooms 30 days after their game ended.
--
-- A finished game cannot be opened again: its invite code is released, its page
-- only says that it has been closed, and nothing moves a room out of ENDED (see
-- 20260930120000). Its rows stayed for good all the same. This removes them once
-- they are 30 days old, the age at which audit entries go too.
--
-- Only an ended room is ever picked. One that nobody ends is ended by
-- cleanup_stale_game_rooms() after two idle hours, and the 30 days start there.
--
-- What goes with a room is what the foreign keys say: its seats, used words,
-- rounds, and each round's cards, clues and votes. Nothing outside the game
-- refers to a room, so accounts, jobs and shifts cannot be reached from here.
--
-- This migration deletes nothing itself. The first run does.
create function public.delete_old_game_rooms()
returns integer
language plpgsql
security definer
set search_path = ''
-- An account deletion locks some of the same rows, in another order. Giving up
-- quickly lets it through, and the rooms are still here for tomorrow's run.
set lock_timeout = '500ms'
as $$
declare
  deleted integer;
begin
  delete from public.game_rooms
   where status = 'ENDED'
     and ended_at < now() - interval '30 days';

  get diagnostics deleted = row_count;
  return deleted;
end;
$$;

comment on function public.delete_old_game_rooms() is
  'Deletes game rooms that ended more than 30 days ago, with everything played in them. Maintenance only.';

-- Only the scheduled job, which runs as its owner. The service role has no use for it.
revoke execute on function public.delete_old_game_rooms() from public, anon, authenticated, service_role;

-- Once a day, ten minutes after a run of the job that ends idle rooms. A
-- database without pg_cron warns instead of failing the release, as in
-- 20260907152000.
do $$
begin
  execute $cmd$
    select cron.schedule(
      'shiftsentry-delete-old-game-rooms',
      '40 9 * * *',
      'select public.delete_old_game_rooms()'
    )
  $cmd$;

  raise notice 'Scheduled shiftsentry-delete-old-game-rooms daily at 09:40 UTC.';
exception when others then
  raise warning 'Could not schedule the deletion of old game rooms: %. delete_old_game_rooms() still exists and can be scheduled from the Supabase dashboard.', sqlerrm;
end;
$$;
