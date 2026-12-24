import { formatInTimeZone } from "date-fns-tz";
import { DAY_MINUTES, SNAP_MINUTES, addLocalDays, weekdayOf } from "./day-track";
import { calculateEarnings, paidShiftMinutes, type PaySnapshot } from "./earnings";
import { breakThatFits, localToInstant, paidMinutesWithin, startOfLocalDay, weekStartDateFor } from "./time";

/**
 * The first setup (`/setup`): its steps, and the week it plans. Pure, so the
 * figures beside the questions are tested, and the action that saves the
 * shifts reads their times the same way the page drew them.
 */

export const SETUP_STEPS = ["you", "job", "limit", "shifts", "done"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
/** The steps with a question, which the progress bars and the Overview's card show. */
export type SetupQuestion = Exclude<SetupStep, "done">;
export const SETUP_QUESTIONS: SetupQuestion[] = ["you", "job", "limit", "shifts"];

export const setupHref = (step: SetupStep) => `/setup?step=${step}`;

export type SetupProgress = Record<SetupQuestion, boolean>;

/** What an account has answered so far, read from what it holds: nothing about the setup itself is stored. */
export function setupProgress(account: { name: string | null; hasJob: boolean; limitMinutes: number | null; hasShift: boolean }): SetupProgress {
  return { you: Boolean(account.name?.trim()), job: account.hasJob, limit: account.limitMinutes !== null, shifts: account.hasShift };
}

/** Where to go on: the step asked for, or the first one left. Shifts need a job to belong to. */
export function setupStepFor(asked: unknown, progress: SetupProgress): SetupQuestion {
  const step = SETUP_QUESTIONS.find((id) => id === asked) ?? SETUP_QUESTIONS.find((id) => !progress[id]) ?? "shifts";
  return step === "shifts" && !progress.job ? "job" : step;
}

/** The day track runs from 6 AM to 6 AM, so an overnight shift is one piece. Minutes count from midnight of the shift's day. */
export const TRACK_START = 6 * 60;
export const TRACK_END = TRACK_START + DAY_MINUTES;
export const SHORTEST_SHIFT = 30;

export type Hours = { from: number; to: number };

export const USUAL_HOURS: (Hours & { name: string })[] = [
  { name: "Morning", from: 480, to: 720 },
  { name: "Afternoon", from: 720, to: 1020 },
  { name: "Evening", from: 1020, to: 1320 },
  { name: "Overnight", from: 1320, to: 1800 },
];

/** Whether these are hours the track can hold: quarter hours inside it, half an hour or longer. */
export function areTrackHours({ from, to }: Hours) {
  return [from, to].every((minute) => Number.isInteger(minute) && minute % SNAP_MINUTES === 0) && from >= TRACK_START && to <= TRACK_END && to - from >= SHORTEST_SHIFT;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Drags one end of the shift, or all of it, by `minutes`. */
export function dragHours(hours: Hours, part: "from" | "to" | "all", minutes: number): Hours {
  const snap = (minute: number) => Math.round(minute / SNAP_MINUTES) * SNAP_MINUTES;
  if (part === "from") return { ...hours, from: clamp(snap(hours.from + minutes), TRACK_START, hours.to - SHORTEST_SHIFT) };
  if (part === "to") return { ...hours, to: clamp(snap(hours.to + minutes), hours.from + SHORTEST_SHIFT, TRACK_END) };
  const length = hours.to - hours.from;
  const from = clamp(snap(hours.from + minutes), TRACK_START, TRACK_END - length);
  return { from, to: from + length };
}

/** The seven days of the week `ahead` weeks after the one `now` is in. */
export function weekDaysFrom(now: Date, timeZone: string, weekStartsOn: number, ahead = 0) {
  const first = addLocalDays(weekStartDateFor(now, timeZone, weekStartsOn), ahead * 7);
  return Array.from({ length: 7 }, (_, index) => addLocalDays(first, index));
}

/** From the fourth day of a week on, most of it is over, so the setup opens on the next one. */
export function opensOnNextWeek(now: Date, timeZone: string, weekStartsOn: number) {
  return weekDaysFrom(now, timeZone, weekStartsOn).indexOf(formatInTimeZone(now, timeZone, "yyyy-MM-dd")) >= 3;
}

/** The instants of a shift on a local day. Hours past midnight fall on the day after. */
export function shiftOn(day: string, { from, to }: Hours, timeZone: string) {
  const at = (minute: number) => {
    const past = Math.floor(minute / DAY_MINUTES);
    const time = `${String(Math.floor((minute % DAY_MINUTES) / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
    return localToInstant(`${addLocalDays(day, past)}T${time}`, timeZone);
  };
  return { startsAt: at(from), endsAt: at(to) };
}

export type PlannedDay = { day: string; netCents: number; /** This shift goes over the weekly limit. */ over: boolean };
export type WeekPlan = { shifts: PlannedDay[]; /** The minutes that count toward this week: a shift past its last midnight leaves the rest to the next. */ parts: number[]; usedMinutes: number; netCents: number };

/** The same hours on each of `days`, priced as the shifts will be saved and counted as the weekly limit counts them. */
export function planWeek({ week, days, hours, timeZone, pay, unpaidBreakMinutes = 0, limitMinutes }: { week: string[]; days: string[]; hours: Hours; timeZone: string; pay: PaySnapshot; unpaidBreakMinutes?: number; limitMinutes: number | null }): WeekPlan {
  const plan: WeekPlan = { shifts: [], parts: [], usedMinutes: 0, netCents: 0 };
  const starts = startOfLocalDay(week[0], timeZone);
  const ends = startOfLocalDay(addLocalDays(week[6], 1), timeZone);
  for (const day of week) {
    if (!days.includes(day)) continue;
    const span = shiftOn(day, hours, timeZone);
    const unpaid = breakThatFits(unpaidBreakMinutes, paidShiftMinutes(span.startsAt, span.endsAt, 0));
    const minutes = paidMinutesWithin({ ...span, unpaidBreakMinutes: unpaid }, starts, ends);
    const { netCents } = calculateEarnings(paidShiftMinutes(span.startsAt, span.endsAt, unpaid), pay);
    plan.usedMinutes += minutes;
    plan.netCents += netCents;
    plan.parts.push(minutes);
    plan.shifts.push({ day, netCents, over: limitMinutes !== null && plan.usedMinutes > limitMinutes });
  }
  return plan;
}

/** "9a", "5:30p", or "17:30": an hour with no room for more. */
export function shortClock(minute: number, is24 = false) {
  const inDay = minute % DAY_MINUTES;
  const hour = Math.floor(inDay / 60);
  const rest = inDay % 60;
  const minutes = String(rest).padStart(2, "0");
  if (is24) return `${String(hour).padStart(2, "0")}:${minutes}`;
  return `${hour % 12 || 12}${rest ? `:${minutes}` : ""}${hour < 12 ? "a" : "p"}`;
}

/** The days of `week` that fall on the picked weekdays (0 is Sunday), so a pick stays when the week changes. */
export const daysOn = (week: string[], weekdays: number[]) => week.filter((day) => weekdays.includes(weekdayOf(day)));

/** "Los Angeles", from a zone or from its label in the list ("America/Los Angeles · GMT-8"). */
export const cityOf = (timeZone: string) => timeZone.split(" · ")[0].split("/").pop()!.replace(/_/g, " ");
