import assert from "node:assert/strict";
import test from "node:test";
import { fromZonedTime } from "date-fns-tz";
import type { SyncJob } from "./google-sync-plan";
import { planShiftSync } from "./google-sync-plan";
import { planWeekCopy } from "./copy-week";
import { readJobChanges, readJobForm } from "./form-input";
import { checkOccurrences, weeklyOccurrences } from "./limit-check";
import { limitCheckQuery, liveWeekDays, liveWeekJobs, type LiveTimer } from "./shift-timer";
import { buildDashboardInsights } from "./dashboard-insights";
import { allocateShiftMinutes, breakThatFits, paidMinutesWithin, type ShiftSpan } from "./time";
import { buildTimesheet, timesheetCsv, type TimesheetShift } from "./timesheet";
import { UNPAID_BREAK_CHOICES, UNPAID_BREAK_TOO_LONG, readUnpaidBreak, unpaidBreakLabel } from "./unpaid-break";
import { shiftSchema } from "./validation";
import { allocateWeekMinutes } from "./week-meter";

const ZONE = "America/Chicago";
const MINUTE = 60_000;
const at = (local: string) => fromZonedTime(local, ZONE);
const span = (start: string, end: string, unpaidBreakMinutes = 0): ShiftSpan => ({ startsAt: at(start), endsAt: at(end), unpaidBreakMinutes });

test("the choices are read back as they were posted, and nothing else is", () => {
  for (const minutes of UNPAID_BREAK_CHOICES) assert.equal(readUnpaidBreak(String(minutes)), minutes);
  for (const other of [null, undefined, "", "20", "030", "-15", "60.0", 30]) assert.equal(readUnpaidBreak(other), null);
  assert.deepEqual(UNPAID_BREAK_CHOICES.slice(1).map(unpaidBreakLabel), ["15 min", "30 min", "45 min", "1 hour"]);
});

test("a shift without an unpaid break counts as it always has, wherever it is cut", () => {
  const start = Date.parse("2026-12-01T14:00:17.250Z");
  for (let length = 1; length < 90_000_000; length += 1_234_567) {
    const shift = { startsAt: new Date(start), endsAt: new Date(start + length), unpaidBreakMinutes: 0 };
    for (const [from, to] of [[start, start + length], [start - 1, start + length / 3], [start + length / 2, start + 9e9], [start + length, start + 9e9]]) {
      const plain = Math.max(0, Math.round((Math.min(to, start + length) - Math.max(from, start)) / MINUTE));
      assert.equal(paidMinutesWithin(shift, new Date(from), new Date(to)), plain);
    }
  }
});

test("however a shift is cut in two, its paid minutes add up to the whole", () => {
  for (const unpaidBreakMinutes of UNPAID_BREAK_CHOICES) {
    for (const length of [61, 62, 90, 241, 480, 1_440]) {
      const startsAt = at("2026-12-01T09:00:00");
      const shift = { startsAt, endsAt: new Date(startsAt.getTime() + length * MINUTE), unpaidBreakMinutes };
      for (let cut = 0; cut <= length; cut += 1) {
        const middle = new Date(startsAt.getTime() + cut * MINUTE);
        assert.equal(paidMinutesWithin(shift, startsAt, middle) + paidMinutesWithin(shift, middle, shift.endsAt), length - unpaidBreakMinutes, `${length} minutes less ${unpaidBreakMinutes}, cut at ${cut}`);
      }
    }
  }
});

test("the unpaid break is the middle of the shift, and comes off the local day it falls on", () => {
  // 10 PM to 6 AM with an hour: 1:30 to 2:30 AM.
  assert.deepEqual(allocateShiftMinutes(span("2026-12-01T22:00", "2026-12-02T06:00", 60), ZONE), [{ date: "2026-12-01", minutes: 120 }, { date: "2026-12-02", minutes: 300 }]);
  // 9 PM to 3 AM: half before midnight, half after.
  assert.deepEqual(allocateShiftMinutes(span("2026-12-01T21:00", "2026-12-02T03:00", 60), ZONE), [{ date: "2026-12-01", minutes: 150 }, { date: "2026-12-02", minutes: 150 }]);
  // The nights the clocks change have 7 and 9 hours between 10 PM and 6 AM.
  assert.deepEqual(allocateShiftMinutes(span("2027-03-13T22:00", "2027-03-14T06:00", 30), ZONE), [{ date: "2027-03-13", minutes: 120 }, { date: "2027-03-14", minutes: 270 }]);
  assert.deepEqual(allocateShiftMinutes(span("2026-10-31T22:00", "2026-11-01T06:00", 30), ZONE), [{ date: "2026-10-31", minutes: 120 }, { date: "2026-11-01", minutes: 390 }]);
});

test("a usual break is left off a shift that is no longer than it", () => {
  assert.deepEqual([breakThatFits(30, 29), breakThatFits(30, 30), breakThatFits(30, 31), breakThatFits(0, 5)], [0, 0, 30, 0]);
});

test("a shift is refused when its unpaid break is as long as it is, or not one of the choices", () => {
  const shift = (minutes: number, unpaidBreakMinutes: unknown) => shiftSchema.safeParse({ jobId: "3f0e8a52-6f0a-4c56-9d1e-0c2f3a4b5c6d", startsAt: at("2026-12-01T09:00:00"), endsAt: new Date(at("2026-12-01T09:00:00").getTime() + minutes * MINUTE), unpaidBreakMinutes });
  assert.equal(shift(480, 60).success, true);
  assert.equal(shift(61, 60).success, true);
  assert.deepEqual(shift(60, 60).error?.issues.map((issue) => [issue.path[0], issue.message]), [["unpaidBreakMinutes", UNPAID_BREAK_TOO_LONG]]);
  for (const other of [null, undefined, 20, "30"]) assert.equal(shift(480, other).success, false);
});

test("a job's usual break is read from its form, and a page that sends none changes nothing", () => {
  const form = (values: Record<string, string>) => { const data = new FormData(); for (const [name, value] of Object.entries(values)) data.set(name, value); return data; };
  const job = { name: "Desk", color: "#3b82f6", hourlyRate: "15", taxRate: "10", weeklyLimitHours: "" };
  const read = (values: Record<string, string>) => { const result = readJobForm(form(values)); return result.ok ? result.data.usualUnpaidBreakMinutes : result.fieldErrors; };
  assert.equal(read({ ...job, usualUnpaidBreak: "45" }), 45);
  assert.equal(read(job), 0);
  assert.deepEqual(read({ ...job, usualUnpaidBreak: "20" }), { usualUnpaidBreak: "Choose one of the unpaid breaks." });
  assert.deepEqual(readJobChanges(form({ usualUnpaidBreak: "0" })), { data: { usualUnpaidBreakMinutes: 0 }, saved: ["usualUnpaidBreak"], fieldErrors: {} });
  assert.deepEqual(readJobChanges(form({ usualUnpaidBreak: "7" })), { data: {}, saved: [], fieldErrors: { usualUnpaidBreak: "Choose one of the unpaid breaks." } });
  assert.deepEqual(readJobChanges(form({ name: "Desk" })).saved, ["name"]);
});

test("every repeat has the unpaid break, and one the clocks cut too short is told apart", () => {
  const repeats = weeklyOccurrences({ value: "2026-12-05T09:00" }, { value: "2026-12-05T17:00" }, 4, ZONE, 30);
  assert.deepEqual(repeats.map((shift) => shift && paidMinutesWithin(shift, shift.startsAt, shift.endsAt)), [450, 450, 450, 450]);
  // 1:30 to 3:15 AM is 45 minutes the night the clocks go forward.
  const night = weeklyOccurrences({ value: "2027-03-07T01:30" }, { value: "2027-03-07T03:15" }, 2, ZONE, 45).filter((shift) => shift !== null);
  const checks = checkOccurrences({ occurrences: night, jobId: "desk", existing: [], timeZone: ZONE, weekStartsOn: 0, globalLimit: null, jobLimit: null, breakPeriods: [] });
  assert.deepEqual(checks.map(({ fits, badBreak, badSpan }) => [fits, badBreak, badSpan]), [[true, false, false], [false, true, false]]);
});

test("copying a week copies the unpaid breaks", () => {
  const source = (id: string, start: string, end: string, unpaidBreakMinutes: number) => ({ id, jobId: "desk", ...span(start, end, unpaidBreakMinutes), notes: null, job: { archived: false, weeklyLimitMinutes: 840 } });
  const plan = planWeekCopy({
    sources: [source("a", "2026-12-07T09:00", "2026-12-07T17:00", 60), source("b", "2026-12-08T09:00", "2026-12-08T17:00", 60), source("c", "2026-12-09T09:00", "2026-12-09T09:01", 0)],
    existing: [], timeZone: ZONE, weekStartsOn: 0, globalLimit: null, breakPeriods: [], now: at("2026-12-01T00:00"),
  });
  // Fourteen paid hours fill the job's limit; a minute more does not fit.
  assert.deepEqual(plan.map((item) => item.skip), [null, null, "job-limit"]);
});

test("shifts that sync adds have the job's usual break where it fits, and saved ones are left alone", () => {
  const job: SyncJob = { id: "campus", name: "Campus desk", keyword: null, googleColor: null, calendarId: null, wholeCalendar: false, sync: true, ignored: [], usualUnpaidBreakMinutes: 30 };
  const event = (id: string, startsAt: string, endsAt: string) => ({ id, calendarId: "primary", title: "Campus desk", startsAt, endsAt, allDay: false, free: false, declined: false });
  const events = [event("long", "2026-10-01T14:00:00.000Z", "2026-10-01T18:00:00.000Z"), event("short", "2026-10-02T14:00:00.000Z", "2026-10-02T14:30:00.000Z"), event("saved", "2026-10-03T14:00:00.000Z", "2026-10-03T18:00:00.000Z")];
  const plan = planShiftSync({
    events, jobs: [job], selectedCalendarIds: ["primary"], failedCalendarIds: [], now: new Date("2026-09-28T12:00:00.000Z"),
    shifts: [{ id: "s1", jobId: "campus", startsAt: events[2].startsAt, endsAt: events[2].endsAt, calendarId: "primary", eventId: "saved", adopted: false }],
  });
  assert.deepEqual(plan.create.map((item) => [item.eventId, item.unpaidBreakMinutes]), [["long", 30], ["short", 0]]);
  assert.deepEqual([plan.release, plan.adopt, plan.relink, plan.update, plan.verify, plan.issues], [[], [], [], [], [], []]);
});

test("the live clock counts what stopping now would log, and agrees with the server once it has", () => {
  const desk = [{ id: "desk" }];
  const now = at("2026-12-02T17:00:20");
  const countedAt = at("2026-12-02T13:00:00");
  const timer: LiveTimer = { jobId: "desk", startedAt: at("2026-12-02T09:00:40").toISOString(), adopted: null, unpaidBreakMinutes: 30 };
  const live = liveWeekJobs(allocateWeekMinutes(desk, [], countedAt, ZONE, 0), timer, countedAt, now, ZONE, 0);
  const saved = { jobId: "desk", ...span("2026-12-02T09:00", "2026-12-02T17:00", 30) };
  assert.deepEqual(live.jobs, allocateWeekMinutes(desk, [saved], now, ZONE, 0));
  assert.deepEqual([live.jobs[0].usedMinutes, live.workedDelta], [450, 450]);
  // No longer than the break: it stays off, as Stop leaves it off.
  assert.equal(liveWeekJobs(allocateWeekMinutes(desk, [], countedAt, ZONE, 0), timer, countedAt, at("2026-12-02T09:30:10"), ZONE, 0).jobs[0].usedMinutes, 30);
  assert.equal(new URLSearchParams(limitCheckQuery(timer, now, ZONE) ?? "").get("unpaidBreak"), "30");
  assert.equal(new URLSearchParams(limitCheckQuery(timer, at("2026-12-02T09:20:00"), ZONE) ?? "").get("unpaidBreak"), "0");
});

test("a clock on a planned shift keeps the plan's paid hours while it runs, in the week and in the daily bars", () => {
  const planned = { id: "s1", jobId: "desk", jobName: "Desk", jobColor: "#9486ff", hourlyRateCents: 1_200, taxRateBasisPoints: 0, deductions: [], ...span("2026-12-02T22:00", "2026-12-03T06:00", 60) };
  const countedAt = at("2026-12-02T23:00:00");
  const timer: LiveTimer = { jobId: "desk", startedAt: planned.startsAt.toISOString(), adopted: { shiftId: "s1", startsAt: planned.startsAt.toISOString(), endsAt: planned.endsAt.toISOString() }, unpaidBreakMinutes: 60 };
  const base = allocateWeekMinutes([{ id: "desk" }], [planned], countedAt, ZONE, 0);
  const days = buildDashboardInsights([planned], countedAt, ZONE, 0).weekDays;
  for (const time of ["2026-12-02T23:10:00", "2026-12-03T01:00:00", "2026-12-03T02:00:00", "2026-12-03T03:00:30", "2026-12-03T05:59:00"]) {
    const [job] = liveWeekJobs(base, timer, countedAt, at(time), ZONE, 0).jobs;
    assert.equal(job.usedMinutes + job.scheduledMinutes, 420, time);
    const bars = liveWeekDays(days, timer, { name: "Desk", color: "#9486ff" }, countedAt, at(time), ZONE);
    assert.deepEqual(bars.filter((day) => day.shifts.length).map((day) => day.workedMinutes + day.scheduledMinutes), [120, 300], time);
    assert.equal(bars.reduce((sum, day) => sum + day.workedMinutes, 0), job.usedMinutes, time);
  }
});

const PERIOD = { start: "2026-11-30", end: "2026-12-14" };
const NOW = at("2026-12-20T12:00:00");
const paid = (id: string, start: string, end: string, unpaidBreakMinutes: number): TimesheetShift => ({ id, jobId: "desk", jobName: "Desk", jobColor: "#9486ff", hourlyRateCents: 1_537, taxRateBasisPoints: 1_050, deductions: [], ...span(start, end, unpaidBreakMinutes) });
const sheet = (shifts: TimesheetShift[]) => buildTimesheet({ period: PERIOD, shifts, capShifts: shifts, now: NOW, timeZone: ZONE, weekStartsOn: 0, limitMinutes: 1_200 });
const csv = (shifts: TimesheetShift[]) => timesheetCsv(sheet(shifts), { title: "Desk", scopeLabel: "Desk only", timeZone: ZONE, generatedAt: NOW });

test("a timesheet shows the unpaid break on the day it falls, and its hours are the times less it", () => {
  const { days, worked, weeks } = sheet([paid("a", "2026-12-01T21:00", "2026-12-02T03:00", 45), paid("b", "2026-12-03T09:00", "2026-12-03T17:00", 0)]);
  const entries = days.flatMap((day) => day.entries.map((entry) => [entry.date, entry.unpaidBreakMinutes, entry.worked.minutes, (Number(entry.endsAt) - Number(entry.startsAt)) / MINUTE]));
  // The middle of 6 hours less 45 minutes: 11:37 PM to 12:22 AM.
  assert.deepEqual(entries, [["2026-12-01", 23, 157, 180], ["2026-12-02", 22, 158, 180], ["2026-12-03", 0, 480, 480]]);
  assert.equal(worked.minutes, 795);
  assert.equal(weeks.reduce((sum, week) => sum + week.minutes, 0), 795);
});

test("the timesheet file has a column for unpaid breaks only when there is one", () => {
  const plain = csv([paid("a", "2026-12-01T09:00", "2026-12-01T17:00", 0)]);
  assert.ok(plain.includes('"date","weekday","job","start","end","note",'));
  assert.ok(plain.includes('"2026-12-01","Tue","Desk","09:00","17:00","","Worked","480",'));
  const withBreak = csv([paid("a", "2026-12-01T09:00", "2026-12-01T17:00", 30), paid("b", "2026-12-03T09:00", "2026-12-03T17:00", 0)]);
  assert.ok(withBreak.includes('"date","weekday","job","start","end","unpaid_break_minutes","note",'));
  assert.ok(withBreak.includes('"2026-12-01","Tue","Desk","09:00","17:00","30","","Worked","450",'));
  assert.ok(withBreak.includes('"2026-12-03","Thu","Desk","09:00","17:00","0","","Worked","480",'));
});
