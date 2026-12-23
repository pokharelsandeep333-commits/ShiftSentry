import { formatInTimeZone } from "date-fns-tz";
import { z } from "zod";
import { csvDocument, csvRow } from "@/lib/csv";
import { calculateEarnings } from "@/lib/earnings";
import type { WorkedShift } from "@/lib/period-totals";
import { centsDecimal, hoursDecimal } from "@/lib/timesheet";
import { allocateShiftMinutes } from "@/lib/time";
import type { EarningsSummary } from "@/lib/types";

/**
 * The earnings report: one calendar year in the viewer's zone, month by month,
 * per job and in total. Worked time only, clipped at `now`, split at local
 * midnights and priced per slice exactly as `addWorkedMinutes` does, so each
 * month agrees to the cent with the dashboard's month totals and the year with
 * their sum. Calendar months, not pay periods: a period can straddle two
 * months or two years, so periods would not add up to a month.
 */

export type ReportAmount = { minutes: number; earnings: EarningsSummary };
export type ReportJob = { id: string; name: string; color: string };
export type ReportJobAmount = ReportJob & ReportAmount;
export type ReportMonth = {
  /** `YYYY-MM`. */
  key: string;
  /** Highest earning job first, like every other breakdown. */
  jobs: ReportJobAmount[];
} & ReportAmount;
export type EarningsReport = {
  year: number;
  /** January to December for a past year; January to this month for the current one. */
  months: ReportMonth[];
  jobs: ReportJobAmount[];
  total: ReportAmount;
};

/** The years a report can be asked for, newest first. The cap keeps one mistyped ancient shift from listing a century. */
export const MAX_REPORT_YEARS = 25;

const yearSchema = z.coerce.number().int();

function emptyAmount(): ReportAmount {
  return { minutes: 0, earnings: { grossCents: 0, taxCents: 0, deductionCents: 0, netCents: 0 } };
}

function add(amount: ReportAmount, minutes: number, earned: EarningsSummary) {
  amount.minutes += minutes;
  amount.earnings.grossCents += earned.grossCents;
  amount.earnings.taxCents += earned.taxCents;
  amount.earnings.deductionCents += earned.deductionCents;
  amount.earnings.netCents += earned.netCents;
}

function addToJob(jobs: Map<string, ReportJobAmount>, shift: WorkedShift, minutes: number, earned: EarningsSummary) {
  const entry = jobs.get(shift.jobId) ?? { id: shift.jobId, name: shift.jobName, color: shift.jobColor, ...emptyAmount() };
  add(entry, minutes, earned);
  jobs.set(shift.jobId, entry);
}

function sortJobs(jobs: Map<string, ReportJobAmount>) {
  return Array.from(jobs.values()).sort((left, right) => right.earnings.netCents - left.earnings.netCents || right.minutes - left.minutes || left.name.localeCompare(right.name));
}

/** Every year from the first worked one to this one, newest first, at most `MAX_REPORT_YEARS`. */
export function reportYears(firstWorked: Date | null, now: Date, timeZone: string) {
  const current = Number(formatInTimeZone(now, timeZone, "yyyy"));
  const first = firstWorked ? Math.max(Number(formatInTimeZone(firstWorked, timeZone, "yyyy")), current - MAX_REPORT_YEARS + 1) : current;
  return Array.from({ length: Math.max(1, current - first + 1) }, (_, index) => current - index);
}

/** The `?year=` the viewer asked for when it is one on offer, else the newest. */
export function readReportYear(value: string | null | undefined, years: number[]) {
  const parsed = yearSchema.safeParse(value ?? "");
  return parsed.success && years.includes(parsed.data) ? parsed.data : years[0];
}

/** The year as UTC instants, for the shift query: a shift overlapping it may still put minutes in it. */
export function reportYearBounds(year: number) {
  return { start: `${year}-01-01T00:00:00`, end: `${year + 1}-01-01T00:00:00` };
}

/** The report's address on the page (`?view=report`) or its CSV download. */
export function reportHref(base: "/pay-periods" | "/pay-periods/report/export", year: number) {
  const params = new URLSearchParams(base === "/pay-periods" ? { view: "report", year: String(year) } : { year: String(year) });
  return `${base}?${params}`;
}

export function monthName(key: string) {
  return formatInTimeZone(new Date(`${key}-01T12:00:00Z`), "UTC", "MMMM");
}

/**
 * The month that stands out: the best paid one, or the one with the most hours
 * when no month paid anything, as with a volunteer job. Null with no work.
 */
export function bestMonth(months: ReportMonth[]): { month: ReportMonth; by: "pay" | "hours" } | null {
  const most = (value: (month: ReportMonth) => number) => months.reduce<ReportMonth | null>((best, month) => value(month) > (best ? value(best) : 0) ? month : best, null);
  const paid = most((month) => month.earnings.netCents);
  if (paid) return { month: paid, by: "pay" };
  const busiest = most((month) => month.minutes);
  return busiest && { month: busiest, by: "hours" };
}

export function buildEarningsReport({ year, shifts, now, timeZone }: { year: number; shifts: WorkedShift[]; now: Date; timeZone: string }): EarningsReport {
  const current = formatInTimeZone(now, timeZone, "yyyy-MM");
  const lastMonth = Number(current.slice(0, 4)) === year ? Number(current.slice(5)) : 12;
  const keys = Number(current.slice(0, 4)) < year ? [] : Array.from({ length: lastMonth }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`);
  const months = new Map(keys.map((key) => [key, { total: emptyAmount(), jobs: new Map<string, ReportJobAmount>() }]));
  const total = emptyAmount();
  const jobs = new Map<string, ReportJobAmount>();

  for (const shift of shifts) {
    const earnedEnd = shift.endsAt < now ? shift.endsAt : now;
    if (earnedEnd <= shift.startsAt) continue;
    for (const allocation of allocateShiftMinutes(shift, timeZone, shift.startsAt, earnedEnd)) {
      const month = months.get(allocation.date.slice(0, 7));
      if (!month) continue;
      const earned = calculateEarnings(allocation.minutes, shift);
      add(month.total, allocation.minutes, earned);
      addToJob(month.jobs, shift, allocation.minutes, earned);
      add(total, allocation.minutes, earned);
      addToJob(jobs, shift, allocation.minutes, earned);
    }
  }

  return {
    year,
    months: keys.map((key) => {
      const month = months.get(key)!;
      return { key, ...month.total, jobs: sortJobs(month.jobs) };
    }),
    jobs: sortJobs(jobs),
    total,
  };
}

/**
 * The report as CSV: a short header, then one row per job per month with an
 * "All jobs" row closing each month, then the year by job. Hours and money are
 * plain decimals so a spreadsheet can sum them.
 */
export function earningsReportCsv(report: EarningsReport, meta: { timeZone: string; generatedAt: Date }) {
  const money = (amount: ReportAmount) => [centsDecimal(amount.earnings.grossCents), centsDecimal(amount.earnings.taxCents), centsDecimal(amount.earnings.deductionCents), centsDecimal(amount.earnings.netCents)];
  const head = ["minutes", "hours", "gross", "tax", "deductions", "net"];
  return csvDocument([
    csvRow(["ShiftSentry earnings report"]),
    csvRow(["Year", report.year]),
    csvRow(["Jobs included", "All active jobs"]),
    csvRow(["Time zone", meta.timeZone]),
    csvRow(["Worked hours", hoursDecimal(report.total.minutes)]),
    csvRow(["Take-home", centsDecimal(report.total.earnings.netCents)]),
    csvRow(["Generated", formatInTimeZone(meta.generatedAt, meta.timeZone, "yyyy-MM-dd HH:mm")]),
    csvRow(["Estimates from each shift's saved pay rate, tax rate and deductions. Pay is counted for worked time only."]),
    "",
    csvRow(["Months"]),
    csvRow(["month", "job", ...head]),
    ...report.months.flatMap((month) => [
      ...month.jobs.map((job) => csvRow([month.key, job.name, job.minutes, hoursDecimal(job.minutes), ...money(job)])),
      csvRow([month.key, "All jobs", month.minutes, hoursDecimal(month.minutes), ...money(month)]),
    ]),
    "",
    csvRow(["Jobs"]),
    csvRow(["job", ...head]),
    ...report.jobs.map((job) => csvRow([job.name, job.minutes, hoursDecimal(job.minutes), ...money(job)])),
    csvRow(["Total", report.total.minutes, hoursDecimal(report.total.minutes), ...money(report.total)]),
  ]);
}
