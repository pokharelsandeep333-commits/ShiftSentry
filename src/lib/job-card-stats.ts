import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { upcomingPaychecks } from "@/lib/dashboard-insights";
import { daysBetween, lastDayOf, payPeriodFor, summarizePayPeriods, unpaidPayPeriods, type PaySchedule } from "@/lib/pay-period";
import type { WorkedShift } from "@/lib/period-totals";
import { weekEndFor, weekStartDateFor } from "@/lib/time";
import { allocateWeekMinutes, buildJobLimitRows, type JobLimitRow } from "@/lib/week-meter";

/**
 * The live figures on each card of the jobs list: this pay period so far, the
 * next payday, and this week against the job's own cap.
 *
 * Nothing here is a new rule. The pay period comes from `summarizePayPeriods`
 * (so a card reads the same cents as the dashboard's Pay periods card) and the
 * week from `allocateWeekMinutes` and `buildJobLimitRows` (the shift log's
 * limit rows and the header meter's ladder). The page reads one window of
 * shifts for all of it (`jobCardStatsWindow`).
 */

export type JobCardStatsJob = { id: string; name: string; color: string; weeklyLimitMinutes: number | null; schedule: PaySchedule | null };

export type JobCardPeriod = {
  start: string;
  end: string;
  /** Today included, so the last day of a period reads "1 day left". */
  daysLeft: number;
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
};

/**
 * The span of shifts the cards need: from the earliest of this week, any job's
 * current pay period and any earlier period still waiting to be paid, to the
 * end of this week (the cap counts shifts planned later in the week, as the
 * trigger does).
 */
export function jobCardStatsWindow(jobs: Pick<JobCardStatsJob, "schedule">[], now: Date, timeZone: string, weekStartsOn: number) {
  const today = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  let first = weekStartDateFor(now, timeZone, weekStartsOn);
  for (const job of jobs) {
    if (!job.schedule) continue;
    for (const { start } of [payPeriodFor(today, job.schedule), ...unpaidPayPeriods(today, job.schedule)]) {
      if (start < first) first = start;
    }
  }
  return { start: fromZonedTime(`${first}T00:00:00`, timeZone), end: weekEndFor(now, timeZone, weekStartsOn) };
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
      return {
        start: current.start,
        end: current.end,
        daysLeft: current.daysLeft,
        payday,
        daysToPayday: payday === null ? null : daysBetween(today, payday),
        paydayNetCents: earlier?.worked.netCents ?? null,
        workedMinutes: current.worked.minutes,
        netCents: current.worked.netCents,
      };
    })() : null;
    return [job.id, { period, week: weeks.get(job.id)! }];
  }));
}

function emptyWeek(job: { id: string; name: string; color: string }): JobLimitRow {
  return { id: job.id, name: job.name, color: job.color, loggedMinutes: 0, plannedMinutes: 0, limitMinutes: null, percent: 0, tone: "calm", loggedWidth: 0, scheduledWidth: 0 };
}

/** "Today", "Tomorrow", "In 3 days". */
function daysAway(days: number) {
  return days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
}

/** The next payday, its date and how far off it is; with no payday set, the last day of the period. */
export function paydayLine(period: Pick<JobCardPeriod, "start" | "end" | "daysLeft" | "payday" | "daysToPayday">) {
  return period.payday !== null && period.daysToPayday !== null
    ? { title: "Next payday", date: period.payday, when: daysAway(period.daysToPayday) }
    : { title: "Period ends", date: lastDayOf(period), when: daysAway(period.daysLeft - 1) };
}
