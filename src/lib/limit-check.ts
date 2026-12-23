import { breakPeriodForWeek, type BreakPeriod } from "@/lib/break-periods";
import { addWeeksToLocalDateTime } from "@/lib/shift-date-time";
import { localToInstant, paidMinutesWithin, weekEndFor, weekStartDateFor, weekStartFor, type ShiftSpan } from "@/lib/time";

export type ExistingShift = { id: string; jobId: string } & ShiftSpan;
export type Occurrence = ShiftSpan;

export type WeekCheck = {
  weekStart: Date;
  /** Paid minutes of this shift inside the week. */
  minutes: number;
  /** Totals once this shift is added: every job, and this shift's job. */
  globalAfter: number;
  jobAfter: number;
  globalLimit: number | null;
  /** Minutes this shift could still grow by in this week, null without a limit. Below zero means refused. */
  globalRoom: number | null;
  jobRoom: number | null;
};

export type OccurrenceCheck = Occurrence & {
  weeks: WeekCheck[];
  /** Which limit it would break, if any; the overall one is checked first, as the trigger does. */
  over: "global" | "job" | null;
  overlap: ExistingShift | null;
  /** Not after its start, or longer than 24 hours. */
  badSpan: boolean;
  /** Its unpaid break is as long as the shift, or longer. */
  badBreak: boolean;
  fits: boolean;
};

const DAY_MS = 86_400_000;

/** A picked time: the local reading, and the instant behind it when the reading alone is not enough (`exactInstant`). */
export type PickedTime = { value: string; exact?: string | null };

/**
 * A shift and its weekly repeats as instants, for `createShift` and the limit
 * check alike. Every week is built from the times as picked, never from the
 * first week's instants: a shift picked to end at 2 AM on the night that skips
 * it ends at 3 that night and at 2 on all the others. Null for a week whose
 * date cannot be worked out.
 */
export function weeklyOccurrences(start: PickedTime, end: PickedTime, weeks: number, timeZone: string, unpaidBreakMinutes: number): (Occurrence | null)[] {
  return Array.from({ length: weeks }, (_, week) => {
    const startsAt = addWeeksToLocalDateTime(start.value, week);
    const endsAt = addWeeksToLocalDateTime(end.value, week);
    return startsAt && endsAt ? { startsAt: localToInstant(startsAt, timeZone, start.exact), endsAt: localToInstant(endsAt, timeZone, end.exact), unpaidBreakMinutes } : null;
  });
}

/**
 * Would these shifts be accepted? An on-screen estimate that mirrors what the
 * database enforces, so the form can say so before Save:
 *
 * - `enforce_shift_weekly_limits` (20261223210000): for every user-local week
 *   the shift touches, paid minutes in that week (every shift, archived
 *   jobs' included, the one being edited excluded) plus this shift's minutes
 *   must not be *more than* the limit, overall and for the job. Reaching the
 *   limit exactly is allowed, and so is any edit that adds no minutes to a
 *   week that is already over: a note, an earlier end, a move to another day.
 *   The week boundary is `weekStartFor` / `weekEndFor`, which must match the
 *   trigger's expression.
 * - `shifts_no_overlap`: no two of the user's shifts may overlap, half-open,
 *   so back-to-back shifts are fine.
 * - The 24-hour ceiling, and an unpaid break shorter than the shift.
 *
 * Occurrences are the shift and its weekly repeats, in order. `createShift`
 * inserts them one at a time and skips any the database refuses, so an
 * accepted one counts toward the next and a refused one does not.
 *
 * Advisory only: the database decides on Save, and this can be wrong if
 * something else writes a shift in between.
 */
export function checkOccurrences({ occurrences, jobId, existing, excludeId, timeZone, weekStartsOn, globalLimit, jobLimit, breakPeriods = [] }: {
  occurrences: Occurrence[];
  jobId: string;
  existing: ExistingShift[];
  excludeId?: string | null;
  timeZone: string;
  weekStartsOn: number;
  globalLimit: number | null;
  jobLimit: number | null;
  breakPeriods?: readonly BreakPeriod[];
}): OccurrenceCheck[] {
  const placed = existing.filter((shift) => shift.id !== excludeId);
  const edited = excludeId ? existing.find((shift) => shift.id === excludeId) : undefined;
  const results: OccurrenceCheck[] = [];

  occurrences.forEach((occurrence, index) => {
    const span = occurrence.endsAt.getTime() - occurrence.startsAt.getTime();
    const badSpan = span <= 0 || span > DAY_MS;
    const badBreak = !badSpan && occurrence.unpaidBreakMinutes > 0 && span <= occurrence.unpaidBreakMinutes * 60_000;
    const overlap = badSpan || badBreak ? null : placed.find((shift) => shift.startsAt < occurrence.endsAt && shift.endsAt > occurrence.startsAt) ?? null;

    const weeks: WeekCheck[] = [];
    let over: OccurrenceCheck["over"] = null;
    if (!badSpan && !badBreak) {
      let weekStart = weekStartFor(occurrence.startsAt, timeZone, weekStartsOn);
      while (weekStart < occurrence.endsAt) {
        const weekEnd = weekEndFor(weekStart, timeZone, weekStartsOn);
        const minutes = paidMinutesWithin(occurrence, weekStart, weekEnd);
        if (minutes > 0) {
          let existingGlobal = 0;
          let existingJob = 0;
          for (const shift of placed) {
            if (shift.startsAt >= weekEnd || shift.endsAt <= weekStart) continue;
            const within = paidMinutesWithin(shift, weekStart, weekEnd);
            existingGlobal += within;
            if (shift.jobId === jobId) existingJob += within;
          }
          const period = breakPeriodForWeek(breakPeriods, weekStartDateFor(weekStart, timeZone, weekStartsOn));
          // What the edited shift already holds of this week, overall and for this job.
          const own = edited && index === 0 ? paidMinutesWithin(edited, weekStart, weekEnd) : 0;
          const ownJob = edited?.jobId === jobId ? own : 0;
          const limit = period?.weekly_limit_minutes ?? globalLimit;
          const globalAfter = existingGlobal + minutes;
          const jobAfter = existingJob + minutes;
          const globalRoom = limit === null ? null : Math.max(limit - globalAfter, own - minutes);
          const jobRoom = jobLimit === null ? null : Math.max(jobLimit - jobAfter, ownJob - minutes);
          weeks.push({ weekStart, minutes, globalAfter, jobAfter, globalLimit: limit, globalRoom, jobRoom });
          if (!over && globalRoom !== null && globalRoom < 0) over = "global";
          if (!over && jobRoom !== null && jobRoom < 0) over = "job";
        }
        weekStart = weekEnd;
      }
    }

    const fits = !badSpan && !badBreak && !overlap && !over;
    results.push({ ...occurrence, weeks, over, overlap, badSpan, badBreak, fits });
    if (fits) placed.push({ id: `candidate-${index}`, jobId, startsAt: occurrence.startsAt, endsAt: occurrence.endsAt, unpaidBreakMinutes: occurrence.unpaidBreakMinutes });
  });

  return results;
}
