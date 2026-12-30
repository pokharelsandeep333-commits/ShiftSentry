import { formatInTimeZone } from "date-fns-tz";
import { calculateEarnings, formatCents, paidShiftMinutes, type PaySnapshot } from "@/lib/earnings";
import type { WorkedShift } from "@/lib/period-totals";

/**
 * Planned shifts still at other pay than their job has now. A shift keeps the
 * pay it was saved with, so after a raise the ones already planned forecast the
 * old pay until `use_job_pay_for_planned_shifts` is asked to change them.
 */
export type OlderPay = {
  /** The local day the shift starts. */
  day: string;
  hourlyRateCents: number;
  /** The shift's take-home as saved, and at the job's pay now. */
  netCents: number;
  newNetCents: number;
};

const ratesOf = (pay: PaySnapshot) => pay.deductions.map((deduction) => deduction.rateBasisPoints).sort((a, b) => a - b).join();

/** Whether two shifts of the same length would be paid differently. A renamed deduction takes the same. The SQL function has the same test. */
export function hasOlderPay(was: PaySnapshot, now: PaySnapshot) {
  return was.hourlyRateCents !== now.hourlyRateCents || was.taxRateBasisPoints !== now.taxRateBasisPoints || ratesOf(was) !== ratesOf(now);
}

export function olderPay(planned: readonly WorkedShift[], pay: PaySnapshot, timeZone: string): OlderPay[] {
  return planned.filter((shift) => hasOlderPay(shift, pay)).map((shift) => {
    const minutes = paidShiftMinutes(shift.startsAt, shift.endsAt, shift.unpaidBreakMinutes);
    return { day: formatInTimeZone(shift.startsAt, timeZone, "yyyy-MM-dd"), hourlyRateCents: shift.hourlyRateCents, netCents: calculateEarnings(minutes, shift).netCents, newNetCents: calculateEarnings(minutes, pay).netCents };
  });
}

/** What using the new pay from a local day on would change. `list` is earliest first. */
export function payChangeFrom(list: readonly OlderPay[], from: string) {
  const changed = list.filter((shift) => shift.day >= from);
  return {
    count: changed.length,
    first: changed[0]?.day ?? null,
    last: changed.at(-1)?.day ?? null,
    netCents: changed.reduce((total, shift) => total + shift.netCents, 0),
    newNetCents: changed.reduce((total, shift) => total + shift.newNetCents, 0),
  };
}

export const plannedShifts = (count: number) => `${count} planned shift${count === 1 ? "" : "s"}`;

/** "4 planned shifts are still at $17.00 an hour." */
export function olderPayLine(list: readonly OlderPay[], hourlyRateCents: number) {
  const rates = [...new Set(list.map((shift) => shift.hourlyRateCents))].filter((rate) => rate !== hourlyRateCents).sort((a, b) => a - b);
  const [be, have] = list.length === 1 ? ["is", "has"] : ["are", "have"];
  if (!rates.length) return `${plannedShifts(list.length)} still ${have} your old tax or deductions.`;
  if (rates.length === 1 && list.every((shift) => shift.hourlyRateCents === rates[0])) return `${plannedShifts(list.length)} ${be} still at ${formatCents(rates[0])} an hour.`;
  return `${plannedShifts(list.length)} still ${have} older pay.`;
}
