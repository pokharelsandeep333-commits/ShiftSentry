import type { CalendarEvent } from "./calendar-clash";
import { isSameSpan, jobForEvent as claimingJob, spanOf } from "./shift-match";

/**
 * What one sync run should change, decided without touching the network or
 * the database, so every rule here is unit-tested. For each job that syncs:
 *
 *   - an event with no shift yet re-links the upcoming shift of an event that
 *     vanished at the same time (a work app republishing its schedule), else
 *     adopts a matching hand-typed shift of that job, else becomes a new shift;
 *   - an upcoming synced shift follows its event's times and job;
 *   - a shift the user typed keeps its times, job and pay, and is never
 *     removed. Adopting one only links it, so its event does not become a
 *     second shift beside it. It stays linked when the event moves: the shift
 *     keeps the time typed, and the new time is reported, not added;
 *   - a synced shift that has started is history and is never touched;
 *   - an upcoming synced shift whose event is missing from this fetch is NOT
 *     removed here: missing is not deleted (the window, an unticked calendar, a
 *     keyword edit). It goes to `verify`, and `resolveMissing` decides once
 *     Google has been asked about that one event. A calendar that was not read
 *     to the end puts nothing in `verify` beyond the point it was read to;
 *   - an invite the user has not accepted makes no shift. One that already has
 *     a shift goes on being followed, so an old invite nobody answered does not
 *     cost anyone a shift;
 *   - an event the user deleted here (the job's ignore list) stays deleted, and
 *     so does every occurrence of a repeating event whose series they stopped;
 *   - an event longer than the 24-hour shift limit is reported, not created.
 *
 * Refusals by the database (caps, overlaps) happen when the plan is applied.
 */
/** `googleColor`: events with that Google colour are this job's; `wholeCalendar`: every timed event of `calendarId` is (shift-match.ts). */
export type SyncJob = { id: string; name: string; keyword: string | null; googleColor: number | null; calendarId: string | null; wholeCalendar: boolean; sync: boolean; ignored: string[] };
/** `adopted`: a hand-typed shift that sync linked to an event. Sync writes nothing to it but that link. */
export type LinkedShift = { id: string; jobId: string; startsAt: string; endsAt: string; calendarId: string | null; eventId: string | null; adopted: boolean };
export type SyncIssue = { jobName: string; startsAt: string; endsAt: string; reason: string };
/** `event`: this fetch did hold the event, but no job claims it any more, so there is nothing to ask Google. */
export type PendingCheck = { shiftId: string; calendarId: string; eventId: string; jobId: string; adopted: boolean; startsAt: string; endsAt: string; event?: CalendarEvent };
export type SyncPlan = {
  create: { jobId: string; startsAt: string; endsAt: string; calendarId: string; eventId: string }[];
  /** Links a typed shift, `from` the event it was linked to when that one was replaced. The times are the shift's own, for the report. */
  adopt: { shiftId: string; calendarId: string; eventId: string; jobId: string; startsAt: string; endsAt: string; from?: string }[];
  relink: { shiftId: string; calendarId: string; eventId: string; jobId: string; startsAt: string; endsAt: string }[];
  update: { shiftId: string; jobId: string; startsAt: string; endsAt: string }[];
  verify: PendingCheck[];
  issues: SyncIssue[];
};
export type MissingResolution = { action: "delete" } | { action: "detach" } | { action: "keep" } | { action: "update"; jobId: string; startsAt: string; endsAt: string };

const DAY_MS = 24 * 60 * 60_000;
/**
 * The repeating event an occurrence belongs to, or null for a one-off event.
 * Google's `recurringEventId` is the authority; a shift only stores the event
 * id, so the id itself is read as a fallback -- Google names an occurrence
 * `<series id>_<original start>` (`..._20261210T140000Z`, `..._20261210` all day).
 */
export function seriesIdOf(event: { id: string; seriesId?: string | null }) {
  if (event.seriesId) return event.seriesId;
  return /^(.+)_\d{8}(T\d{6}Z)?$/.exec(event.id)?.[1] ?? null;
}

/**
 * Ignore-list keys, `<calendar>:<event>` for one occurrence and
 * `<calendar>:series:<series>` for a whole repeating event. Matching ignores the
 * calendar part, because an invite arrives on several calendars under one id.
 */
export const eventIgnoreKey = (calendarId: string, eventId: string) => `${calendarId}:${eventId}`;
export const seriesIgnoreKey = (calendarId: string, seriesId: string) => `${calendarId}:series:${seriesId}`;

/** How many ignore keys a job keeps; the oldest go first. */
const IGNORE_LIMIT = 500;

/** The job's ignore list with one more occurrence on it. */
export function withEventIgnored(ignored: string[], calendarId: string, eventId: string) {
  return [...new Set([...ignored, eventIgnoreKey(calendarId, eventId)])].slice(-IGNORE_LIMIT);
}

/**
 * The job's ignore list with a whole repeating event on it. Keys for single
 * occurrences of that series are dropped, since the series key covers them --
 * otherwise a series the user deleted one week at a time would use up the list.
 */
export function withSeriesIgnored(ignored: string[], calendarId: string, seriesId: string) {
  const kept = ignored.filter((key) => key.includes(":series:") || seriesIdOf({ id: key.slice(key.lastIndexOf(":") + 1) }) !== seriesId);
  return [...new Set([...kept, seriesIgnoreKey(calendarId, seriesId)])].slice(-IGNORE_LIMIT);
}

export function isIgnored(job: Pick<SyncJob, "ignored">, event: { id: string; seriesId?: string | null }) {
  const series = new Set([event.seriesId, seriesIdOf({ id: event.id })].filter((value): value is string => Boolean(value)));
  return job.ignored.some((key) => {
    const seriesAt = key.indexOf(":series:");
    return seriesAt === -1 ? key.endsWith(`:${event.id}`) : series.has(key.slice(seriesAt + ":series:".length));
  });
}
const sameInstant = (a: string, b: string) => Date.parse(a) === Date.parse(b);

/**
 * The job an event belongs to (`jobForEvent` in shift-match.ts, the rule the
 * Calendar page's "Add as shift" uses too): a keyword in the title, its colour, or a job
 * that claims its whole calendar; a job naming no calendar looks only at the
 * selected ones. Between jobs that claim it equally, the event's shift stays
 * with the job it has (`currentJobId`).
 */
export function jobForEvent(event: CalendarEvent, jobs: SyncJob[], selectedCalendarIds: string[], currentJobId?: string): SyncJob | null {
  return claimingJob(event, jobs, selectedCalendarIds, currentJobId);
}

type PlanInput = {
  events: CalendarEvent[];
  jobs: SyncJob[];
  shifts: LinkedShift[];
  selectedCalendarIds: string[];
  /** Calendars not read to the end, and for those read in part, the start time they were read up to. */
  failedCalendarIds: string[];
  readUntil?: Record<string, string>;
  now: Date;
};

export function planShiftSync({ events, jobs, shifts, selectedCalendarIds, failedCalendarIds, readUntil = {}, now }: PlanInput): SyncPlan {
  const syncJobs = jobs.filter((job) => job.sync);
  const syncJobIds = new Set(syncJobs.map((job) => job.id));
  const started = (shift: { startsAt: string }) => Date.parse(shift.startsAt) <= now.getTime();
  const plan: SyncPlan = { create: [], adopt: [], relink: [], update: [], verify: [], issues: [] };
  const linkedByEvent = new Map(shifts.filter((shift) => shift.eventId).map((shift) => [shift.eventId!, shift]));

  // An invite sits on several calendars under one id. Which copy counts depends
  // on the jobs, so all of them are looked at: a job limited to one calendar
  // claims the copy there, whichever calendar was read first.
  const copies = new Map<string, CalendarEvent[]>();
  for (const event of [...events].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const known = copies.get(event.id);
    if (known) known.push(event); else copies.set(event.id, [event]);
  }
  const copyOf = (shift: LinkedShift) => copies.get(shift.eventId!)?.find((event) => event.calendarId === shift.calendarId);

  const chosen = new Map<string, { event: CalendarEvent; job: SyncJob }>();
  for (const [id, group] of copies) {
    const shift = linkedByEvent.get(id);
    // A no on any calendar is a no to a new shift. A shift goes by the copy it follows.
    const own = shift && copyOf(shift);
    if (own ? own.declined : group.some((event) => event.declined)) continue;
    // For a new shift, a copy that needs no answer from the user comes first.
    const candidates = shift ? group : [...group.filter((event) => !event.unaccepted), ...group.filter((event) => event.unaccepted)];
    for (const event of candidates) {
      const job = jobForEvent(event, syncJobs, selectedCalendarIds, shift?.jobId);
      if (!job || isIgnored(job, event)) continue;
      chosen.set(id, { event, job });
      break;
    }
  }

  // Missing means something only where the calendar was read.
  const failed = new Set(failedCalendarIds);
  const wasRead = (shift: LinkedShift) => !failed.has(shift.calendarId!) || Date.parse(shift.startsAt) < Date.parse(readUntil[shift.calendarId!] ?? "");
  const orphans = shifts.filter((shift) => shift.eventId && shift.calendarId && !chosen.has(shift.eventId) && syncJobIds.has(shift.jobId) && !started(shift) && wasRead(shift));
  const spans = new Map(shifts.map((shift) => [shift.id, spanOf(shift)]));
  const typedByJob = new Map<string, LinkedShift[]>();
  for (const shift of shifts) {
    if (shift.eventId) continue;
    const typed = typedByJob.get(shift.jobId);
    if (typed) typed.push(shift); else typedByJob.set(shift.jobId, [shift]);
  }
  const adopted = new Set<string>();

  for (const { event, job } of chosen.values()) {
    const span = spanOf(event);
    if (span.end - span.start > DAY_MS) {
      if (!event.unaccepted) plan.issues.push({ jobName: job.name, startsAt: event.startsAt, endsAt: event.endsAt, reason: "longer than 24 hours" });
      continue;
    }
    const existing = linkedByEvent.get(event.id);
    if (existing?.adopted) {
      if (!event.unaccepted && !started(existing) && !started(event) && !isSameSpan(span, spans.get(existing.id)!)) plan.issues.push({ jobName: job.name, startsAt: event.startsAt, endsAt: event.endsAt, reason: "already logged at the time you typed" });
      continue;
    }
    if (existing) {
      const changed = !sameInstant(existing.startsAt, event.startsAt) || !sameInstant(existing.endsAt, event.endsAt) || existing.jobId !== job.id;
      if (changed && !started(existing)) plan.update.push({ shiftId: existing.id, jobId: job.id, startsAt: event.startsAt, endsAt: event.endsAt });
      continue;
    }
    // Also for an invite sent again and not answered yet: the shift is already there.
    const orphanIndex = orphans.findIndex((orphan) => orphan.jobId === job.id && isSameSpan(span, spans.get(orphan.id)!));
    if (orphanIndex !== -1) {
      const [orphan] = orphans.splice(orphanIndex, 1);
      const link = { shiftId: orphan.id, calendarId: event.calendarId, eventId: event.id, jobId: job.id };
      if (orphan.adopted) plan.adopt.push({ ...link, startsAt: orphan.startsAt, endsAt: orphan.endsAt, from: orphan.eventId! });
      else plan.relink.push({ ...link, startsAt: event.startsAt, endsAt: event.endsAt });
      continue;
    }
    if (event.unaccepted) continue;
    const handTyped = typedByJob.get(job.id)?.find((shift) => !adopted.has(shift.id) && isSameSpan(span, spans.get(shift.id)!));
    if (handTyped) {
      adopted.add(handTyped.id);
      plan.adopt.push({ shiftId: handTyped.id, calendarId: event.calendarId, eventId: event.id, jobId: job.id, startsAt: handTyped.startsAt, endsAt: handTyped.endsAt });
    } else {
      plan.create.push({ jobId: job.id, startsAt: event.startsAt, endsAt: event.endsAt, calendarId: event.calendarId, eventId: event.id });
    }
  }

  // Nothing but the end of its event changes a typed shift, so on a calendar no
  // longer read it is not worth a question to Google on every run.
  const read = new Set([...selectedCalendarIds, ...syncJobs.flatMap((job) => job.calendarId ?? [])]);
  plan.verify = orphans.filter((shift) => !shift.adopted || read.has(shift.calendarId!)).map((shift) => {
    const event = copyOf(shift);
    return { shiftId: shift.id, calendarId: shift.calendarId!, eventId: shift.eventId!, jobId: shift.jobId, adopted: shift.adopted, startsAt: shift.startsAt, endsAt: shift.endsAt, ...(event ? { event } : {}) };
  });
  return plan;
}

/**
 * An upcoming synced shift whose event was missing from the fetch, once Google
 * has answered for that one event. Gone (deleted, cancelled, declined) removes
 * the shift. Alive and still this job's: follow it wherever it moved. Alive but
 * no longer the job's (keyword edited, calendar unticked): keep the shift, stop
 * following.
 *
 * A shift the user typed is unlinked once its event is gone or its series was
 * stopped, and otherwise left as it is. Unlinking it while the event lives
 * would let that event back in as a second shift for the same work.
 */
export function resolveMissing(pending: PendingCheck, event: CalendarEvent | "gone", jobs: SyncJob[], selectedCalendarIds: string[]): MissingResolution {
  if (pending.adopted) {
    const stopped = event !== "gone" && jobs.some((job) => job.id === pending.jobId && isIgnored(job, event));
    return { action: event === "gone" || stopped ? "detach" : "keep" };
  }
  if (event === "gone" || event.declined) return { action: "delete" };
  const job = jobForEvent(event, jobs.filter((candidate) => candidate.sync), selectedCalendarIds, pending.jobId);
  if (!job) return { action: "detach" };
  // Its series was stopped since the shift was made: treat it as gone.
  if (isIgnored(job, event)) return { action: "delete" };
  if (Date.parse(event.endsAt) - Date.parse(event.startsAt) > DAY_MS) return { action: "detach" };
  const changed = !sameInstant(pending.startsAt, event.startsAt) || !sameInstant(pending.endsAt, event.endsAt) || pending.jobId !== job.id;
  return changed ? { action: "update", jobId: job.id, startsAt: event.startsAt, endsAt: event.endsAt } : { action: "keep" };
}

/** One missing event, once it is known what to do about its shift. */
export type ResolvedCheck = { pending: PendingCheck; resolution: MissingResolution };

/**
 * The part of a run's work that still fits the jobs as they are now. Reading
 * Google takes seconds, and in that time the user may have turned a job's sync
 * off, changed what it looks for, or deleted one of its shifts. Work for such a
 * job is dropped, and the next run plans it again from its new settings.
 */
export function workForUnchangedJobs(work: { plan: SyncPlan; resolved: ResolvedCheck[] }, planned: SyncJob[], current: SyncJob[]) {
  const now = new Map(current.map((job) => [job.id, JSON.stringify(job)]));
  const same = new Set(planned.filter((job) => now.get(job.id) === JSON.stringify(job)).map((job) => job.id));
  const keep = <T extends { jobId: string }>(items: T[]) => items.filter((item) => same.has(item.jobId));
  const { plan, resolved } = work;
  return {
    plan: { ...plan, create: keep(plan.create), adopt: keep(plan.adopt), relink: keep(plan.relink), update: keep(plan.update) },
    resolved: resolved.filter(({ pending, resolution }) => same.has(pending.jobId) && (resolution.action !== "update" || same.has(resolution.jobId))),
    dropped: planned.some((job) => job.sync && !same.has(job.id)),
  };
}
