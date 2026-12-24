import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bucketWorkedShiftsByMonth, combineMonthTotals, monthTotalsFromRows, type MonthJobRow, type WorkedShift } from "./period-totals";
import { MAX_EMPTY_MONTHS, monthRangeForPreset, selectMonths } from "./earnings-range";

const NOW = new Date("2026-08-15T12:00:00Z");

function shift(overrides: Partial<WorkedShift>): WorkedShift {
  return {
    jobId: "job-a",
    jobName: "Campus desk",
    jobColor: "#9486ff",
    startsAt: new Date("2026-08-01T09:00:00Z"),
    endsAt: new Date("2026-08-01T10:00:00Z"), unpaidBreakMinutes: 0,
    hourlyRateCents: 6_000,
    taxRateBasisPoints: 0,
    deductions: [],
    ...overrides,
  };
}

function bucket(shifts: WorkedShift[], now = NOW) {
  return bucketWorkedShiftsByMonth(shifts, now, "UTC");
}

test("counts an in-progress shift only up to now and skips future ones entirely", () => {
  const months = bucket([
    shift({ startsAt: new Date("2026-08-15T11:00:00Z"), endsAt: new Date("2026-08-15T14:00:00Z") }),
    shift({ jobId: "job-future", jobName: "Future shift", startsAt: new Date("2026-08-16T09:00:00Z"), endsAt: new Date("2026-08-16T10:00:00Z") }),
  ]);

  assert.deepEqual(months.map((month) => month.key), ["2026-08"]);
  assert.equal(months[0].minutes, 60);
  assert.equal(months[0].earnings.grossCents, 6_000);
  assert.deepEqual(months[0].jobs.map((job) => job.id), ["job-a"]);
});

test("rounds per local-day slice, matching how the weekly total is built", () => {
  // 22:30 to 01:30 splits at local midnight into two 90-minute slices. Rounding
  // each slice gives 1502 + 1502; rounding the 180-minute span in one go gives
  // 3003. The dashboard totals this week per slice, so every month bucket must
  // too -- otherwise the same shift is worth a cent more under one range.
  const months = bucket([shift({ startsAt: new Date("2026-08-01T22:30:00Z"), endsAt: new Date("2026-08-02T01:30:00Z"), hourlyRateCents: 1_001 })]);

  assert.equal(months[0].minutes, 180);
  assert.equal(months[0].earnings.grossCents, 3_004);
  assert.equal(months[0].earnings.netCents, 3_004);
});

test("applies tax and deductions to every slice and nets them out", () => {
  const months = bucket([shift({ hourlyRateCents: 2_000, taxRateBasisPoints: 1_500, deductions: [{ name: "Retirement", rateBasisPoints: 500 }] })]);

  assert.equal(months[0].earnings.grossCents, 2_000);
  assert.equal(months[0].earnings.taxCents, 300);
  assert.equal(months[0].earnings.deductionCents, 100);
  assert.equal(months[0].earnings.netCents, 1_600);
  // A job's own tax, for the receipt that lists it by job.
  assert.equal(months[0].jobs[0].taxCents, 300);
  assert.equal(combineMonthTotals([months[0], months[0]]).jobs[0].taxCents, 600);
});

test("splits a shift that crosses a month boundary into both months", () => {
  const months = bucket([shift({ startsAt: new Date("2026-07-31T23:00:00Z"), endsAt: new Date("2026-08-01T01:00:00Z") })]);

  assert.deepEqual(months.map((month) => [month.key, month.minutes]), [["2026-07", 60], ["2026-08", 60]]);
});

test("returns a contiguous run so a month with no work still has a bucket", () => {
  const months = bucket([
    shift({ startsAt: new Date("2026-03-02T09:00:00Z"), endsAt: new Date("2026-03-02T10:00:00Z") }),
    shift({ startsAt: new Date("2026-08-02T09:00:00Z"), endsAt: new Date("2026-08-02T10:00:00Z") }),
  ]);

  assert.deepEqual(months.map((month) => month.key), ["2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08"]);
  assert.deepEqual(months.map((month) => month.label), ["Mar 2026", "Apr 2026", "May 2026", "Jun 2026", "Jul 2026", "Aug 2026"]);
  const april = months[1];
  assert.equal(april.minutes, 0);
  assert.equal(april.earnings.netCents, 0);
  assert.deepEqual(april.jobs, []);
});

test("reports no months at all when nothing has been worked", () => {
  assert.deepEqual(bucket([shift({ startsAt: new Date("2026-09-01T09:00:00Z"), endsAt: new Date("2026-09-01T10:00:00Z") })]), []);
});

test("combines a span of months and ranks the breakdown by net earnings", () => {
  const months = bucket([
    shift({ startsAt: new Date("2026-06-02T09:00:00Z"), endsAt: new Date("2026-06-02T12:00:00Z") }),
    shift({ jobId: "job-quiet", jobName: "Library", jobColor: "#98a2b3", hourlyRateCents: 1_500, startsAt: new Date("2026-07-02T09:00:00Z"), endsAt: new Date("2026-07-02T10:00:00Z") }),
    shift({ startsAt: new Date("2026-08-02T09:00:00Z"), endsAt: new Date("2026-08-02T10:00:00Z") }),
  ]);
  const combined = combineMonthTotals(months);

  assert.equal(combined.minutes, 300);
  assert.equal(combined.earnings.netCents, 25_500);
  assert.deepEqual(combined.jobs.map((job) => [job.id, job.netCents, job.minutes]), [
    ["job-a", 24_000, 240],
    ["job-quiet", 1_500, 60],
  ]);
});

test("combining no months totals to zero rather than throwing", () => {
  const combined = combineMonthTotals([]);

  assert.equal(combined.minutes, 0);
  assert.equal(combined.earnings.grossCents, 0);
  assert.deepEqual(combined.jobs, []);
});

test("an ancient shift keeps its earnings without expanding every empty historical month", () => {
  const months = bucket([
    shift({ startsAt: new Date("0100-01-31T23:00:00Z"), endsAt: new Date("0100-02-01T01:00:00Z") }),
    shift({}),
  ]);
  assert.equal(months.length, MAX_EMPTY_MONTHS + 2);
  assert.deepEqual(months.slice(0, 2).map((month) => [month.key, month.minutes]), [["0100-01", 60], ["0100-02", 60]]);
  assert.equal(months.at(-1)?.key, "2026-08");
  assert.equal(combineMonthTotals(months).earnings.netCents, 18_000);
  const allTime = monthRangeForPreset("allTime", months)!;
  assert.equal(combineMonthTotals(selectMonths(months, allTime.from, allTime.to)).minutes, 180);
  const current = monthRangeForPreset("thisMonth", months)!;
  assert.equal(combineMonthTotals(selectMonths(months, current.from, current.to)).minutes, 60);
  assert.deepEqual(monthRangeForPreset("last3", months), { from: "2026-06", to: "2026-08" });
});

type SharedCase = {
  name: string;
  timeZone: string;
  now: string;
  jobs: Record<string, { rate: number; tax: number; deductions: number[]; archived?: boolean }>;
  shifts: [job: string, startsAt: string, endsAt: string, unpaidBreakMinutes?: number][];
  expected: Record<string, { minutes: number; gross: number; tax: number; deductions: number; net: number; jobs: Record<string, [minutes: number, netCents: number]> }>;
};

/** The cases `shift_month_totals` is held to in the database, read from its own suite. */
const sharedCases = JSON.parse(readFileSync(new URL("../../supabase/tests/42_shift_month_totals.sql", import.meta.url), "utf8").split("$cases$")[1]) as SharedCase[];

test("the database and this file agree on every shared case, to the cent", () => {
  assert.ok(sharedCases.length >= 16);
  for (const { name, timeZone, now, jobs, shifts, expected } of sharedCases) {
    const months = bucketWorkedShiftsByMonth(shifts.filter(([job]) => !jobs[job].archived).map(([job, startsAt, endsAt, unpaidBreakMinutes = 0]) => shift({
      jobId: job,
      jobName: job,
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
      unpaidBreakMinutes,
      hourlyRateCents: jobs[job].rate,
      taxRateBasisPoints: jobs[job].tax,
      deductions: jobs[job].deductions.map((rateBasisPoints) => ({ name: "Deduction", rateBasisPoints })),
    })), new Date(now), timeZone);
    const worked = months.filter((month) => month.jobs.length).map(({ key, minutes, earnings, jobs: split }) => [key, {
      minutes, gross: earnings.grossCents, tax: earnings.taxCents, deductions: earnings.deductionCents, net: earnings.netCents,
      jobs: Object.fromEntries(split.map((job) => [job.id, [job.minutes, job.netCents]])),
    }]);
    assert.deepEqual(Object.fromEntries(worked), expected, name);
  }
});

test("the database's rows become the same months, empty ones and job order included", () => {
  const row = (month: string, jobId: string, minutes: number, netCents: number): MonthJobRow => ({ month, jobId, jobName: jobId === "job-a" ? "Campus desk" : "Library", jobColor: "#9486ff", minutes, grossCents: netCents, taxCents: 0, deductionCents: 0, netCents });
  const library = { jobId: "job-b", jobName: "Library", hourlyRateCents: 9_000 };
  assert.deepEqual(
    monthTotalsFromRows([row("2026-05", "job-a", 60, 6_000), row("2026-08", "job-a", 60, 6_000), row("2026-08", "job-b", 60, 9_000)], NOW, "UTC"),
    bucket([
      shift({ startsAt: new Date("2026-05-02T09:00:00Z"), endsAt: new Date("2026-05-02T10:00:00Z") }),
      shift({}),
      shift({ ...library, startsAt: new Date("2026-08-02T09:00:00Z"), endsAt: new Date("2026-08-02T10:00:00Z") }),
    ]),
  );
  assert.deepEqual(monthTotalsFromRows([], NOW, "UTC"), []);
});
