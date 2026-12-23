import assert from "node:assert/strict";
import test from "node:test";
import { allocateWeekMinutes, buildJobLimitRows, buildWeekMeter, limitPosition, summarizeCapWeek, weekMeterChanged, type WeekMeterSource } from "./week-meter";
import { checkOccurrences } from "./limit-check";
import { demoDashboard } from "./dashboard-demo";

const CAMPUS = { id: "job-a", name: "Campus desk", color: "#9486ff" };
const CAFE = { id: "job-b", name: "River café", color: "#32d583" };

test("matches the dashboard's planned total and percent for the demo week", () => {
  const meter = buildWeekMeter(demoDashboard.jobs, demoDashboard.globalLimitMinutes);
  assert.equal(meter.plannedMinutes, demoDashboard.loggedMinutes + demoDashboard.scheduledMinutes);
  assert.equal(meter.loggedMinutes, demoDashboard.loggedMinutes);
  assert.equal(meter.percent, 80);
  assert.equal(meter.tone, "warning");
});

test("orders logged segments before scheduled ones and drops empty ones", () => {
  const meter = buildWeekMeter([{ ...CAMPUS, usedMinutes: 120, scheduledMinutes: 60 }, { ...CAFE, usedMinutes: 0, scheduledMinutes: 0 }], 600);
  assert.deepEqual(meter.segments.map((segment) => [segment.jobId, segment.scheduled, segment.widthPercent]), [["job-a", false, 20], ["job-a", true, 10]]);
});

test("an overrun scales the bar to the planned total and moves the limit tick inside it", () => {
  const meter = buildWeekMeter([{ ...CAMPUS, usedMinutes: 600, scheduledMinutes: 200 }], 640);
  assert.equal(meter.tone, "danger");
  assert.equal(meter.segments.reduce((total, segment) => total + segment.widthPercent, 0), 100);
  assert.equal(limitPosition(meter), 80);
});

test("with no limit the bar is calm, has no tick, and is drawn against the total", () => {
  const meter = buildWeekMeter([{ ...CAMPUS, usedMinutes: 90, scheduledMinutes: 30 }], null);
  assert.equal(meter.tone, "calm");
  assert.equal(meter.percent, 0);
  assert.equal(limitPosition(meter), null);
  assert.equal(meter.segments.reduce((total, segment) => total + segment.widthPercent, 0), 100);
});

test("an empty week has no segments and no NaN widths", () => {
  const meter = buildWeekMeter([{ ...CAMPUS, usedMinutes: 0, scheduledMinutes: 0 }], null);
  assert.deepEqual(meter.segments, []);
  assert.equal(meter.plannedMinutes, 0);
});

test("allocateWeekMinutes counts only this week's side of an overnight shift and splits logged from scheduled", () => {
  // Sunday-start week in Chicago (UTC-5 in October). Now is Wed 14 Oct 2026, noon local.
  const now = new Date("2026-10-14T17:00:00Z");
  const jobs = allocateWeekMinutes([CAMPUS, CAFE], [
    // Sat 10 Oct 22:00 -> Sun 11 Oct 02:00 local: only the 2h after midnight are this week.
    { jobId: "job-a", startsAt: new Date("2026-10-11T03:00:00Z"), endsAt: new Date("2026-10-11T07:00:00Z"), unpaidBreakMinutes: 0 },
    // Thu 15 Oct 09:00-12:00 local: still to come.
    { jobId: "job-b", startsAt: new Date("2026-10-15T14:00:00Z"), endsAt: new Date("2026-10-15T17:00:00Z"), unpaidBreakMinutes: 0 },
    // A job not in the list (archived) is ignored.
    { jobId: "job-archived", startsAt: new Date("2026-10-12T14:00:00Z"), endsAt: new Date("2026-10-12T17:00:00Z"), unpaidBreakMinutes: 0 },
  ], now, "America/Chicago", 0);
  assert.deepEqual(jobs.map((job) => [job.id, job.usedMinutes, job.scheduledMinutes]), [["job-a", 120, 0], ["job-b", 0, 180]]);
});

test("job limit rows use the header meter's ladder and leave out idle jobs without a limit", () => {
  const rows = buildJobLimitRows([
    { ...CAMPUS, usedMinutes: 300, scheduledMinutes: 180, limitMinutes: 480 },
    { ...CAFE, usedMinutes: 60, scheduledMinutes: 0, limitMinutes: null },
    { id: "job-c", name: "Idle", color: "#000000", usedMinutes: 0, scheduledMinutes: 0, limitMinutes: null },
    { id: "job-d", name: "Capped, idle", color: "#111111", usedMinutes: 0, scheduledMinutes: 0, limitMinutes: 600 },
  ]);
  assert.deepEqual(rows.map((row) => [row.id, row.percent, row.tone]), [["job-a", 100, "danger"], ["job-b", 0, "calm"], ["job-d", 0, "calm"]]);
  assert.equal(rows[0].loggedWidth + rows[0].scheduledWidth, 100);
  assert.equal(rows[1].loggedWidth, 100);
});

test("a job past its limit draws against its total", () => {
  const [row] = buildJobLimitRows([{ ...CAMPUS, usedMinutes: 500, scheduledMinutes: 100, limitMinutes: 480 }]);
  assert.equal(row.tone, "danger");
  assert.equal(Math.round(row.loggedWidth + row.scheduledWidth), 100);
  assert.equal(row.percent, 125);
});

test("a later count is news only when the week on screen would read differently", () => {
  const shown: WeekMeterSource = { jobs: [{ ...CAMPUS, usedMinutes: 60, scheduledMinutes: 30 }, { ...CAFE, usedMinutes: 0, scheduledMinutes: 0 }], limitMinutes: 600, countedAt: "2026-10-14T17:00:00.000Z", timer: null, timeZone: "America/Chicago", weekStartsOn: 0, clockJobs: [], openShifts: [] };
  const later = { ...shown, countedAt: "2026-10-14T19:30:00.000Z" };
  assert.equal(weekMeterChanged(shown, later), false, "the same hours counted later in the day");
  assert.equal(weekMeterChanged(shown, { ...later, jobs: [shown.jobs[0]] }), false, "a job with no time this week");
  assert.equal(weekMeterChanged(shown, { ...later, jobs: [shown.jobs[1], shown.jobs[0]] }), false, "another order");

  const timer = { jobId: CAMPUS.id, startedAt: "2026-10-14T18:00:00.000Z", unpaidBreakMinutes: 0, adopted: null };
  assert.equal(weekMeterChanged(shown, { ...later, timer }), true, "a clock started elsewhere");
  assert.equal(weekMeterChanged({ ...shown, timer }, later), true, "a clock stopped elsewhere");
  assert.equal(weekMeterChanged({ ...shown, timer }, { ...later, timer }), false, "the same clock");
  assert.equal(weekMeterChanged(shown, { ...later, jobs: [{ ...CAMPUS, usedMinutes: 90, scheduledMinutes: 0 }] }), true, "a planned shift begun");
  assert.equal(weekMeterChanged(shown, { ...later, jobs: [{ ...CAMPUS, name: "Library desk", usedMinutes: 60, scheduledMinutes: 30 }] }), true, "a job renamed");
  assert.equal(weekMeterChanged(shown, { ...later, limitMinutes: 480 }), true, "a new limit");
  // 5 AM UTC is midnight in Chicago in October.
  assert.equal(weekMeterChanged(shown, { ...later, countedAt: "2026-10-15T04:59:00.000Z" }), false);
  assert.equal(weekMeterChanged(shown, { ...later, countedAt: "2026-10-15T05:00:00.000Z" }), true, "a new local day");
});

test("overview, header and editor count archived work against the same break-week cap", () => {
  const rows = [
    { id: "active", jobId: CAMPUS.id, job: { ...CAMPUS, archived: false }, startsAt: new Date("2026-11-16T06:00Z"), endsAt: new Date("2026-11-16T18:00Z"), unpaidBreakMinutes: 0 },
    { id: "archived", jobId: CAFE.id, job: { ...CAFE, archived: true }, startsAt: new Date("2026-11-17T09:00Z"), endsAt: new Date("2026-11-17T13:00Z"), unpaidBreakMinutes: 0 },
  ];
  const week = summarizeCapWeek(rows, new Date("2026-11-19T12:00Z"), "UTC", 1);
  const cap = 1200;
  assert.equal(week.workedMinutes, 960);
  assert.equal(cap - buildWeekMeter(week.jobs, cap).plannedMinutes, 240);
  assert.equal(week.jobs.find((job) => job.archived)?.usedMinutes, 240);
  const fit = (hours: number) => checkOccurrences({
    occurrences: [{ startsAt: new Date("2026-11-20T09:00Z"), endsAt: new Date(Date.UTC(2026, 10, 20, 9 + hours)), unpaidBreakMinutes: 0 }],
    existing: rows, jobId: CAMPUS.id, excludeId: null, timeZone: "UTC", weekStartsOn: 1, globalLimit: 600, jobLimit: null,
    breakPeriods: [{ id: "break", label: "Fall break", start_date: "2026-11-16", end_date: "2026-11-20", weekly_limit_minutes: cap }],
  })[0];
  assert.equal(fit(4).fits, true);
  assert.equal(fit(5).fits, false);
  assert.equal(fit(5).weeks[0].globalAfter - cap, 60);
});
