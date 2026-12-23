import { UNLINKED_SHIFT } from "@/lib/google/unlink";
import { logFailure } from "@/lib/log-failure";
import { seriesIdOf, withEventIgnored, withSeriesIgnored } from "@/lib/google-sync-plan";
import type { ShiftDeletion } from "@/lib/shift-deletion";
import type { createServerSupabaseClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createServerSupabaseClient>>;

/**
 * Puts a synced shift's event on its job's ignore list, so sync will not add
 * it again. True when there was nothing to remember or it was remembered.
 */
export async function forgetGoogleEvent(supabase: Client, userId: string, shiftId: string) {
  const { data: linked, error: linkedError } = await supabase.from("shifts").select("job_id,google_calendar_id,google_event_id,jobs(google_sync_ignored)").eq("id", shiftId).eq("user_id", userId).maybeSingle();
  if (linkedError) { logFailure("google-ignore.read", linkedError); return false; }
  if (!linked?.google_calendar_id || !linked.google_event_id) return true;
  const ignored = withEventIgnored(linked.jobs?.google_sync_ignored ?? [], linked.google_calendar_id, linked.google_event_id);
  const { error } = await supabase.from("jobs").update({ google_sync_ignored: ignored }).eq("id", linked.job_id).eq("user_id", userId);
  if (error) logFailure("google-ignore.save", error);
  return !error;
}

/**
 * Stops a repeating Google event syncing into its job: the series goes on the
 * job's ignore list, and its other upcoming shifts go with it. Deleting one
 * occurrence only ever ignored that occurrence, so a weekly event kept coming
 * back as sync's eight-week window reached each new week. Occurrences that have
 * started are history and stay; a hand-typed shift that sync adopted is only
 * unlinked, never deleted. The shift itself is deleted by `removeShift`.
 */
async function stopGoogleSeries(supabase: Client, userId: string, shiftId: string) {
  const { data: linked, error: linkedError } = await supabase.from("shifts").select("job_id,google_calendar_id,google_event_id,jobs(google_sync_ignored)").eq("id", shiftId).eq("user_id", userId).maybeSingle();
  if (linkedError) { logFailure("google-ignore.read", linkedError); return false; }
  if (!linked?.google_calendar_id || !linked.google_event_id) return true;
  const seriesId = seriesIdOf({ id: linked.google_event_id });
  if (!seriesId) return forgetGoogleEvent(supabase, userId, shiftId);

  const ignored = withSeriesIgnored(linked.jobs?.google_sync_ignored ?? [], linked.google_calendar_id, seriesId);
  const { error } = await supabase.from("jobs").update({ google_sync_ignored: ignored }).eq("id", linked.job_id).eq("user_id", userId);
  if (error) { logFailure("google-series.stop", error); return false; }

  const { data: upcoming, error: listError } = await supabase.from("shifts").select("id,google_event_id,google_adopted").eq("user_id", userId).eq("job_id", linked.job_id).neq("id", shiftId).not("google_event_id", "is", null).gt("starts_at", new Date().toISOString());
  if (listError) { logFailure("google-series.stop", listError); return false; }
  const siblings = (upcoming ?? []).filter((row) => row.google_event_id && seriesIdOf({ id: row.google_event_id }) === seriesId);
  const removeIds = siblings.filter((row) => !row.google_adopted).map((row) => row.id);
  const unlinkIds = siblings.filter((row) => row.google_adopted).map((row) => row.id);
  const removed = removeIds.length ? await supabase.from("shifts").delete().in("id", removeIds).eq("user_id", userId) : null;
  if (removed?.error) { logFailure("google-series.stop", removed.error); return false; }
  const unlinked = unlinkIds.length ? await supabase.from("shifts").update(UNLINKED_SHIFT).in("id", unlinkIds).eq("user_id", userId) : null;
  if (unlinked?.error) { logFailure("google-series.stop", unlinked.error); return false; }
  return true;
}

/**
 * Deletes one of the viewer's shifts through the RLS client. A synced shift
 * the user deletes stays deleted: its event -- or, when they choose, every
 * occurrence of its repeating event -- goes on the job's ignore list first, so
 * the next Google sync does not add it back. True when the shift is gone,
 * which includes one that already was.
 */
export async function removeShift(supabase: Client, userId: string, { id, series }: ShiftDeletion) {
  const remembered = series ? await stopGoogleSeries(supabase, userId, id) : await forgetGoogleEvent(supabase, userId, id);
  if (!remembered) return false;
  const { error } = await supabase.from("shifts").delete().eq("id", id).eq("user_id", userId);
  if (error) logFailure("shift.delete", error);
  return !error;
}
