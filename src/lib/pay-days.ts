import { daysBetween, lastDayOf, payPeriodFor, previousPayPeriod, type PaySchedule } from "./pay-period";

/** Which of a pay schedule's two days a click on its calendar sets. */
export type PayDayPick = "start" | "payday";

const ORDINALS = new Intl.PluralRules("en-US", { type: "ordinal" });
const SUFFIXES: Record<Intl.LDMLPluralRule, string> = { one: "st", two: "nd", few: "rd", zero: "th", many: "th", other: "th" };
/** "1st", "22nd", "15th". */
export const ordinal = (day: number) => `${day}${SUFFIXES[ORDINALS.select(day)]}`;

/** What one paycheck covers, in the person's words. */
export const cycleOf = (schedule: PaySchedule) => schedule.kind === "monthly_day" ? "pay month" : schedule.intervalWeeks === 1 ? "pay week" : "pay period";

/** The line over the calendar: what a click sets right now. */
export const pickWords = (schedule: PaySchedule, pick: PayDayPick) => pick === "start" ? `Pick the day your ${cycleOf(schedule)} starts` : "Pick the day you get paid";

/**
 * Days from the end of a pay period to the payday clicked: of this period when
 * the day comes after it, or else of the last one to have ended by then.
 */
export function offsetFor(day: string, today: string, schedule: PaySchedule) {
  const fromThis = daysBetween(lastDayOf(payPeriodFor(today, schedule)), day);
  return fromThis >= 0 && fromThis <= 31 ? fromThis : daysBetween(lastDayOf(previousPayPeriod(payPeriodFor(day, schedule), schedule)), day);
}
