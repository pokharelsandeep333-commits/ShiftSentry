import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { shiftMonthKey } from "@/lib/earnings-range";
import { addDays, isCalendarDate, type Paycheck, type PayPeriodSummary } from "@/lib/pay-period";
import { addWorkedMinutes, createTotals, finalizeTotals, type WorkedShift } from "@/lib/period-totals";
import { allocateShiftMinutes, weekStartFor, weekEndFor } from "@/lib/time";
import type { PeriodJobTotal, ShiftSummary } from "@/lib/types";

export type DashboardShift = WorkedShift & { id: string };
export type RecentCompletedShift = ShiftSummary & { minutes: number; netCents: number };
export type WorkDay = {
  date: string;
  weekday: string;
  dayNumber: string;
  isToday: boolean;
  workedMinutes: number;
  scheduledMinutes: number;
  shifts: (ShiftSummary & { minutes: number })[];
};
/** One shift's place on the week's pay climb, clipped to the week and split at now. */
export type PayClimbStep = ShiftSummary & { earnedNetCents: number; plannedNetCents: number };

/** Uses the same per-local-day rounding as every existing earnings total. */
export function workedWithin(shifts: WorkedShift[], start: Date, end: Date, timeZone: string) {
  const total = createTotals();
  for (const shift of shifts) {
    const first = shift.startsAt > start ? shift.startsAt : start;
    const last = shift.endsAt < end ? shift.endsAt : end;
    if (last <= first) continue;
    for (const slice of allocateShiftMinutes(shift, timeZone, first, last)) {
      addWorkedMinutes(total, slice.minutes, { id: shift.jobId, name: shift.jobName, color: shift.jobColor }, shift);
    }
  }
  return finalizeTotals(total);
}

/** Derived from the dashboard's existing RLS query; no additional requests. */
export function buildDashboardInsights(shifts: DashboardShift[], now: Date, timeZone: string, weekStartsOn: number) {
  const start = weekStartFor(now, timeZone, weekStartsOn);
  const end = weekEndFor(now, timeZone, weekStartsOn);
  const firstDay = formatInTimeZone(start, timeZone, "yyyy-MM-dd");
  const today = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  const days: WorkDay[] = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(firstDay, index);
    return { date, weekday: formatInTimeZone(`${date}T12:00:00Z`, "UTC", "EEE"), dayNumber: String(Number(date.slice(-2))), isToday: date === today, workedMinutes: 0, scheduledMinutes: 0, shifts: [] };
  });
  const lookup = new Map(days.map((day) => [day.date, day]));
  for (const shift of shifts) {
    const first = shift.startsAt > start ? shift.startsAt : start;
    const last = shift.endsAt < end ? shift.endsAt : end;
    if (last <= first) continue;
    const worked = new Map(allocateShiftMinutes(shift, timeZone, first, last < now ? last : now).map((slice) => [slice.date, slice.minutes]));
    for (const slice of allocateShiftMinutes(shift, timeZone, first, last)) {
      const day = lookup.get(slice.date);
      if (!day) continue;
      const minutes = Math.min(slice.minutes, worked.get(slice.date) ?? 0);
      day.workedMinutes += minutes;
      day.scheduledMinutes += slice.minutes - minutes;
      day.shifts.push({ id: shift.id, jobId: shift.jobId, jobName: shift.jobName, jobColor: shift.jobColor, startsAt: shift.startsAt.toISOString(), endsAt: shift.endsAt.toISOString(), minutes: slice.minutes });
    }
  }
  days.forEach((day) => day.shifts.sort((a, b) => a.startsAt.localeCompare(b.startsAt)));

  // Split at now with the same slicing as the week total and the forecast, so
  // the steps add up to exactly the earned and projected figures.
  const payClimb: PayClimbStep[] = shifts.flatMap((shift) => {
    const first = shift.startsAt > start ? shift.startsAt : start;
    const last = shift.endsAt < end ? shift.endsAt : end;
    if (last <= first) return [];
    const earned = first < now ? workedWithin([shift], first, last < now ? last : now, timeZone).earnings.netCents : 0;
    const planned = last > now ? workedWithin([shift], first > now ? first : now, last, timeZone).earnings.netCents : 0;
    return [{ id: shift.id, jobId: shift.jobId, jobName: shift.jobName, jobColor: shift.jobColor, startsAt: first.toISOString(), endsAt: last.toISOString(), earnedNetCents: earned, plannedNetCents: planned }];
  }).sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));

  // Shift local dates, not 168 hours: DST must not move the comparison by an hour.
  const previousStart = fromZonedTime(`${addDays(firstDay, -7)}T00:00:00`, timeZone);
  const previousThrough = fromZonedTime(`${addDays(today, -7)}T${formatInTimeZone(now, timeZone, "HH:mm:ss.SSS")}`, timeZone);
  // The same day and time last month, or that month's last day when it is shorter.
  const lastMonth = shiftMonthKey(today.slice(0, 7), -1);
  const sameDay = `${lastMonth}-${today.slice(8)}`;
  const lastMonthThrough = isCalendarDate(sameDay) ? fromZonedTime(`${sameDay}T${formatInTimeZone(now, timeZone, "HH:mm:ss.SSS")}`, timeZone) : fromZonedTime(`${today.slice(0, 7)}-01T00:00:00`, timeZone);
  const remaining = workedWithin(shifts, now, end, timeZone);
  return {
    snapshotAt: now.toISOString(),
    weekDays: days,
    weekStartsAt: start.toISOString(),
    weekEndsAt: end.toISOString(),
    payClimb,
    weekForecast: {
      remainingMinutes: remaining.minutes,
      remainingNetCents: remaining.earnings.netCents,
      remainingShiftCount: shifts.filter((shift) => shift.endsAt > now && shift.startsAt < end).length,
    },
    weekComparison: {
      previous: workedWithin(shifts, previousStart, previousThrough, timeZone),
      throughLabel: formatInTimeZone(now, timeZone, "EEEE, h:mm a"),
    },
    earlier: {
      lastWeek: workedWithin(shifts, previousStart, start, timeZone),
      weekBefore: workedWithin(shifts, fromZonedTime(`${addDays(firstDay, -14)}T00:00:00`, timeZone), previousStart, timeZone),
      lastMonthByNow: workedWithin(shifts, fromZonedTime(`${lastMonth}-01T00:00:00`, timeZone), lastMonthThrough, timeZone),
    },
  };
}

/** Completed shifts only; use the paged history so old but latest work still appears. */
export function recentCompletedShifts(shifts: DashboardShift[], now: Date, timeZone: string, count = 5): RecentCompletedShift[] {
  return shifts.filter((shift) => shift.endsAt <= now && shift.endsAt > shift.startsAt)
    .sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime() || a.id.localeCompare(b.id))
    .slice(0, count)
    .map((shift) => {
      const total = workedWithin([shift], shift.startsAt, shift.endsAt, timeZone);
      return { id: shift.id, jobId: shift.jobId, jobName: shift.jobName, jobColor: shift.jobColor, startsAt: shift.startsAt.toISOString(), endsAt: shift.endsAt.toISOString(), minutes: total.minutes, netCents: total.earnings.netCents };
    });
}

/** Derive a comparison rate from earned pay, never from today's configured job rate. */
export function jobEarningsBreakdown(jobs: PeriodJobTotal[]) {
  const netTotal = jobs.reduce((total, job) => total + job.netCents, 0);
  return [...jobs].sort((a, b) => b.netCents - a.netCents || b.minutes - a.minutes || a.name.localeCompare(b.name))
    .map((job) => ({ ...job, netPerHourCents: job.minutes > 0 ? Math.round(job.netCents * 60 / job.minutes) : null, sharePercent: netTotal > 0 ? Math.round(job.netCents / netTotal * 100) : null }));
}

export type UpcomingPaycheck = Paycheck & { jobId: string; jobName: string; jobColor: string };

/**
 * Every paycheck still to come across the jobs, soonest first. One entry per
 * job and period, never added together: two jobs that pay on the same day still
 * pay twice. A period with nothing worked or planned pays nothing, so it is left out.
 */
export function upcomingPaychecks(periods: Pick<PayPeriodSummary, "jobId" | "jobName" | "jobColor" | "paychecks">[]): UpcomingPaycheck[] {
  return periods.flatMap(({ jobId, jobName, jobColor, paychecks }) => paychecks
    .filter((paycheck) => paycheck.worked.minutes + paycheck.scheduled.minutes > 0)
    .map((paycheck) => ({ ...paycheck, jobId, jobName, jobColor })))
    .sort((a, b) => a.payday.localeCompare(b.payday) || a.jobName.localeCompare(b.jobName) || a.start.localeCompare(b.start));
}
