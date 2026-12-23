import { formatInTimeZone } from "date-fns-tz";
import type { CalendarShiftInput } from "./calendar-layout";
import type { CalendarRange } from "./calendar-range";
import { shiftMinutes, weekPay } from "./shift-log";

export type CalendarTotals = { minutes: number; earned: number | null; planned: number | null };

/**
 * The hours and pay of the week or month on screen, by the Shifts page's rule,
 * so a week reads the same on both: a shift counts whole in the range it
 * starts in, and as earned once it has started. A month leaves out the days of
 * its neighbours that fill the grid. Null when nothing starts in the range.
 */
export function calendarTotals(shifts: CalendarShiftInput[], range: Pick<CalendarRange, "view" | "days" | "month">, timeZone: string, now: Date): CalendarTotals | null {
  const inside = shifts.filter((shift) => {
    const day = formatInTimeZone(shift.startsAt, timeZone, "yyyy-MM-dd");
    return range.view === "week" ? range.days.includes(day) : day.startsWith(range.month);
  }).map((shift) => ({ starts_at: shift.startsAt, ends_at: shift.endsAt, unpaid_break_minutes: shift.unpaidBreakMinutes, net_cents: shift.netCents ?? null }));
  if (!inside.length) return null;
  return { minutes: inside.reduce((sum, shift) => sum + shiftMinutes(shift), 0), ...weekPay(inside, now) };
}
