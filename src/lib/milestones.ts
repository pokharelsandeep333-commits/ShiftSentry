import { allocateShiftMinutes, paidMinutesWithin, weekStartDateFor, weekStartFor } from "@/lib/time";
import { calculateEarnings } from "@/lib/earnings";
import type { WorkedShift } from "@/lib/period-totals";

/**
 * Milestones: a round number of finished shifts or worked hours, and a week
 * that paid more than every week before it. Nothing here is stored but the ids
 * whose card was closed (`profiles.milestones_seen`): when each was reached is
 * read from the shifts themselves, so an edited shift simply moves it.
 */

export const SHIFT_MARKS = [10, 50, 100, 250, 500, 1000, 2000, 3000, 5000, 10000];
export const HOUR_MARKS = [100, 250, 500, 1000, 2000, 3000, 5000, 10000, 20000];
/** A milestone is news for two weeks, so nobody is met by years of old ones. */
export const MILESTONE_NEWS_DAYS = 14;
/** The first weeks each beat the one before; a best week needs this many earlier ones to mean something. */
export const WEEKS_BEFORE_BEST = 4;

const DAY_MS = 86_400_000;

export type CountMilestone = { id: string; kind: "shifts" | "hours"; mark: number; next: number | null; reachedAt: string };
export type WeekMilestone = {
  id: string;
  kind: "week";
  /** Local date the week starts on. */
  weekStart: string;
  minutes: number;
  netCents: number;
  /** By take-home, or by hours when none of the work was paid. */
  by: "pay" | "hours";
  /** The best week before it, in cents or minutes to match `by`. */
  before: number;
  reachedAt: string;
};
export type Milestone = CountMilestone | WeekMilestone;

export type FinishedShift = { endsAt: Date; minutes: number };

/** The marks passed by `finished`, given what was already done before the first of them. Earliest first. */
export function countMilestones(before: { shifts: number; minutes: number }, finished: readonly FinishedShift[]): CountMilestone[] {
  const reached: CountMilestone[] = [];
  let { shifts, minutes } = before;
  const pass = (kind: CountMilestone["kind"], marks: number[], from: number, to: number, at: Date) => marks.forEach((mark, index) => {
    if (from < mark && to >= mark) reached.push({ id: `${kind}:${mark}`, kind, mark, next: marks[index + 1] ?? null, reachedAt: at.toISOString() });
  });
  for (const shift of [...finished].sort((left, right) => left.endsAt.getTime() - right.endsAt.getTime())) {
    pass("shifts", SHIFT_MARKS, shifts, shifts + 1, shift.endsAt);
    pass("hours", HOUR_MARKS, minutes / 60, (minutes + shift.minutes) / 60, shift.endsAt);
    shifts += 1;
    minutes += shift.minutes;
  }
  return reached;
}

type Week = { start: string; minutes: number; netCents: number };

/** Finished shifts by local week, split and priced per local day like every other total. */
function weeksOf(shifts: readonly WorkedShift[], timeZone: string, weekStartsOn: number) {
  const weeks = new Map<string, Week>();
  for (const shift of shifts) {
    for (const { date, minutes } of allocateShiftMinutes(shift, timeZone)) {
      const start = weekStartDateFor(new Date(`${date}T12:00:00Z`), "UTC", weekStartsOn);
      const week = weeks.get(start) ?? { start, minutes: 0, netCents: 0 };
      week.minutes += minutes;
      week.netCents += calculateEarnings(minutes, shift).netCents;
      weeks.set(start, week);
    }
  }
  return weeks;
}

/** The most any one week came to, for the shifts older than the Overview reads. */
export function bestWeekValue(shifts: readonly WorkedShift[], by: WeekMilestone["by"], timeZone: string, weekStartsOn: number) {
  return Math.max(0, ...Array.from(weeksOf(shifts, timeZone, weekStartsOn).values(), (week) => by === "pay" ? week.netCents : week.minutes));
}

/** What the Overview's own reads already say about milestones. The rest is asked only when it matters (milestones-server.ts). */
export type MilestoneFacts = {
  /** Shifts finished in the last two weeks. */
  recent: FinishedShift[];
  /** Minutes of every shift finished before those. */
  minutesBefore: number;
  /** A recent week above every other week read. Older weeks are still to be compared. */
  week: WeekMilestone | null;
  /** Shifts before this were not read. */
  readFrom: Date;
};

/**
 * `shifts` are the paid shifts read from `readFrom` on, `workedMinutes` all
 * minutes worked so far, ever. A shift under way counts for nothing until it
 * is finished.
 */
export function milestoneFacts({ shifts, readFrom, workedMinutes, now, timeZone, weekStartsOn }: { shifts: readonly WorkedShift[]; readFrom: Date; workedMinutes: number; now: Date; timeZone: string; weekStartsOn: number }): MilestoneFacts {
  const since = new Date(now.getTime() - MILESTONE_NEWS_DAYS * DAY_MS);
  const finished = shifts.filter((shift) => shift.endsAt <= now);
  const recent = finished.filter((shift) => shift.endsAt > since).map((shift) => ({ endsAt: shift.endsAt, minutes: paidMinutesWithin(shift, shift.startsAt, shift.endsAt) }));
  const running = shifts.filter((shift) => shift.startsAt < now && shift.endsAt > now).reduce((total, shift) => total + allocateShiftMinutes(shift, timeZone, shift.startsAt, now).reduce((sum, slice) => sum + slice.minutes, 0), 0);
  const minutesBefore = Math.max(0, workedMinutes - running - recent.reduce((total, shift) => total + shift.minutes, 0));

  // The read starts mid-week, so its first week is left to the older read.
  const firstWhole = weekStartFor(new Date(weekStartFor(readFrom, timeZone, weekStartsOn).getTime() + 8 * DAY_MS), timeZone, weekStartsOn);
  const whole = finished.filter((shift) => shift.startsAt >= firstWhole);
  return { recent, minutesBefore, week: bestRecentWeek(whole, since, timeZone, weekStartsOn), readFrom: firstWhole };
}

function bestRecentWeek(finished: readonly WorkedShift[], since: Date, timeZone: string, weekStartsOn: number): WeekMilestone | null {
  const weeks = Array.from(weeksOf(finished, timeZone, weekStartsOn).values()).filter((week) => week.minutes > 0).sort((left, right) => left.start.localeCompare(right.start));
  const by = weeks.some((week) => week.netCents > 0) ? "pay" : "hours";
  const value = (week: Week) => by === "pay" ? week.netCents : week.minutes;
  for (let index = weeks.length - 1; index >= WEEKS_BEFORE_BEST; index -= 1) {
    const week = weeks[index];
    const last = finished.findLast((shift) => weekStartDateFor(shift.startsAt, timeZone, weekStartsOn) === week.start);
    // Only the tail of a night shift from the week before.
    if (!last) continue;
    if (last.endsAt <= since) return null;
    const before = Math.max(...weeks.slice(0, index).map(value));
    if (value(week) > before) return { id: `week:${week.start}`, kind: "week", weekStart: week.start, minutes: week.minutes, netCents: week.netCents, by, before, reachedAt: last.endsAt.toISOString() };
  }
  return null;
}

/** `year:2026` is no milestone: it is the pop-up of that year's story, which shows once in the same way. */
const ID = /^(?:(?:shifts|hours):\d{1,5}|week:\d{4}-\d{2}-\d{2}|year:\d{4})$/;
/** `milestones_seen` holds no more than this many ids (`milestone_ids_valid` in the database). */
export const MAX_SEEN = 60;

export function isMilestoneId(value: string) {
  return ID.test(value);
}

/** The ids to store after closing a card. Every count stays; of the weeks only the latest, since an old one is never shown again. */
export function withSeen(seen: readonly string[], closed: readonly string[]) {
  const all = [...new Set([...seen, ...closed])];
  const counts = all.filter((id) => !id.startsWith("week:"));
  const weeks = all.filter((id) => id.startsWith("week:")).sort().slice(-10);
  return [...counts, ...weeks].slice(0, MAX_SEEN);
}
