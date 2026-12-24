import { calculateEarnings, type DeductionSnapshot } from "@/lib/earnings";
import { MAX_EMPTY_MONTHS, monthKeyLabel, monthKeyOf, monthKeysBetween, shiftMonthKey } from "@/lib/earnings-range";
import { allocateShiftMinutes } from "@/lib/time";
import type { EarningsSummary, MonthTotals, PeriodJobTotal, PeriodTotals } from "@/lib/types";

export type WorkedShift = {
  jobId: string;
  jobName: string;
  jobColor: string;
  startsAt: Date;
  endsAt: Date;
  unpaidBreakMinutes: number;
  hourlyRateCents: number;
  taxRateBasisPoints: number;
  deductions: DeductionSnapshot[];
};

/** Mutable while a query is being walked; `finalizeTotals` freezes it for the view. */
export type TotalsAccumulator = {
  minutes: number;
  earnings: EarningsSummary;
  jobs: Map<string, PeriodJobTotal>;
};

export function createTotals(): TotalsAccumulator {
  return { minutes: 0, earnings: { grossCents: 0, taxCents: 0, deductionCents: 0, netCents: 0 }, jobs: new Map() };
}

/**
 * Add one slice of already-worked time.
 *
 * Callers pass minutes that have been split at local midnights and clipped at
 * `now`, so every period -- this week, six months, all time -- rounds once per
 * slice in exactly the same places. Totalling a whole span in one call instead
 * would round differently, and the same shift would then contribute a cent more
 * to "all time" than it did to "this week", which is the first thing anyone
 * flipping the period switch would notice.
 */
export function addWorkedMinutes(totals: TotalsAccumulator, minutes: number, job: { id: string; name: string; color: string }, snapshot: { hourlyRateCents: number; taxRateBasisPoints: number; deductions: DeductionSnapshot[] }) {
  const earned = calculateEarnings(minutes, snapshot);
  totals.minutes += minutes;
  totals.earnings.grossCents += earned.grossCents;
  totals.earnings.taxCents += earned.taxCents;
  totals.earnings.deductionCents += earned.deductionCents;
  totals.earnings.netCents += earned.netCents;

  const existing = totals.jobs.get(job.id) ?? { id: job.id, name: job.name, color: job.color, taxCents: 0, netCents: 0, minutes: 0 };
  existing.taxCents += earned.taxCents;
  existing.netCents += earned.netCents;
  existing.minutes += minutes;
  totals.jobs.set(job.id, existing);
}

/** Highest earning job first, so the breakdown leads with what actually pays. */
export function finalizeTotals(totals: TotalsAccumulator): PeriodTotals {
  return {
    minutes: totals.minutes,
    earnings: totals.earnings,
    jobs: Array.from(totals.jobs.values()).sort((left, right) => right.netCents - left.netCents || right.minutes - left.minutes || left.name.localeCompare(right.name)),
  };
}

/**
 * Every shift that has started, bucketed into the calendar months it was worked
 * in, counting an in-progress shift only up to `now`.
 *
 * Future shifts contribute nothing: their `*_cents` columns are already
 * populated by the earnings trigger for the whole span, so summing the column
 * would report money nobody has earned yet.
 *
 * Every worked month is retained. Empty months are filled only within the
 * recent display window, so one ancient shift cannot allocate thousands of
 * empty buckets. The current month still anchors the range presets, and all
 * time/custom totals sum the actual history without dropping earnings.
 */
export function bucketWorkedShiftsByMonth(shifts: WorkedShift[], now: Date, timeZone: string): MonthTotals[] {
  const buckets = new Map<string, TotalsAccumulator>();

  for (const shift of shifts) {
    const earnedEnd = shift.endsAt < now ? shift.endsAt : now;
    if (earnedEnd <= shift.startsAt) continue;
    for (const allocation of allocateShiftMinutes(shift, timeZone, shift.startsAt, earnedEnd)) {
      const key = allocation.date.slice(0, 7);
      const bucket = buckets.get(key) ?? createTotals();
      addWorkedMinutes(bucket, allocation.minutes, { id: shift.jobId, name: shift.jobName, color: shift.jobColor }, shift);
      buckets.set(key, bucket);
    }
  }

  return fillMonths(buckets, now, timeZone);
}

/** One job's share of one calendar month, as `shift_month_totals` returns it. */
export type MonthJobRow = { month: string; jobId: string; jobName: string; jobColor: string; minutes: number } & EarningsSummary;

/**
 * The same months from the database's figures. The Overview reads these: the
 * database slices and prices the shifts with the rules above
 * (`20261223140000_shift_month_totals.sql`), so a long history no longer has to
 * be downloaded to be added up. `bucketWorkedShiftsByMonth` stays as the
 * reference, and one list of cases runs through both
 * (`supabase/tests/42_shift_month_totals.sql`).
 */
export function monthTotalsFromRows(rows: readonly MonthJobRow[], now: Date, timeZone: string): MonthTotals[] {
  const buckets = new Map<string, TotalsAccumulator>();
  for (const row of rows) {
    const bucket = buckets.get(row.month) ?? createTotals();
    bucket.minutes += row.minutes;
    bucket.earnings.grossCents += row.grossCents;
    bucket.earnings.taxCents += row.taxCents;
    bucket.earnings.deductionCents += row.deductionCents;
    bucket.earnings.netCents += row.netCents;
    bucket.jobs.set(row.jobId, { id: row.jobId, name: row.jobName, color: row.jobColor, taxCents: row.taxCents, netCents: row.netCents, minutes: row.minutes });
    buckets.set(row.month, bucket);
  }
  return fillMonths(buckets, now, timeZone);
}

function fillMonths(buckets: ReadonlyMap<string, TotalsAccumulator>, now: Date, timeZone: string): MonthTotals[] {
  const earliest = Array.from(buckets.keys()).sort()[0];
  if (!earliest) return [];

  const current = monthKeyOf(now, timeZone);
  const displayStart = shiftMonthKey(current, 1 - MAX_EMPTY_MONTHS);
  const keys = new Set([...buckets.keys(), ...monthKeysBetween(earliest > displayStart ? earliest : displayStart, current)]);
  return Array.from(keys).sort().map((key) => ({
    key,
    label: monthKeyLabel(key),
    ...finalizeTotals(buckets.get(key) ?? createTotals()),
  }));
}

/**
 * Add a span of months into one total.
 *
 * Months are themselves built from per-slice rounding, so summing them lands on
 * exactly the figure a single pass over the same shifts would -- which is what
 * lets the client re-total a range without asking the server to redo the work.
 */
export function combineMonthTotals(months: readonly MonthTotals[]): PeriodTotals {
  const combined = createTotals();

  for (const month of months) {
    combined.minutes += month.minutes;
    combined.earnings.grossCents += month.earnings.grossCents;
    combined.earnings.taxCents += month.earnings.taxCents;
    combined.earnings.deductionCents += month.earnings.deductionCents;
    combined.earnings.netCents += month.earnings.netCents;
    for (const job of month.jobs) {
      const existing = combined.jobs.get(job.id) ?? { ...job, taxCents: 0, netCents: 0, minutes: 0 };
      existing.taxCents += job.taxCents;
      existing.netCents += job.netCents;
      existing.minutes += job.minutes;
      combined.jobs.set(job.id, existing);
    }
  }
  return finalizeTotals(combined);
}
