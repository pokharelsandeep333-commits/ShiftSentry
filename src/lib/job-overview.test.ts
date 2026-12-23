import assert from "node:assert/strict";
import test from "node:test";
import { recentCompletedShifts } from "./dashboard-insights";
import { summarizeJobCards, type JobCardStatsJob } from "./job-card-stats";
import { buildJobOverview, jobOverviewWindow, jobShiftRow } from "./job-overview";
import { buildPayOverview } from "./pay-overview";
import type { WorkedShift } from "./period-totals";

const zone = { now: new Date("2026-12-23T18:00:00Z"), timeZone: "America/Chicago", weekStartsOn: 0 }; // Wednesday noon
const desk: JobCardStatsJob = { id: "desk", name: "Desk", color: "#2563eb", weeklyLimitMinutes: 720, schedule: { kind: "every_n_weeks", intervalWeeks: 2, anchorDate: "2026-12-13", paydayOffsetDays: 5 } };
const cafe: JobCardStatsJob = { ...desk, id: "cafe", name: "Café" };
const shift = (job: JobCardStatsJob, startsAt: string, hours: number): WorkedShift & { id: string } => ({
  id: `${job.id} ${startsAt}`, jobId: job.id, jobName: job.name, jobColor: job.color, startsAt: new Date(startsAt), endsAt: new Date(Date.parse(startsAt) + hours * 3_600_000), unpaidBreakMinutes: 0,
  hourlyRateCents: 1333, taxRateBasisPoints: 1275, deductions: [{ name: "Dues", rateBasisPoints: 175 }],
});
const shifts = [
  shift(desk, "2026-11-20T15:00:00Z", 4), shift(desk, "2026-12-15T05:00:00Z", 6), // overnight, 11 PM to 5 AM
  shift(desk, "2026-12-21T15:00:00Z", 3.5), shift(desk, "2026-12-23T16:00:00Z", 4), // under way
  shift(desk, "2026-12-25T15:00:00Z", 3), shift(cafe, "2026-12-22T15:00:00Z", 9),
];

test("a job's page says what its card and Pay periods say, and counts no other job", () => {
  const overview = buildJobOverview(desk, shifts, zone);
  const card = summarizeJobCards({ jobs: [desk, cafe], shifts, ...zone }).get("desk")!;
  assert.deepEqual([overview.period, overview.week, overview.weeklyMinutes], [card.period, card.week, card.weeklyMinutes]);
  const pay = buildPayOverview({ jobs: [{ ...desk, schedule: desk.schedule! }], shifts, now: zone.now, timeZone: zone.timeZone, weeks: 12 });
  assert.deepEqual(overview.current, pay.next[0].period);
  assert.deepEqual(overview.paychecks, pay.rows.map((row) => row.period));
  assert.equal(overview.current?.scheduled.minutes, 120 + 180);
});

test("a shift's row pays what the Overview's recent shifts say it does", () => {
  for (const recent of recentCompletedShifts(shifts, zone.now, zone.timeZone)) {
    const row = jobShiftRow(shifts.find(({ id }) => id === recent.id)!, zone.timeZone);
    assert.deepEqual([row.minutes, row.netCents], [recent.minutes, recent.netCents]);
  }
});

test("the weeks are named by the day they start, this week last", () => {
  const { weeks } = buildJobOverview(desk, shifts, zone);
  assert.deepEqual([weeks.length, weeks[0].start, weeks.at(-1)], [8, "2026-11-01", { start: "2026-12-20", minutes: 210 + 120 }]);
});

test("the window reaches the oldest paycheck listed and the end of this week and period", () => {
  const monthly = jobOverviewWindow({ schedule: { kind: "monthly_day", monthDay: 1, paydayOffsetDays: null } }, zone);
  assert.deepEqual([monthly.start.toISOString(), monthly.end.toISOString()], ["2026-09-01T05:00:00.000Z", "2027-01-01T06:00:00.000Z"]);
  const none = jobOverviewWindow({ schedule: null }, zone);
  assert.deepEqual([none.start.toISOString(), none.end.toISOString()], ["2026-11-01T05:00:00.000Z", "2026-12-27T06:00:00.000Z"]);
  assert.deepEqual([buildJobOverview({ ...desk, schedule: null }, shifts, zone).current, buildJobOverview({ ...desk, schedule: null }, shifts, zone).paychecks], [null, []]);
});
