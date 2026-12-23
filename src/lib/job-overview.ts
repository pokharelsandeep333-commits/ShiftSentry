import { formatInTimeZone } from "date-fns-tz";
import { workedWithin } from "@/lib/dashboard-insights";
import { SPARKLINE_WEEKS, jobCardStatsWindow, summarizeJobCards, type JobCardStats, type JobCardStatsJob } from "@/lib/job-card-stats";
import { addDays, payPeriodsBack, summarizePayHistory, type PayPeriodHistoryEntry } from "@/lib/pay-period";
import type { WorkedShift } from "@/lib/period-totals";
import { startOfLocalDay, weekStartDateFor } from "@/lib/time";

/** How much of each list the page shows; the whole of it is a link away. */
export const JOB_SHIFTS_AHEAD = 3;
export const JOB_SHIFTS_WORKED = 5;
export const JOB_PAYCHECKS = 4;

export type JobShift = { id: string; startsAt: string; endsAt: string; minutes: number; netCents: number };
export type JobOverview = JobCardStats & {
  /** The period under way, with what is still planned in it. Null with no pay schedule. */
  current: PayPeriodHistoryEntry | null;
  /** The latest pay periods with time in them, and always the current one, newest first. */
  paychecks: PayPeriodHistoryEntry[];
  /** `weeklyMinutes` with the day each week starts on, oldest first. */
  weeks: { start: string; minutes: number }[];
};

type Zone = { now: Date; timeZone: string; weekStartsOn: number };

/** The shifts the page adds up: everything a job's card needs, and enough pay periods for the list. */
export function jobOverviewWindow(job: Pick<JobCardStatsJob, "schedule">, { now, timeZone, weekStartsOn }: Zone) {
  const window = jobCardStatsWindow([job], now, timeZone, weekStartsOn);
  if (!job.schedule) return window;
  const periods = payPeriodsBack(formatInTimeZone(now, timeZone, "yyyy-MM-dd"), job.schedule, JOB_PAYCHECKS);
  const start = startOfLocalDay(periods[periods.length - 1].start, timeZone);
  const end = startOfLocalDay(periods[0].end, timeZone);
  return { start: start < window.start ? start : window.start, end: end > window.end ? end : window.end };
}

/**
 * One job's figures, from the same rules as its card on the jobs list, the
 * Overview and Pay periods, so the four never disagree.
 */
export function buildJobOverview(job: JobCardStatsJob, shifts: WorkedShift[], zone: Zone): JobOverview {
  const { now, timeZone, weekStartsOn } = zone;
  const own = shifts.filter((shift) => shift.jobId === job.id);
  const stats = summarizeJobCards({ jobs: [job], shifts: own, now, timeZone, weekStartsOn }).get(job.id)!;
  const history = job.schedule ? summarizePayHistory({ periods: payPeriodsBack(formatInTimeZone(now, timeZone, "yyyy-MM-dd"), job.schedule, JOB_PAYCHECKS), schedule: job.schedule, shifts: own, now, timeZone }) : [];
  const thisWeek = weekStartDateFor(now, timeZone, weekStartsOn);
  return {
    ...stats,
    current: history[0] ?? null,
    paychecks: history.filter((period) => period.isCurrent || period.worked.minutes > 0),
    weeks: stats.weeklyMinutes.map((minutes, index) => ({ start: addDays(thisWeek, -7 * (SPARKLINE_WEEKS - 1 - index)), minutes })),
  };
}

/** A shift as a row: its whole length and what all of it pays, split at midnight like every total. */
export function jobShiftRow(shift: WorkedShift & { id: string }, timeZone: string): JobShift {
  const { minutes, earnings } = workedWithin([shift], shift.startsAt, shift.endsAt, timeZone);
  return { id: shift.id, startsAt: shift.startsAt.toISOString(), endsAt: shift.endsAt.toISOString(), minutes, netCents: earnings.netCents };
}
