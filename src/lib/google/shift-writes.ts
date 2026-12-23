import "server-only";
import { refusalOf } from "@/lib/refusal";
import type { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ShiftWrites, WriteOutcome } from "./apply-plan";
import { UNLINKED_SHIFT } from "./unlink";

type Client = Awaited<ReturnType<typeof createServerSupabaseClient>>;
type Answer = { data: { id: string }[] | null; error: { message: string; code?: string } | null };

/**
 * No answer rather than a refusal: a lost connection or a timeout (no code), or
 * a database that is unreachable, restarting or out of connections. Such a write
 * may even have gone through, so nothing is concluded from it.
 */
const NO_ANSWER = /^(?:$|PGRST0|08|40|53|57)/;

async function outcomeOf(query: PromiseLike<Answer>): Promise<WriteOutcome> {
  const { data, error } = await query;
  if (!error) return { rows: data?.length ?? 0 };
  return NO_ANSWER.test(error.code ?? "") ? { unanswered: true } : { refused: refusalOf(error) };
}

/**
 * The sync's writes through the RLS client, so the 24-hour limit, weekly caps,
 * overlaps and the pay snapshot are enforced by the same triggers as any shift.
 * Every write re-checks in SQL what the plan assumed: this user's shift, linked
 * (or, for an adoption, not yet linked), and -- for anything that moves or
 * removes it -- not started and not typed by the user.
 */
export function supabaseShiftWrites(supabase: Client, userId: string, now: Date): ShiftWrites {
  const nowIso = now.toISOString();
  const upcomingSynced = (patch: { job_id?: string; starts_at: string; ends_at: string; google_calendar_id?: string; google_event_id?: string }, shiftId: string, signal: AbortSignal) =>
    outcomeOf(supabase.from("shifts").update(patch).eq("id", shiftId).eq("user_id", userId).not("google_event_id", "is", null).eq("google_adopted", false).gt("starts_at", nowIso).select("id").abortSignal(signal));
  // A shift sync made and let go of (`google_made`), as long as nobody has changed it since.
  const letGoOf = (patch: { job_id: string; starts_at: string; ends_at: string; google_calendar_id: string; google_event_id: string }, shiftId: string, signal: AbortSignal) =>
    outcomeOf(supabase.from("shifts").update(patch).eq("id", shiftId).eq("user_id", userId).is("google_event_id", null).eq("google_made", true).gt("starts_at", nowIso).select("id").abortSignal(signal));
  const adoptable = (item: { shiftId: string; from?: string; made?: true; calendarId: string; eventId: string }) => {
    const shift = supabase.from("shifts").update({ google_calendar_id: item.calendarId, google_event_id: item.eventId, google_adopted: !item.made }).eq("id", item.shiftId).eq("user_id", userId);
    if (item.made) return shift.is("google_event_id", null).eq("google_made", true);
    return item.from ? shift.eq("google_event_id", item.from).eq("google_adopted", true) : shift.is("google_event_id", null);
  };
  return {
    remove: (shiftId, signal) => outcomeOf(supabase.from("shifts").delete().eq("id", shiftId).eq("user_id", userId).not("google_event_id", "is", null).eq("google_adopted", false).gt("starts_at", nowIso).select("id").abortSignal(signal)),
    unlink: (shiftId, signal) => outcomeOf(supabase.from("shifts").update(UNLINKED_SHIFT).eq("id", shiftId).eq("user_id", userId).not("google_event_id", "is", null).select("id").abortSignal(signal)),
    move: (item, signal) => upcomingSynced({ job_id: item.jobId, starts_at: item.startsAt, ends_at: item.endsAt }, item.shiftId, signal),
    relink: (item, signal) => (item.made ? letGoOf : upcomingSynced)({ job_id: item.jobId, google_calendar_id: item.calendarId, google_event_id: item.eventId, starts_at: item.startsAt, ends_at: item.endsAt }, item.shiftId, signal),
    adopt: (item, signal) => outcomeOf(adoptable(item).select("id").abortSignal(signal)),
    create: (item, signal) => outcomeOf(supabase.from("shifts").insert({ user_id: userId, job_id: item.jobId, starts_at: item.startsAt, ends_at: item.endsAt, unpaid_break_minutes: item.unpaidBreakMinutes, google_calendar_id: item.calendarId, google_event_id: item.eventId }).select("id").abortSignal(signal)),
  };
}
