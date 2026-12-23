import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { upcomingPaychecks } from "@/lib/dashboard-insights";
import { addDays, daysBetween, payPeriodFor, summarizePayPeriods, unpaidPayPeriods, type PaySchedule } from "@/lib/pay-period";
import type { WorkedShift } from "@/lib/period-totals";
import { allocateShiftMinutes, weekEndFor, weekStartDateFor } from "@/lib/time";
import { allocateWeekMinutes, buildJobLimitRows, type JobLimitRow } from "@/lib/week-meter";

/**
 * The live figures on each card of the jobs list: this pay period so far, this
 * week against the job's own cap, and the last few weeks of hours.
 *
 * Nothing here is a new rule. The pay period comes from `summarizePayPeriods`
 * (so a card reads the same cents as the dashboard's Pay periods card), the
 * week from `allocateWeekMinutes` and `buildJobLimitRows` (the shift log's
 * limit rows and the header meter's ladder), and the sparkline adds worked
 * local-day slices from `allocateShiftMinutes`. The page reads one window of
 * shifts for all of it (`jobCardStatsWindow`).
 */

/** How many weeks the sparkline covers, the current week last. */
export const SPARKLINE_WEEKS = 8;

export type JobCardStatsJob = { id: string; name: string; color: string; weeklyLimitMinutes: number | null; schedule: PaySchedule | null };

export type JobCardPeriod = {
  start: string;
  end: string;
  /** Whole days in the period. */
  lengthDays: number;
  /** Today included, so the last day of a period reads "1 day left". */
  daysLeft: number;
  /** Days gone, today included, as a whole percentage of the period. */
  progressPercent: number;
  /** The job's next payday, the date the dashboard's Payday card shows. */
  payday: string | null;
  /** Days from today to that payday; 0 on the day itself. Null with no payday set. */
  daysToPayday: number | null;
  /** What it pays, when it is for an earlier period than the one on the card; null when it is this one's. */
  paydayNetCents: number | null;
  workedMinutes: number;
  netCents: number;
};

export type JobCardStats = {
  period: JobCardPeriod | null;
  week: JobLimitRow;
  /** Worked minutes per week, oldest first, the current week (worked so far) last. */
  weeklyMinutes: number[];
};

/**
 * The span of shifts the cards need: from the earliest of the sparkline's
 * first week, any job's current pay period start and any earlier period still
 * waiting to be paid, to the end of this week (the cap counts shifts planned
 * later in the week, as the trigger does).
 */
export function jobCardStatsWindow(jobs: Pick<JobCardStatsJob, "schedule">[], now: Date, timeZone: string, weekStartsOn: number) {
  const today = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  let first = sparklineStart(now, timeZone, weekStartsOn);
  for (const job of jobs) {
    if (!job.schedule) continue;
    for (const { start } of [payPeriodFor(today, job.schedule), ...unpaidPayPeriods(today, job.schedule)]) {
      if (start < first) first = start;
    }
  }
  return { start: fromZonedTime(`${first}T00:00:00`, timeZone), end: weekEndFor(now, timeZone, weekStartsOn) };
}

function sparklineStart(now: Date, timeZone: string, weekStartsOn: number) {
  return addDays(weekStartDateFor(now, timeZone, weekStartsOn), -7 * (SPARKLINE_WEEKS - 1));
}

/** Worked minutes per week, split at local midnights and clipped at `now`. */
export function weeklyWorkedMinutes(shifts: Pick<WorkedShift, "startsAt" | "endsAt">[], now: Date, timeZone: string, weekStartsOn: number) {
  const first = sparklineStart(now, timeZone, weekStartsOn);
  const weeks = Array.from({ length: SPARKLINE_WEEKS }, () => 0);
  for (const shift of shifts) {
    if (shift.startsAt >= now) continue;
    const workedEnd = shift.endsAt < now ? shift.endsAt : now;
    for (const slice of allocateShiftMinutes(shift.startsAt, workedEnd, timeZone)) {
      const index = Math.floor(daysBetween(first, slice.date) / 7);
      if (index >= 0 && index < SPARKLINE_WEEKS) weeks[index] += slice.minutes;
    }
  }
  return weeks;
}

/** Every job's card figures, keyed by job id. */
export function summarizeJobCards({ jobs, shifts, now, timeZone, weekStartsOn }: {
  jobs: JobCardStatsJob[];
  shifts: WorkedShift[];
  now: Date;
  timeZone: string;
  weekStartsOn: number;
}): Map<string, JobCardStats> {
  const today = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  const periods = new Map(summarizePayPeriods({ jobs, shifts, now, timeZone }).map((summary) => [summary.jobId, summary]));
  const weekJobs = allocateWeekMinutes(jobs.map((job) => ({ id: job.id, name: job.name, color: job.color, limitMinutes: job.weeklyLimitMinutes })), shifts, now, timeZone, weekStartsOn);
  // `buildJobLimitRows` drops a job with no cap and no time this week; the
  // card still wants its (empty) row, so the row is built for each job alone.
  const weeks = new Map(weekJobs.map((job) => [job.id, buildJobLimitRows([job])[0] ?? emptyWeek(job)]));

  return new Map(jobs.map((job) => {
    const summary = periods.get(job.id);
    const period: JobCardPeriod | null = summary ? (() => {
      const { current } = summary;
      // Until its payday comes, an earlier period's paycheck is the next one.
      const next = upcomingPaychecks([summary])[0];
      const earlier = next && next.start < current.start ? next : null;
      const payday = earlier?.payday ?? current.payday;
      const lengthDays = daysBetween(current.start, current.end);
      const gone = daysBetween(current.start, today) + 1;
      return {
        start: current.start,
        end: current.end,
        lengthDays,
        daysLeft: current.daysLeft,
        progressPercent: Math.min(100, Math.max(0, Math.round((gone / lengthDays) * 100))),
        payday,
        daysToPayday: payday === null ? null : daysBetween(today, payday),
        paydayNetCents: earlier?.worked.netCents ?? null,
        workedMinutes: current.worked.minutes,
        netCents: current.worked.netCents,
      };
    })() : null;
    return [job.id, {
      period,
      week: weeks.get(job.id)!,
      weeklyMinutes: weeklyWorkedMinutes(shifts.filter((shift) => shift.jobId === job.id), now, timeZone, weekStartsOn),
    }];
  }));
}

function emptyWeek(job: { id: string; name: string; color: string }): JobLimitRow {
  return { id: job.id, name: job.name, color: job.color, loggedMinutes: 0, plannedMinutes: 0, limitMinutes: null, percent: 0, tone: "calm", loggedWidth: 0, scheduledWidth: 0 };
}

/** "Payday today", "Payday tomorrow", "Payday in 3 days"; with no payday set, when the period ends. */
export function paydayLabel(period: Pick<JobCardPeriod, "daysToPayday" | "daysLeft">) {
  if (period.daysToPayday !== null) {
    if (period.daysToPayday <= 0) return "Payday today";
    if (period.daysToPayday === 1) return "Payday tomorrow";
    return `Payday in ${period.daysToPayday} days`;
  }
  return period.daysLeft <= 1 ? "Period ends today" : `Period ends in ${period.daysLeft} days`;
}

/**
 * The sparkline's points in a `width` by `height` box: one per week, spread
 * evenly, zero on the baseline and the busiest week at the top (inset by
 * `pad` so a round line cap is not clipped). All zero draws a flat baseline.
 */
export function sparklinePoints(values: readonly number[], width: number, height: number, pad = 1.5) {
  const top = Math.max(...values, 0);
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  return values.map((value, index) => {
    const x = pad + index * step;
    const y = top ? height - pad - (value / top) * (height - pad * 2) : height - pad;
    return [Number(x.toFixed(2)), Number(y.toFixed(2))] as const;
  });
}
