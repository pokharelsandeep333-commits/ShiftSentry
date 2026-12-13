import { findClashes, type CalendarEvent } from "./calendar-clash";

/**
 * People keep their work shifts in Google Calendar too, often in the same
 * calendar as their classes. A Google event that *is* one of their ShiftSentry
 * shifts must not be drawn twice or reported as clashing with itself, so this
 * decides when an event and a shift are the same thing:
 *
 *   - its start and its end are each within 15 minutes of the shift's, whatever
 *     the title (a work app's "Shift" or "Work"), or
 *   - it overlaps the shift and the job claims it (`jobForEvent`): its title
 *     contains the job's Google keyword (the job's name when unset), or the
 *     job claims every event of the calendar it sits on.
 *
 * All-day and declined events are never a shift. The same claim lets an event
 * with no ShiftSentry shift yet suggest which job to add it as, and decides
 * which events Google sync turns into shifts (google-sync-plan.ts).
 */
export const MATCH_TOLERANCE_MS = 15 * 60_000;

/**
 * How a job claims Google events. `keyword` is its title keyword (the job name
 * when unset). `calendarId` limits it to one calendar, and `wholeCalendar`
 * makes every timed event of that calendar the job's, whatever the title: a
 * work app's feed titles events by task or place, not by job.
 */
export type JobClaim = { name: string; keyword?: string | null; calendarId?: string | null; wholeCalendar?: boolean };
export type MatchShift = { id: string; jobName: string; keyword?: string | null; calendarId?: string | null; wholeCalendar?: boolean; startsAt: string; endsAt: string };
export type MatchJob = JobClaim & { id: string };

/**
 * The keyword appears in the title as whole words ("TA" in "TA shift", not in
 * "Statistics"), case-insensitive. Shorter than two characters never matches:
 * a one-letter keyword would claim half a calendar.
 */
export function titleHasKeyword(title: string, keyword: string) {
  const word = keyword.trim();
  if (word.length < 2) return false;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "iu").test(title);
}
const titleHas = titleHasKeyword;
const distance = (event: CalendarEvent, shift: { startsAt: string; endsAt: string }) => Math.abs(Date.parse(event.startsAt) - Date.parse(shift.startsAt)) + Math.abs(Date.parse(event.endsAt) - Date.parse(shift.endsAt));

const keywordOf = (job: JobClaim) => (job.keyword ?? job.name).trim();
const claimsWholeCalendar = (event: CalendarEvent, job: JobClaim) => Boolean(job.wholeCalendar && job.calendarId && event.calendarId === job.calendarId);

export function isSameShift(event: CalendarEvent, shift: { jobName: string; keyword?: string | null; calendarId?: string | null; wholeCalendar?: boolean; startsAt: string; endsAt: string }) {
  if (event.allDay || event.declined) return false;
  const sameSpan = Math.abs(Date.parse(event.startsAt) - Date.parse(shift.startsAt)) <= MATCH_TOLERANCE_MS && Math.abs(Date.parse(event.endsAt) - Date.parse(shift.endsAt)) <= MATCH_TOLERANCE_MS;
  if (sameSpan) return true;
  const claimed = titleHas(event.title, shift.keyword ?? shift.jobName) || claimsWholeCalendar(event, { ...shift, name: shift.jobName });
  return claimed && findClashes(shift, [{ ...event, free: false }]).length > 0;
}

/**
 * The job an event belongs to, or null. A job claims an event from its own
 * calendar (any of `allowedCalendarIds` when it names none; any at all when
 * that is omitted) by its keyword as whole words in the title, or by claiming
 * the whole calendar. A keyword claim beats a whole-calendar one, so one
 * calendar can still be split between jobs by keyword; among keywords the
 * longest wins ("Campus desk" over "Desk"), then the name.
 */
export function jobForEvent<J extends JobClaim>(event: CalendarEvent, jobs: J[], allowedCalendarIds?: string[]): J | null {
  if (event.allDay || event.declined) return null;
  const onCalendar = (job: J) => (job.calendarId ? event.calendarId === job.calendarId : !allowedCalendarIds || allowedCalendarIds.includes(event.calendarId));
  const byKeyword = (job: J) => titleHas(event.title, keywordOf(job));
  return jobs
    .filter((job) => onCalendar(job) && (byKeyword(job) || claimsWholeCalendar(event, job)))
    .map((job) => ({ job, keyword: byKeyword(job) ? keywordOf(job).length : 0 }))
    .sort((a, b) => b.keyword - a.keyword || a.job.name.localeCompare(b.job.name))[0]?.job ?? null;
}

/** Event key (`calendarId:id`) → the id of the closest shift it is a copy of. */
export function matchEventsToShifts(events: CalendarEvent[], shifts: MatchShift[]) {
  const matches = new Map<string, string>();
  for (const event of events) {
    let best: MatchShift | null = null;
    for (const shift of shifts) if (isSameShift(event, shift) && (!best || distance(event, shift) < distance(event, best))) best = shift;
    if (best) matches.set(`${event.calendarId}:${event.id}`, best.id);
  }
  return matches;
}

/** The job an unmatched event should be added as: the same claim the sync uses (`jobForEvent`). */
export function suggestJob(event: CalendarEvent, jobs: MatchJob[]): MatchJob | null {
  return jobForEvent(event, jobs);
}
