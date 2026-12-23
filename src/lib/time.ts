import { addDays } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";

export type MinuteAllocation = { date: string; minutes: number };

function localDate(date: Date, timeZone: string) {
  return formatInTimeZone(date, timeZone, "yyyy-MM-dd");
}

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;
const clocks = new Map<string, Intl.DateTimeFormat>();

/** The clock on the wall in `timeZone`, to the second, as if its reading were UTC. */
function wallAt(time: number, timeZone: string) {
  let clock = clocks.get(timeZone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    clocks.set(timeZone, clock);
  }
  const read: Record<string, number> = {};
  for (const { type, value } of clock.formatToParts(time)) if (type !== "literal") read[type] = Number(value);
  // Not Date.UTC, which reads the years 0 to 99 as 1900 to 1999.
  return new Date(0).setUTCFullYear(read.year, read.month - 1, read.day) + ((read.hour * 60 + read.minute) * 60 + read.second) * 1000;
}

/**
 * Every instant at which the clock reads `wall`, earliest first: one on an
 * ordinary night, two in the hour that repeats when the clocks go back. In the
 * hour they skip when they go forward there is none, and this gives the one
 * instant that many minutes past the change: 2:30 becomes 3:30.
 *
 * Worked out from the zone's offsets a day either side, never by the machine's
 * own zone. `fromZonedTime` leans on that zone for exactly these hours, so it
 * moved a skipped time back an hour, and read a repeated one differently in the
 * browser and on the server.
 */
function instantsReading(wall: number, timeZone: string) {
  const [before, after] = [wall - DAY_MS, wall + DAY_MS].map((time) => wall - (wallAt(time, timeZone) - time));
  if (before === after) return [before];
  const found = [before, after].filter((time) => wallAt(time, timeZone) === wall).sort((a, b) => a - b);
  return found.length ? found : [Math.max(before, after)];
}

/** An instant as the local time a person types or reads, `YYYY-MM-DDTHH:mm`. */
export function localReading(instant: Date, timeZone: string) {
  return new Date(wallAt(Math.floor(instant.getTime() / 1000) * 1000, timeZone)).toISOString().slice(0, 16);
}

/**
 * The instant a local `YYYY-MM-DDTHH:mm[:ss]` means in `timeZone`. This is the
 * one way a typed, repeated or copied time becomes an instant, in the form's
 * preview, the limit check and the actions alike, so all of them count the
 * same hours on the two nights a year the clocks change:
 *
 * - A time the clocks skip moves forward with them. 8 PM to 2 AM is still six
 *   hours; it ends as the clock reads 3.
 * - A time that comes twice means the first one, unless `exact` says which.
 *
 * `exact` is the instant this time was read from (see `exactInstant`). It
 * counts only while it still reads as `value`, so a changed time is worked out
 * afresh and an invented one can move nothing.
 */
export function localToInstant(value: string, timeZone: string, exact?: string | null) {
  const wall = Date.parse(`${value}Z`);
  if (!Number.isFinite(wall)) return new Date(Number.NaN);
  const known = exact ? new Date(exact) : null;
  if (known && Number.isFinite(known.getTime()) && localReading(known, timeZone) === value.slice(0, 16)) return known;
  return new Date(instantsReading(wall, timeZone)[0]);
}

/**
 * What has to travel beside an instant's local reading for `localToInstant` to
 * find it again, or undefined when the reading is enough, as it nearly always
 * is. It is not for the second pass through a repeated hour: a shift the clock
 * stopped at the second 1:30 AM must not lose an hour because someone opened it
 * and added a note.
 */
export function exactInstant(instant: Date, timeZone: string) {
  return localToInstant(localReading(instant, timeZone), timeZone).getTime() === instant.getTime() ? undefined : instant.toISOString();
}

/** When a local day begins. Where the clocks skip midnight itself, as in Chile, that is 1 AM. */
export function startOfLocalDay(localDay: string, timeZone: string) {
  return localToInstant(`${localDay}T00:00:00`, timeZone);
}

/** Match PostgreSQL's later instant when a local week boundary is skipped or repeated. */
function weekMidnightUtc(localDay: string, timeZone: string) {
  const wall = Date.parse(`${localDay}T00:00:00Z`);
  return new Date(Number.isFinite(wall) ? Math.max(...instantsReading(wall, timeZone)) : Number.NaN);
}

/**
 * Move a local calendar day by whole days.
 *
 * Every date here is anchored at noon UTC before `addDays` touches it. `addDays`
 * works in the *server's* zone, so anchoring at a local midnight would make the
 * result depend on where the server happens to run: on a machine set to the
 * user's zone it lands on the right instant, and on a UTC container a week
 * containing a DST change comes out an hour off. Noon is far enough from either
 * boundary that a one-hour shift cannot change the UTC date, so reading the day
 * back in UTC is exact in every zone.
 */
function addLocalDays(localDay: string, days: number) {
  return formatInTimeZone(addDays(new Date(`${localDay}T12:00:00Z`), days), "UTC", "yyyy-MM-dd");
}

/** How many days into the week a local day falls, given the profile's first day. */
function daysIntoWeek(localDay: string, weekStartsOn: number) {
  return (new Date(`${localDay}T12:00:00Z`).getUTCDay() - weekStartsOn + 7) % 7;
}

/** When a shift is, and how many minutes of it are an unpaid break. */
export type ShiftSpan = { startsAt: Date; endsAt: Date; unpaidBreakMinutes: number };

/**
 * A shift's paid minutes between two moments, rounded once. Without a break
 * that is simply the time in between.
 *
 * Nobody notes when a break was, so it counts as the middle of the shift. One
 * rule for where it lies means that a shift cut in two, at midnight, at a
 * week's end or at the present moment, still adds up to its own hours. Always
 * pass the whole shift and the part wanted, never a shift already cut: the
 * middle would move. `paid_minutes_within` in the database is the same rule
 * (20261223210000), and `46_shared_rules.sql` holds both to one list of cases.
 */
export function paidMinutesWithin({ startsAt, endsAt, unpaidBreakMinutes }: ShiftSpan, from: Date, to: Date) {
  const first = Math.max(startsAt.getTime(), from.getTime());
  const last = Math.min(endsAt.getTime(), to.getTime());
  if (last <= first) return 0;
  const length = Math.floor((endsAt.getTime() - startsAt.getTime()) / MINUTE_MS);
  const breakStart = startsAt.getTime() + Math.floor((length - unpaidBreakMinutes) / 2) * MINUTE_MS;
  const unpaid = Math.max(0, Math.min(last, breakStart + unpaidBreakMinutes * MINUTE_MS) - Math.max(first, breakStart));
  return Math.round((last - first - unpaid) / MINUTE_MS);
}

/** A break as it can be taken off `minutes`: a shift no longer than its break has none. For the usual break of a job, which nobody picked for this shift. */
export function breakThatFits(unpaidBreakMinutes: number, minutes: number) {
  return unpaidBreakMinutes < minutes ? unpaidBreakMinutes : 0;
}

/** Split the paid minutes of a shift, or of the part between `from` and `to`, at user-local midnights. They add up to exactly what is paid. */
export function allocateShiftMinutes(shift: ShiftSpan, timeZone: string, from: Date = shift.startsAt, to: Date = shift.endsAt): MinuteAllocation[] {
  const allocations: MinuteAllocation[] = [];
  let cursor = from;

  while (cursor < to) {
    const cursorDay = localDate(cursor, timeZone);
    const boundary = startOfLocalDay(addLocalDays(cursorDay, 1), timeZone);
    const segmentEnd = boundary > cursor && boundary < to ? boundary : to;
    allocations.push({ date: cursorDay, minutes: paidMinutesWithin(shift, cursor, segmentEnd) });
    cursor = segmentEnd;
  }
  return allocations;
}

export function weekStartDateFor(date: Date, timeZone: string, weekStartsOn: number) {
  const day = localDate(date, timeZone);
  return addLocalDays(day, -daysIntoWeek(day, weekStartsOn));
}

export function weekStartFor(date: Date, timeZone: string, weekStartsOn: number) {
  return weekMidnightUtc(weekStartDateFor(date, timeZone, weekStartsOn), timeZone);
}

/**
 * The local midnight that ends the week -- derived from the week's own calendar
 * days rather than by adding 168 hours to its start, because a week containing
 * a DST change is 167 or 169 hours long.
 */
export function weekEndFor(date: Date, timeZone: string, weekStartsOn: number) {
  const day = localDate(date, timeZone);
  return weekMidnightUtc(addLocalDays(day, 7 - daysIntoWeek(day, weekStartsOn)), timeZone);
}

/** Whole percent of a limit used. 100 means the limit is reached, so a minute under it still reads 99. */
export function percentage(usedMinutes: number, limitMinutes: number | null) {
  if (!limitMinutes) return 0;
  const whole = Math.round((usedMinutes / limitMinutes) * 100);
  return usedMinutes < limitMinutes ? Math.min(99, whole) : whole;
}
