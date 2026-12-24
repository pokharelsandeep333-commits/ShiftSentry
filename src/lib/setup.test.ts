import assert from "node:assert/strict";
import test from "node:test";
import { areTrackHours, cityOf, dragHours, opensOnNextWeek, planWeek, setupProgress, setupStepFor, shiftOn, shortClock, weekDaysFrom } from "./setup";

const ZONE = "America/Chicago";
const PAY = { hourlyRateCents: 1600, taxRateBasisPoints: 1000, deductions: [] };
// A Wednesday, late evening in Chicago and already Thursday in UTC.
const NOW = new Date("2027-01-14T04:00:00Z");

test("setup goes on at the first question left, and shifts wait for a job", () => {
  const nothing = setupProgress({ name: null, hasJob: false, limitMinutes: null, hasShift: false });
  assert.equal(setupStepFor(undefined, nothing), "you");
  assert.equal(setupStepFor("limit", nothing), "limit");
  assert.equal(setupStepFor("shifts", nothing), "job");
  assert.equal(setupStepFor("nonsense", nothing), "you");
  const named = setupProgress({ name: " Sam ", hasJob: true, limitMinutes: 1200, hasShift: false });
  assert.deepEqual(named, { you: true, job: true, limit: true, shifts: false });
  assert.equal(setupStepFor(null, named), "shifts");
  assert.equal(setupProgress({ name: "  ", hasJob: true, limitMinutes: null, hasShift: true }).you, false);
  assert.equal(setupStepFor(null, setupProgress({ name: "Sam", hasJob: true, limitMinutes: 60, hasShift: true })), "shifts");
});

test("the week is the person's own, and a week mostly over gives way to the next", () => {
  assert.deepEqual(weekDaysFrom(NOW, ZONE, 0), ["2027-01-10", "2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-16"]);
  assert.equal(weekDaysFrom(NOW, ZONE, 1, 1)[0], "2027-01-18");
  assert.equal(opensOnNextWeek(NOW, ZONE, 0), true);
  assert.equal(opensOnNextWeek(NOW, ZONE, 1), false);
});

test("hours past midnight end on the day after, and a clock change is counted as it is", () => {
  const night = shiftOn("2027-01-16", { from: 1320, to: 1800 }, ZONE);
  assert.equal(night.startsAt.toISOString(), "2027-01-17T04:00:00.000Z");
  assert.equal(night.endsAt.toISOString(), "2027-01-17T12:00:00.000Z");
  // The clocks go forward that night: 10 PM to 6 AM is seven hours.
  const spring = shiftOn("2027-03-13", { from: 1320, to: 1800 }, ZONE);
  assert.equal(spring.endsAt.getTime() - spring.startsAt.getTime(), 7 * 3_600_000);
});

test("a week is priced per shift and marked from the shift that goes over", () => {
  const week = weekDaysFrom(NOW, ZONE, 0, 1);
  const plan = planWeek({ week, days: week.slice(1, 6), hours: { from: 720, to: 1020 }, timeZone: ZONE, pay: PAY, limitMinutes: 1200 });
  assert.equal(plan.usedMinutes, 1500);
  assert.equal(plan.netCents, 5 * 7200);
  assert.deepEqual(plan.shifts.map((shift) => shift.over), [false, false, false, false, true]);
  assert.ok(planWeek({ week, days: week, hours: { from: 720, to: 1020 }, timeZone: ZONE, pay: PAY, limitMinutes: null }).shifts.every((shift) => !shift.over));
});

test("an overnight shift on the last day counts only its hours before the week ends", () => {
  const week = weekDaysFrom(NOW, ZONE, 0, 1);
  const plan = planWeek({ week, days: [week[6]], hours: { from: 1320, to: 1800 }, timeZone: ZONE, pay: PAY, limitMinutes: 120 });
  assert.equal(plan.usedMinutes, 120);
  assert.equal(plan.shifts[0].over, false);
  assert.equal(plan.netCents, 8 * 1440);
});

test("a job's usual unpaid break comes off each shift long enough to hold it", () => {
  const week = weekDaysFrom(NOW, ZONE, 0, 1);
  const worked = (to: number) => planWeek({ week, days: [week[1]], hours: { from: 720, to }, timeZone: ZONE, pay: PAY, unpaidBreakMinutes: 60, limitMinutes: null }).usedMinutes;
  assert.equal(worked(1020), 240);
  assert.equal(worked(780), 60);
});

test("dragging keeps quarter hours, the track's ends and half an hour", () => {
  assert.deepEqual(dragHours({ from: 540, to: 780 }, "from", -9999), { from: 360, to: 780 });
  assert.deepEqual(dragHours({ from: 540, to: 780 }, "from", 9999), { from: 750, to: 780 });
  assert.deepEqual(dragHours({ from: 540, to: 780 }, "to", 38), { from: 540, to: 825 });
  assert.deepEqual(dragHours({ from: 540, to: 780 }, "all", 9999), { from: 1560, to: 1800 });
  assert.ok([{ from: 360, to: 1800 }, { from: 540, to: 780 }, { from: 1320, to: 1800 }].every(areTrackHours));
  for (const hours of [{ from: 345, to: 780 }, { from: 540, to: 555 }, { from: 541, to: 780 }, { from: 540, to: 1815 }, { from: Number.NaN, to: 780 }]) assert.equal(areTrackHours(hours), false);
});

test("a short clock keeps minutes only when there are some", () => {
  assert.deepEqual([540, 1050, 0, 1440, 720].map((minute) => shortClock(minute)), ["9a", "5:30p", "12a", "12a", "12p"]);
  assert.equal(shortClock(1050, true), "17:30");
});

test("a time zone is named by its city", () => {
  assert.deepEqual(["America/Los_Angeles", "Asia/Kathmandu · GMT+5:45", "UTC"].map(cityOf), ["Los Angeles", "Kathmandu", "UTC"]);
});
