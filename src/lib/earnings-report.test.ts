import assert from "node:assert/strict";
import test from "node:test";
import { fromZonedTime } from "date-fns-tz";
import { bestMonth, buildEarningsReport, earningsReportCsv, MAX_REPORT_YEARS, monthName, readReportYear, reportYearBounds, reportYears } from "./earnings-report";
import { bucketWorkedShiftsByMonth, type WorkedShift } from "./period-totals";

const ZONE = "America/Chicago";
const at = (local: string) => fromZonedTime(local, ZONE);
const NOW = at("2026-12-19T12:00:00");

function shift(start: string, end: string, overrides: Partial<WorkedShift> = {}): WorkedShift {
  return {
    jobId: "its", jobName: "ITS Help Desk", jobColor: "#6d5ce7",
    startsAt: at(start), endsAt: at(end), unpaidBreakMinutes: 0,
    hourlyRateCents: 1_537, taxRateBasisPoints: 1_250, deductions: [{ name: "Union", rateBasisPoints: 175 }],
    ...overrides,
  };
}

const CAFE = { jobId: "cafe", jobName: "=Campus Cafe", jobColor: "#16a34a", hourlyRateCents: 1_200, taxRateBasisPoints: 800, deductions: [] };

const SHIFTS = [
  shift("2026-01-05T09:07:00", "2026-01-05T13:44:00"),
  shift("2026-03-10T17:00:00", "2026-03-10T21:13:00", CAFE),
  shift("2026-03-31T22:00:00", "2026-04-01T02:30:00"),
  shift("2026-11-20T08:00:00", "2026-11-20T12:20:00", CAFE),
  shift("2026-11-21T08:00:00", "2026-11-21T10:41:00"),
  // In progress: counted up to now only.
  shift("2026-12-19T09:00:00", "2026-12-19T17:00:00"),
  // Not started yet: counts nothing.
  shift("2026-12-22T09:00:00", "2026-12-22T17:00:00"),
];

test("every month agrees to the cent with the dashboard's month totals", () => {
  const report = buildEarningsReport({ year: 2026, shifts: SHIFTS, now: NOW, timeZone: ZONE });
  const dashboard = new Map(bucketWorkedShiftsByMonth(SHIFTS, NOW, ZONE).map((month) => [month.key, month]));
  for (const month of report.months) {
    const expected = dashboard.get(month.key);
    assert.equal(month.minutes, expected?.minutes ?? 0, month.key);
    assert.deepEqual(month.earnings, expected?.earnings ?? { grossCents: 0, taxCents: 0, deductionCents: 0, netCents: 0 }, month.key);
    for (const job of month.jobs) {
      const other = expected?.jobs.find((entry) => entry.id === job.id);
      assert.equal(job.earnings.netCents, other?.netCents, `${month.key} ${job.id}`);
      assert.equal(job.minutes, other?.minutes, `${month.key} ${job.id}`);
    }
  }
});

test("the year and its jobs are the sum of the months", () => {
  const report = buildEarningsReport({ year: 2026, shifts: SHIFTS, now: NOW, timeZone: ZONE });
  const sum = (pick: (month: typeof report.months[number]) => number) => report.months.reduce((total, month) => total + pick(month), 0);
  assert.equal(report.total.minutes, sum((month) => month.minutes));
  assert.equal(report.total.earnings.netCents, sum((month) => month.earnings.netCents));
  assert.equal(report.total.earnings.grossCents, sum((month) => month.earnings.grossCents));
  for (const job of report.jobs) {
    assert.equal(job.earnings.netCents, sum((month) => month.jobs.find((entry) => entry.id === job.id)?.earnings.netCents ?? 0));
  }
  assert.equal(report.total.earnings.netCents, report.jobs.reduce((total, job) => total + job.earnings.netCents, 0));
});

test("the current year runs to this month; an overnight shift splits across months", () => {
  const report = buildEarningsReport({ year: 2026, shifts: SHIFTS, now: NOW, timeZone: ZONE });
  assert.deepEqual(report.months.map((month) => month.key), ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  assert.equal(report.months[2].jobs.find((job) => job.id === "its")?.minutes, 120);
  assert.equal(report.months[3].minutes, 150);
  assert.equal(report.months[11].minutes, 180, "in progress counts to now; the future shift counts nothing");
  assert.equal(report.months[1].minutes, 0);
  assert.deepEqual(report.months[1].jobs, []);
});

test("a year boundary keeps each side's minutes in its own year", () => {
  const nye = [shift("2025-12-31T22:00:00", "2026-01-01T03:00:00")];
  const before = buildEarningsReport({ year: 2025, shifts: nye, now: NOW, timeZone: ZONE });
  const after = buildEarningsReport({ year: 2026, shifts: nye, now: NOW, timeZone: ZONE });
  assert.equal(before.months.length, 12);
  assert.equal(before.total.minutes, 120);
  assert.equal(after.total.minutes, 180);
  assert.equal(after.months[0].minutes, 180);
});

test("a year that has not started has no months", () => {
  assert.deepEqual(buildEarningsReport({ year: 2027, shifts: SHIFTS, now: NOW, timeZone: ZONE }).months, []);
});

test("jobs lead with what pays most", () => {
  const report = buildEarningsReport({ year: 2026, shifts: SHIFTS, now: NOW, timeZone: ZONE });
  assert.deepEqual(report.jobs.map((job) => job.id), ["its", "cafe"]);
});

test("years run from the first worked one to now, capped, and an unknown year falls back to the newest", () => {
  assert.deepEqual(reportYears(at("2024-06-01T09:00:00"), NOW, ZONE), [2026, 2025, 2024]);
  assert.deepEqual(reportYears(null, NOW, ZONE), [2026]);
  assert.equal(reportYears(at("1900-01-01T09:00:00"), NOW, ZONE).length, MAX_REPORT_YEARS);
  const years = [2026, 2025];
  assert.equal(readReportYear("2025", years), 2025);
  assert.equal(readReportYear("2019", years), 2026);
  assert.equal(readReportYear("abc", years), 2026);
  assert.equal(readReportYear(undefined, years), 2026);
  assert.deepEqual(reportYearBounds(2026), { start: "2026-01-01T00:00:00", end: "2027-01-01T00:00:00" });
  assert.equal(monthName("2026-11"), "November");
});

test("the CSV lists each job per month, closes each month with all jobs, and defuses formulas", () => {
  const report = buildEarningsReport({ year: 2026, shifts: SHIFTS, now: NOW, timeZone: ZONE });
  const csv = earningsReportCsv(report, { timeZone: ZONE, generatedAt: NOW });
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"2026-03","\'=Campus Cafe","253","4.22"'));
  assert.ok(csv.includes('"2026-02","All jobs","0","0.00","0.00","0.00","0.00","0.00"'));
  const total = report.total.earnings.netCents;
  assert.ok(csv.includes(`"Take-home","${Math.floor(total / 100)}.${String(total % 100).padStart(2, "0")}"`));
  assert.ok(!csv.includes('"=Campus Cafe"'));
});

test("the best month is the best paid one, or the busiest when nothing is paid", () => {
  const months = (shifts: WorkedShift[]) => buildEarningsReport({ year: 2026, shifts, now: NOW, timeZone: ZONE }).months;
  // More hours in March, more money in January.
  const paid = bestMonth(months([shift("2026-01-05T09:00:00", "2026-01-05T13:00:00"), shift("2026-03-10T09:00:00", "2026-03-10T14:00:00", { hourlyRateCents: 500 })]));
  assert.deepEqual([paid?.by, paid?.month.key], ["pay", "2026-01"]);
  const free = { hourlyRateCents: 0 };
  const unpaid = bestMonth(months([shift("2026-01-05T09:00:00", "2026-01-05T13:00:00", free), shift("2026-03-10T09:00:00", "2026-03-10T14:00:00", free)]));
  assert.deepEqual([unpaid?.by, unpaid?.month.key], ["hours", "2026-03"]);
  assert.equal(bestMonth(months([])), null);
});
