import { planShiftSync, resolveMissing, type LinkedShift, type PendingCheck, type ResolvedCheck, type SyncJob, type SyncPlan } from "@/lib/google-sync-plan";
import { getEvent, listEventsForSync } from "./client";
import { settleWithConcurrency } from "./read-budget";
import { SYNC_LIMITS, SyncBudget, calendarsToRead, pickForRun } from "./sync-budget";

/** `unread`: calendars that could not be read to the end. `more`: missing events this run had no room to check, or could not. */
export type SyncWork = { plan: SyncPlan; resolved: ResolvedCheck[]; unread: number; more: boolean };

/**
 * Everything one run reads from Google, and the plan that follows from it.
 * Nothing is written here. What does not fit the budget is left out in a way
 * that can only make the run do less: a calendar not read adds shifts and
 * removes none, and a missing event nobody asked about keeps its shift. The
 * next run picks up from there.
 */
export async function readSyncWork(token: string, selected: string[], jobs: SyncJob[], shifts: LinkedShift[], range: { timeMin: string; timeMax: string }, timeZone: string, now: Date, budget = new SyncBudget()): Promise<SyncWork> {
  const { ids, left } = calendarsToRead(selected, jobs.flatMap((job) => job.sync && job.calendarId ? [job.calendarId] : []));
  const read = await listEventsForSync(token, ids, range, timeZone, budget);
  const failedCalendarIds = [...read.failedCalendarIds, ...left];
  const plan = planShiftSync({ events: read.events, jobs, shifts, selectedCalendarIds: selected, failedCalendarIds, readUntil: read.readUntil, now });

  // Soonest first: a cancelled shift tomorrow matters more than one in a month.
  const unknown = plan.verify.filter((pending) => !pending.event).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const asked = pickForRun(unknown, budget.requestsLeft(), now);
  const answers = await settleWithConcurrency(asked, SYNC_LIMITS.concurrency, (pending) => getEvent(token, pending.calendarId, pending.eventId, timeZone, budget));
  const answered = new Map<PendingCheck, NonNullable<PendingCheck["event"]> | "gone">();
  asked.forEach((pending, index) => { const answer = answers[index]; if (answer.status === "fulfilled") answered.set(pending, answer.value); });

  const resolved = plan.verify.flatMap((pending): ResolvedCheck[] => {
    const event = pending.event ?? answered.get(pending);
    return event ? [{ pending, resolution: resolveMissing(pending, event, jobs, selected) }] : [];
  });
  return { plan, resolved, unread: failedCalendarIds.length, more: answered.size < unknown.length };
}
