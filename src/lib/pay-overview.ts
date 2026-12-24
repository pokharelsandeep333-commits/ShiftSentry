import { formatInTimeZone } from "date-fns-tz";
import { addDays, daysBetween, lastDayOf, paydayFor, payPeriodFor, previousPayPeriod, summarizePayHistory, type PayPeriod, type PayPeriodHistoryEntry, type PaySchedule } from "@/lib/pay-period";
import type { WorkedShift } from "@/lib/period-totals";

/** The list goes back twelve weeks, and "Load older" adds twelve more. The cap keeps a hand-edited address from asking for decades. */
export const PAY_WEEKS_STEP = 12;
const PAY_WEEKS_MAX = 52 * 12;

const wholeSteps = (weeks: number) => Math.min(PAY_WEEKS_MAX, Math.max(1, Math.ceil(weeks / PAY_WEEKS_STEP)) * PAY_WEEKS_STEP);

export function clampPayWeeks(value: string | undefined) {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? wholeSteps(parsed) : PAY_WEEKS_STEP;
}

export type PayJob = { id: string; name: string; color: string };
export type ScheduledJob = PayJob & { schedule: PaySchedule };
/** One paycheck: a job's pay period and the day it should pay, when the job says. */
export type PayRow = { job: PayJob; period: PayPeriodHistoryEntry };

/** The day a row is filed under: its payday, or the period's last day for a job with none set. */
export const payDate = ({ period }: PayRow) => period.payday ?? lastDayOf(period);
const hasTime = ({ period }: PayRow) => period.worked.minutes + period.scheduled.minutes > 0;

/**
 * Each job's periods that reach into the last `weeks` weeks, newest first. The
 * cut is a date rather than a number of periods, so a weekly job and a monthly
 * one stop at the same place and the list has no gaps between them. Twelve
 * weeks is also further back than any period still waiting for its payday.
 */
export function payOverviewPeriods(jobs: ScheduledJob[], today: string, weeks: number): Map<string, PayPeriod[]> {
  const since = addDays(today, -7 * weeks);
  return new Map(jobs.map(({ id, schedule }) => {
    const periods = [payPeriodFor(today, schedule)];
    for (let period = previousPayPeriod(periods[0], schedule); period.end > since; period = previousPayPeriod(period, schedule)) periods.push(period);
    return [id, periods];
  }));
}

/**
 * Every job's paychecks on one page. `next` is what each job pays next: the
 * soonest payday still to come that has any time in it, else the current
 * period. `rows` is every paycheck with time in it, latest payday first. Each
 * job's figures stay its own; nothing here is added across jobs. They come from
 * `summarizePayHistory`, the rules the Overview's paychecks use, so the same
 * period reads the same cents on both.
 */
export function buildPayOverview({ jobs, shifts, now, timeZone, weeks }: { jobs: ScheduledJob[]; shifts: WorkedShift[]; now: Date; timeZone: string; weeks: number }): { next: PayRow[]; rows: PayRow[] } {
  const today = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  const periods = payOverviewPeriods(jobs, today, weeks);
  const byJob = jobs.map(({ id, name, color, schedule }) => summarizePayHistory({ periods: periods.get(id)!, schedule, shifts: shifts.filter((shift) => shift.jobId === id), now, timeZone }).map((period): PayRow => ({ job: { id, name, color }, period })));

  const next = byJob.map((rows) => {
    const waiting = rows.filter((row) => row.period.payday !== null && row.period.payday >= today && hasTime(row));
    // Newest period first, so the last one waiting is the first to be paid.
    return waiting.at(-1) ?? rows[0];
  });
  return {
    next: next.sort((left, right) => payDate(left).localeCompare(payDate(right))),
    rows: byJob.flat().filter(hasTime).sort((left, right) => payDate(right).localeCompare(payDate(left)) || right.period.start.localeCompare(left.period.start)),
  };
}

export type PayMonth = { month: string; rows: PayRow[]; netCents: number; whole: boolean };

/**
 * The list by the month each paycheck arrives in, with what that month brings
 * in: payday months line up across jobs where their pay periods do not. A
 * month up to `partlyListed` can still have older paychecks that are not
 * loaded, so its sum is not the month's.
 */
export function payMonths(rows: PayRow[], partlyListed: string | null): PayMonth[] {
  const months: PayMonth[] = [];
  for (const row of rows) {
    const month = payDate(row).slice(0, 7);
    let group = months.at(-1);
    if (group?.month !== month) months.push(group = { month, rows: [], netCents: 0, whole: !partlyListed || month > partlyListed });
    group.rows.push(row);
    group.netCents += row.period.worked.netCents;
  }
  return months;
}

/** The latest month an unlisted period of any of these jobs pays in. */
export function partlyListedMonth(jobs: ScheduledJob[], today: string, weeks: number) {
  const periods = payOverviewPeriods(jobs, today, weeks);
  return jobs.map(({ id, schedule }) => {
    const before = previousPayPeriod(periods.get(id)!.at(-1)!, schedule);
    return (paydayFor(before, schedule) ?? lastDayOf(before)).slice(0, 7);
  }).sort().at(-1) ?? null;
}

/** How many weeks "Load older" asks for: at least one more step, and enough to reach the next paycheck back when there is a long gap before it. Null once the page can go no further. */
export function olderPayWeeks(weeks: number, newestOlder: string | null, today: string) {
  if (!newestOlder || weeks >= PAY_WEEKS_MAX) return null;
  return wholeSteps(Math.max(weeks + PAY_WEEKS_STEP, daysBetween(newestOlder, today) / 7));
}
