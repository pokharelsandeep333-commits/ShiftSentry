import { addMonths, monthLabel } from "./calendar-range";
import { addLocalDays, weekStartDate, weekdayOf } from "./day-track";
import type { Display } from "./display-preferences";
import { weekLabel, type LogPlace, type LogView } from "./shift-log";

/**
 * What the shift log lists and in which order, for its three views. Pure, so it
 * is tested without a browser. A week is named by its first local date, a month
 * by `YYYY-MM` and a year by `YYYY`: all sort as text.
 *
 * A shift belongs to the local day it starts on, whole, and so to one week, one
 * month and one year. The Overview and the report split it at midnight instead;
 * this page is for finding a shift again, and one that appeared twice would be
 * worse than one that appears slightly early.
 */
export type DeckShift = {
  id: string;
  jobId: string;
  startsAt: string;
  endsAt: string;
  /** The local date it starts on. */
  day: string;
  minutes: number;
  netCents: number | null;
  unpaidBreakMinutes: number;
  note: string | null;
  /** Follows a Google event, on its own or one of a repeating series. */
  google?: "once" | "series";
};

/** `today` and the week it is in, as local dates, and the instant that parts worked from upcoming. */
export type DeckClock = { now: string; today: string; week: string; weekStartsOn: number };

export const monthOf = (day: string) => day.slice(0, 7);
const yearOf = (day: string) => day.slice(0, 4);

/** The first day of a week, month or year, and the day after its last. */
export function spanOf(view: LogView, key: string): [string, string] {
  if (view === "week") return [key, addLocalDays(key, 7)];
  if (view === "month") return [`${key}-01`, `${monthOf(addMonths(`${key}-01`, 1))}-01`];
  return [`${key}-01-01`, `${Number(key) + 1}-01-01`];
}

/** Not started yet: the same line the Upcoming and Worked filters draw. */
export const isAhead = (shift: Pick<DeckShift, "startsAt">, now: string) => Date.parse(shift.startsAt) > Date.parse(now);

/** The shifts whose day is in [from, to), of a list in order of their start. */
export function between(shifts: DeckShift[], from: string, to: string) {
  const first = (day: string) => {
    let low = 0, high = shifts.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (shifts[middle].day < day) low = middle + 1; else high = middle;
    }
    return low;
  };
  return shifts.slice(first(from), first(to));
}

/** Null means no shift of that kind, which is not the same as shifts worth nothing. */
export type DeckSum = { count: number; minutes: number; earned: number | null; planned: number | null };

/** What started shifts earned and what the rest will bring, apart from each other. */
export function sumOf(shifts: DeckShift[], now: string): DeckSum {
  const sum: DeckSum = { count: shifts.length, minutes: 0, earned: null, planned: null };
  for (const shift of shifts) {
    sum.minutes += shift.minutes;
    const kind = isAhead(shift, now) ? "planned" : "earned";
    sum[kind] = (sum[kind] ?? 0) + (shift.netCents ?? 0);
  }
  return sum;
}

/** The month a week is shown under when the log zooms out: this month for this week, else the one with most of its days. */
export const monthOfWeek = (week: string, clock: DeckClock) => monthOf(week === clock.week ? clock.today : addLocalDays(week, 3));

/**
 * The weeks, months or years to turn through, latest first. Without a filter
 * the present one is always there, and so is any week with a note, so a note
 * never disappears with the week's last shift.
 */
export function deckKeys(view: LogView, shifts: DeckShift[], clock: DeckClock, noteWeeks: string[], filtered: boolean) {
  const keys = new Set(shifts.map(({ day }) => view === "week" ? weekStartDate(day, clock.weekStartsOn) : view === "month" ? monthOf(day) : yearOf(day)));
  if (!filtered) {
    keys.add(presentKey(view, clock));
    for (const week of noteWeeks) keys.add(view === "week" ? week : view === "month" ? monthOfWeek(week, clock) : yearOf(addLocalDays(week, 3)));
  }
  return [...keys].sort().reverse();
}

export const presentKey = (view: LogView, clock: DeckClock) => view === "week" ? clock.week : view === "month" ? monthOf(clock.today) : yearOf(clock.today);

/** Where `wanted` is among keys that run latest first, or else the next one back, or else the last. */
export function nearestKey(keys: string[], wanted: string) {
  const at = keys.findIndex((key) => key <= wanted);
  return at < 0 ? keys.length - 1 : at;
}

/** A month's weeks: in this month, this week on top, then the ones ahead, nearest first, then back to the 1st. Any other month runs from its end to the 1st. */
export function weeksOfMonth(month: string, shifts: DeckShift[], clock: DeckClock, noteWeeks: string[], filtered: boolean) {
  const [from, to] = spanOf("month", month);
  const weeks: string[] = [];
  for (let week = weekStartDate(from, clock.weekStartsOn); week < to; week = addLocalDays(week, 7)) {
    const [first, after] = partOfWeek(week, month);
    if (between(shifts, first, after).length || (!filtered && (week === clock.week || noteWeeks.includes(week)))) weeks.push(week);
  }
  weeks.reverse();
  if (!weeks.includes(clock.week)) return weeks;
  return [clock.week, ...weeks.filter((week) => week > clock.week).reverse(), ...weeks.filter((week) => week < clock.week)];
}

/** The days of a week that lie in a month, as [first, day after the last). */
export function partOfWeek(week: string, month: string): [string, string] {
  const [from, to] = spanOf("month", month), end = addLocalDays(week, 7);
  return [week > from ? week : from, end < to ? end : to];
}

/** The rest of a week that its month cut off, if any: its first and last day, and the month they are in. */
export function restOfWeek(week: string, month: string): { first: string; last: string; month: string } | null {
  const [from, to] = spanOf("month", month), last = addLocalDays(week, 6);
  if (week < from) return { first: week, last: addLocalDays(from, -1), month: monthOf(week) };
  return last >= to ? { first: to, last, month: monthOf(last) } : null;
}

/** One square per day of a month, filled when it was worked and outlined when it is planned, in up to two job ids. `lead` is how many days of the first week come before the 1st. */
export function monthDays(month: string, shifts: DeckShift[], clock: DeckClock) {
  const [from, to] = spanOf("month", month);
  const days: { day: string; kind: "worked" | "planned" | "none"; jobs: string[] }[] = [];
  const byDay = groupByDay(between(shifts, from, to));
  for (let day = from; day < to; day = addLocalDays(day, 1)) {
    const all = byDay.get(day) ?? [], worked = all.filter((shift) => !isAhead(shift, clock.now));
    const shown = worked.length ? worked : all;
    days.push({ day, kind: worked.length ? "worked" : all.length ? "planned" : "none", jobs: [...new Set(shown.map((shift) => shift.jobId))].slice(0, 2) });
  }
  return { lead: (weekdayOf(from) - clock.weekStartsOn + 7) % 7, days };
}

/** A week's shifts under the days they start on, in order. */
export function groupByDay(shifts: DeckShift[]) {
  const days = new Map<string, DeckShift[]>();
  for (const shift of shifts) days.set(shift.day, [...(days.get(shift.day) ?? []), shift]);
  return days;
}

/** What a card is called. The weeks beside this one have names of their own. */
export function deckName(view: LogView, key: string, clock: DeckClock, display: Pick<Display, "range">) {
  if (view === "month") return monthLabel(key);
  if (view === "year") return key;
  return key === clock.week ? "This week" : key === addLocalDays(clock.week, 7) ? "Next week" : key === addLocalDays(clock.week, -7) ? "Last week" : weekLabel(display, key);
}

/** What stands under a week's name: its dates when it has a name of its own, else how far away it is. */
export function weekDistance(week: string, clock: DeckClock, display: Pick<Display, "range">) {
  const weeks = Math.round((Date.parse(clock.week) - Date.parse(week)) / 604_800_000);
  return Math.abs(weeks) < 2 ? weekLabel(display, week) : weeks > 0 ? `${weeks} weeks ago` : `In ${-weeks} weeks`;
}

/**
 * Where zooming lands. Out from a week is its month, with that week marked, and
 * its year; in again is where you were, unless you have moved to a month or a
 * year that does not hold it.
 */
export function zoomKey(to: LogView, from: LogPlace, last: Partial<Record<LogView, string>>, clock: DeckClock): string {
  const holds = (key: string | undefined, inside: (key: string) => boolean) => key !== undefined && inside(key) ? key : null;
  if (from.view === "week") return to === "month" ? monthOfWeek(from.at, clock) : yearOf(monthOfWeek(from.at, clock));
  if (from.view === "month") {
    if (to === "year") return yearOf(from.at);
    return (from.open || null) ?? holds(last.week, (week) => monthOfWeek(week, clock) === from.at) ?? (from.at === monthOf(clock.today) ? clock.week : weekStartDate(addLocalDays(spanOf("month", from.at)[1], -1), clock.weekStartsOn));
  }
  const month = holds(last.month, (key) => yearOf(key) === from.at) ?? (from.at === yearOf(clock.today) ? monthOf(clock.today) : from.at > yearOf(clock.today) ? `${from.at}-01` : `${from.at}-12`);
  return to === "month" ? month : zoomKey("week", { view: "month", at: month, open: "" }, last, clock);
}
