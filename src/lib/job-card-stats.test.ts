import assert from "node:assert/strict";
import test from "node:test";
import { fromZonedTime } from "date-fns-tz";
import { jobCardStatsWindow, paydayLabel, sparklinePoints, SPARKLINE_WEEKS, summarizeJobCards, weeklyWorkedMinutes } from "./job-card-stats";
import { summarizePayPeriods, type PaySchedule } from "./pay-period";
import type { WorkedShift } from "./period-totals";

const ZONE = "America/Chicago";
// Sunday weeks. Saturday Dec 19, 2026, 6 PM local.
const NOW = fromZonedTime("2026-12-19T18:00:00", ZONE);

const MONTHLY_22ND: PaySchedule = { kind: "monthly_day", monthDay: 22, paydayOffsetDays: 5 };
const BIWEEKLY_FRIDAY: PaySchedule = { kind: "every_n_weeks", intervalWeeks: 2, anchorDate: "2026-12-11", paydayOffsetDays: null };

const STREAM = { id: "job-stream", name: "Streaming", color: "#14b8a6", weeklyLimitMinutes: 600, schedule: MONTHLY_22ND };
const CAFE = { id: "job-cafe", name: "Cafe", color: "#8b5cf6", weeklyLimitMinutes: null, schedule: BIWEEKLY_FRIDAY };
const DESK = { id: "job-desk", name: "Desk", color: "#12b76a", weeklyLimitMinutes: null, schedule: null };

function shift(job: { id: string; name: string; color: string }, start: string, end: string, hourlyRateCents = 1525): WorkedShift {
  return { jobId: job.id, jobName: job.name, jobColor: job.color, startsAt: fromZonedTime(start, ZONE), endsAt: fromZonedTime(end, ZONE), unpaidBreakMinutes: 0, hourlyRateCents, taxRateBasisPoints: 1000, deductions: [] };
}

test("the window reaches back to the earliest of the sparkline and every current pay period, and on to the week's end", () => {
  const window = jobCardStatsWindow([STREAM, CAFE, DESK], NOW, ZONE, 0);
  // The sparkline's first week (Oct 25) is earlier than any current pay period here.
  assert.equal(window.start.toISOString(), fromZonedTime("2026-10-25T00:00:00", ZONE).toISOString());
  assert.equal(window.end.toISOString(), fromZonedTime("2026-12-20T00:00:00", ZONE).toISOString());

  const monthlyOnly = jobCardStatsWindow([{ schedule: { kind: "monthly_day", monthDay: 1, paydayOffsetDays: null } }], fromZonedTime("2026-12-31T12:00:00", ZONE), ZONE, 0);
  assert.equal(monthlyOnly.start.toISOString(), fromZonedTime("2026-11-08T00:00:00", ZONE).toISOString());
});

test("the period on a card agrees with the dashboard's pay period to the cent", () => {
  const shifts = [
    shift(STREAM, "2026-11-21T20:00:00", "2026-11-22T02:00:00"), // straddles the period start
    shift(STREAM, "2026-12-01T09:00:00", "2026-12-01T13:17:00"),
    shift(STREAM, "2026-12-19T16:00:00", "2026-12-19T20:00:00"), // in progress
    shift(STREAM, "2026-12-21T09:00:00", "2026-12-21T12:00:00"), // next period
  ];
  const card = summarizeJobCards({ jobs: [STREAM], shifts, now: NOW, timeZone: ZONE, weekStartsOn: 0 }).get(STREAM.id)!;
  const dashboard = summarizePayPeriods({ jobs: [STREAM], shifts, now: NOW, timeZone: ZONE })[0].current;

  assert.equal(card.period?.netCents, dashboard.worked.netCents);
  assert.equal(card.period?.workedMinutes, 120 + 257 + 120);
  assert.equal(card.period?.start, "2026-11-22");
  assert.equal(card.period?.lengthDays, 30);
  assert.equal(card.period?.daysLeft, 3);
  // Paid 5 days after the last day, Dec 21: Dec 26.
  assert.equal(card.period?.payday, "2026-12-26");
  assert.equal(card.period?.daysToPayday, 7);
  // Day 28 of 30.
  assert.equal(card.period?.progressPercent, 93);
});

test("until its payday comes, an earlier period's paycheck is the next one on the card", () => {
  // Weeks from Sunday, paid 13 days after their last day: Nov 29 to Dec 5 was paid yesterday, Dec 6 to 12 pays Dec 25.
  const late = { ...STREAM, schedule: { kind: "every_n_weeks", intervalWeeks: 1, anchorDate: "2026-12-06", paydayOffsetDays: 13 } satisfies PaySchedule };
  const shifts = [
    shift(STREAM, "2026-12-01T09:00:00", "2026-12-01T13:00:00", 1000),
    shift(STREAM, "2026-12-08T09:00:00", "2026-12-08T13:00:00", 1000),
    shift(STREAM, "2026-12-15T09:00:00", "2026-12-15T11:00:00", 1000),
  ];
  const figures = (list: WorkedShift[]) => summarizeJobCards({ jobs: [late], shifts: list, now: NOW, timeZone: ZONE, weekStartsOn: 0 }).get(STREAM.id)!.period!;
  const card = figures(shifts);
  assert.deepEqual([card.start, card.netCents], ["2026-12-13", 1_800], "the card's own period is still this week");
  assert.deepEqual([card.payday, card.daysToPayday, card.paydayNetCents], ["2026-12-25", 6, 3_600]);
  // Nothing worked in that week pays nothing, so the current week's payday is the next.
  const quiet = figures(shifts.filter((entry) => entry.startsAt > fromZonedTime("2026-12-13T00:00:00", ZONE)));
  assert.deepEqual([quiet.payday, quiet.daysToPayday, quiet.paydayNetCents], ["2027-01-01", 13, null]);
});

test("the window reaches an earlier period still waiting for its payday", () => {
  const monthly: PaySchedule = { kind: "monthly_day", monthDay: 1, paydayOffsetDays: 31 };
  // On Nov 30 the October period is paid Dec 1, two weeks before the sparkline's first week.
  const window = jobCardStatsWindow([{ schedule: monthly }], fromZonedTime("2026-11-30T12:00:00", ZONE), ZONE, 0);
  assert.equal(window.start.toISOString(), fromZonedTime("2026-10-01T00:00:00", ZONE).toISOString());
});

test("a job with no pay schedule has no period, and its weeks still count", () => {
  const card = summarizeJobCards({ jobs: [DESK], shifts: [shift(DESK, "2026-12-15T09:00:00", "2026-12-15T11:00:00")], now: NOW, timeZone: ZONE, weekStartsOn: 0 }).get(DESK.id)!;
  assert.equal(card.period, null);
  assert.equal(card.weeklyMinutes[SPARKLINE_WEEKS - 1], 120);
});

test("the week counts planned time against the job's own cap, on the header meter's ladder", () => {
  const shifts = [
    shift(STREAM, "2026-12-14T09:00:00", "2026-12-14T15:00:00"),
    shift(STREAM, "2026-12-19T22:00:00", "2026-12-20T01:00:00"), // planned, crosses into next week
    shift(CAFE, "2026-12-16T09:00:00", "2026-12-16T10:30:00"),
    shift(STREAM, "2026-12-12T09:00:00", "2026-12-12T17:00:00"), // last week
  ];
  const cards = summarizeJobCards({ jobs: [STREAM, CAFE, DESK], shifts, now: NOW, timeZone: ZONE, weekStartsOn: 0 });

  const stream = cards.get(STREAM.id)!.week;
  assert.equal(stream.loggedMinutes, 360);
  assert.equal(stream.plannedMinutes, 360 + 120);
  assert.equal(stream.percent, 80);
  assert.equal(stream.tone, "warning");

  const cafe = cards.get(CAFE.id)!.week;
  assert.equal(cafe.limitMinutes, null);
  assert.equal(cafe.plannedMinutes, 90);
  assert.equal(cafe.tone, "calm");

  // No cap and no time this week still gives the card an empty row.
  assert.equal(cards.get(DESK.id)!.week.plannedMinutes, 0);
});

test("sparkline weeks are worked time only, split at local midnights, oldest first", () => {
  const weeks = weeklyWorkedMinutes([
    shift(STREAM, "2026-10-24T22:00:00", "2026-10-25T02:00:00"), // half before the first week
    shift(STREAM, "2026-11-28T22:00:00", "2026-11-29T01:00:00"), // crosses a week boundary
    shift(STREAM, "2026-12-19T16:00:00", "2026-12-19T20:00:00"), // in progress: 2h so far
    shift(STREAM, "2026-12-19T21:00:00", "2026-12-19T23:00:00"), // later today
  ], NOW, ZONE, 0);

  assert.equal(weeks.length, SPARKLINE_WEEKS);
  assert.deepEqual(weeks, [120, 0, 0, 0, 120, 60, 0, 120]);
});

test("payday labels count days and fall back to the period's end", () => {
  assert.equal(paydayLabel({ daysToPayday: 0, daysLeft: 1 }), "Payday today");
  assert.equal(paydayLabel({ daysToPayday: 1, daysLeft: 2 }), "Payday tomorrow");
  assert.equal(paydayLabel({ daysToPayday: 3, daysLeft: 2 }), "Payday in 3 days");
  assert.equal(paydayLabel({ daysToPayday: null, daysLeft: 1 }), "Period ends today");
  assert.equal(paydayLabel({ daysToPayday: null, daysLeft: 6 }), "Period ends in 6 days");
});

test("sparkline points span the box, busiest week on top, and an empty history is a flat baseline", () => {
  assert.deepEqual(sparklinePoints([0, 60, 120], 100, 20, 0), [[0, 20], [50, 10], [100, 0]]);
  assert.deepEqual(sparklinePoints([0, 0], 10, 10, 1).map(([, y]) => y), [9, 9]);
});
