import assert from "node:assert/strict";
import test from "node:test";
import { buildPayOverview, clampPayWeeks, olderPayWeeks, partlyListedMonth, payDate, payMonths, payOverviewPeriods, type ScheduledJob } from "./pay-overview";
import { summarizePayPeriods } from "./pay-period";
import type { WorkedShift } from "./period-totals";

const timeZone = "America/Chicago";
const now = new Date("2026-12-23T18:00:00Z"); // Wednesday noon in Chicago
const today = "2026-12-23";
const desk: ScheduledJob = { id: "desk", name: "Desk", color: "#2563eb", schedule: { kind: "every_n_weeks", intervalWeeks: 2, anchorDate: "2026-12-13", paydayOffsetDays: 5 } };
const cafe: ScheduledJob = { id: "cafe", name: "Café", color: "#16a34a", schedule: { kind: "every_n_weeks", intervalWeeks: 1, anchorDate: "2026-12-06", paydayOffsetDays: 5 } };
const library: ScheduledJob = { id: "library", name: "Library", color: "#d97706", schedule: { kind: "monthly_day", monthDay: 1, paydayOffsetDays: null } };
const jobs = [desk, cafe, library];
const shift = (job: ScheduledJob, day: string, hours = 4, startHour = "14"): WorkedShift => {
  const startsAt = new Date(`${day}T${startHour}:00:00Z`);
  return { jobId: job.id, jobName: job.name, jobColor: job.color, startsAt, endsAt: new Date(startsAt.getTime() + hours * 3_600_000), unpaidBreakMinutes: 0, hourlyRateCents: 1333, taxRateBasisPoints: 1275, deductions: [] };
};
const build = (shifts: WorkedShift[], weeks = 12) => buildPayOverview({ jobs, shifts, now, timeZone, weeks });

test("every job's list reaches back to the same date, whatever its schedule", () => {
  const periods = payOverviewPeriods(jobs, today, 12); // since 2026-09-30
  for (const { id } of jobs) {
    const list = periods.get(id)!;
    assert.ok(list[0].start <= today && list[0].end > today, id);
    assert.ok(list.at(-1)!.end > "2026-09-30" && list.at(-1)!.start <= "2026-10-01", id);
    for (const [index, period] of list.slice(1).entries()) assert.equal(period.end, list[index].start);
  }
  assert.ok(periods.get("cafe")!.length > periods.get("library")!.length);
});

test("each job shows the paycheck that pays next, soonest first", () => {
  const { next } = build([shift(desk, "2026-12-15"), shift(cafe, "2026-12-15"), shift(cafe, "2026-12-22"), shift(library, "2026-12-02")]);
  assert.deepEqual(next.map((row) => [row.job.id, row.period.payday, payDate(row)]), [
    // Last week's café pay is still on its way, so it comes before this week's.
    ["cafe", "2026-12-24", "2026-12-24"],
    ["desk", "2026-12-31", "2026-12-31"],
    ["library", null, "2026-12-31"],
  ]);
});

test("a payday with nothing in it is passed over for one that has work or plans", () => {
  const planned = build([shift(cafe, "2026-12-24")]).next.find((row) => row.job.id === "cafe")!;
  assert.deepEqual([planned.period.payday, planned.period.worked.minutes, planned.period.scheduled.minutes], ["2026-12-31", 0, 240]);
  // With no time anywhere it is still the current period, at nothing.
  assert.deepEqual(build([]).next.find((row) => row.job.id === "cafe")!.period.payday, "2026-12-31");
});

test("the list holds every job's paychecks with time in them, latest payday first, never joined together", () => {
  const { rows } = build([shift(desk, "2026-12-15"), shift(cafe, "2026-12-15"), shift(cafe, "2026-12-24"), shift(library, "2026-10-05"), shift(library, "2026-12-02")]);
  assert.deepEqual(rows.map((row) => [row.job.id, payDate(row), row.period.worked.minutes]), [
    ["cafe", "2026-12-31", 0], ["desk", "2026-12-31", 240], ["library", "2026-12-31", 240], ["cafe", "2026-12-24", 240], ["library", "2026-10-31", 240],
  ]);
});

test("a paycheck reads the same to the cent as on the Overview", () => {
  // Overnight and part way through, where pay is split at midnight and at now.
  const shifts = [shift(desk, "2026-12-15", 7, "23"), shift(desk, "2026-12-23", 3, "16"), shift(cafe, "2026-12-16", 5, "03"), shift(cafe, "2026-12-21", 6)];
  const { rows, next } = build(shifts);
  const overview = summarizePayPeriods({ jobs, shifts, now, timeZone });
  for (const summary of overview) for (const paycheck of summary.paychecks) {
    const row = rows.find(({ job, period }) => job.id === summary.jobId && period.start === paycheck.start);
    assert.deepEqual([row?.period.worked, row?.period.scheduled, row?.period.payday], [paycheck.worked, paycheck.scheduled, paycheck.payday]);
  }
  const deskNext = next.find((row) => row.job.id === "desk")!;
  assert.deepEqual(deskNext.period.worked, overview.find((summary) => summary.jobId === "desk")!.current.worked);
  assert.equal(deskNext.period.scheduled.minutes, 60);
});

test("paychecks are grouped by the month they arrive in, with what each month brings", () => {
  const { rows } = build([shift(desk, "2026-12-15"), shift(cafe, "2026-12-15"), shift(cafe, "2026-12-29"), shift(cafe, "2026-11-24"), shift(library, "2026-12-02")]);
  const months = payMonths(rows, null);
  // Café work of the last days of November arrives in December.
  assert.deepEqual(months.map((group) => [group.month, group.rows.map((row) => row.job.id), group.whole]), [["2026-12", ["desk", "library", "cafe", "cafe"], true]]);
  assert.equal(months[0].netCents, rows.reduce((total, row) => total + row.period.worked.netCents, 0));
  assert.deepEqual(payMonths([], null), []);
});

test("a month that can still miss older paychecks is marked, so it shows no sum", () => {
  // Twelve weeks back is September 30. The first periods left out pay on
  // August 31 (library), September 24 (desk) and October 1 (café).
  assert.equal(partlyListedMonth([library], today, 12), "2026-08");
  assert.equal(partlyListedMonth(jobs, today, 12), "2026-10");
  const { rows } = build([shift(library, "2026-10-05"), shift(library, "2026-11-05")]);
  assert.deepEqual(payMonths(rows, "2026-10").map((group) => [group.month, group.whole]), [["2026-11", true], ["2026-10", false]]);
});

test("load older goes one step, or as far as the next paycheck after a long gap", () => {
  assert.equal(olderPayWeeks(12, null, today), null);
  assert.equal(olderPayWeeks(12, "2026-09-20", today), 24);
  // A year away: one press gets there rather than four that show nothing new.
  assert.equal(olderPayWeeks(12, "2025-12-24", today), 52 + 8);
  assert.equal(olderPayWeeks(624, "2010-01-01", today), null);
});

test("the address can only ask for whole steps, within reason", () => {
  assert.deepEqual([undefined, "x", "-5", "0", "12", "13", "99999"].map(clampPayWeeks), [12, 12, 12, 12, 12, 24, 624]);
});
