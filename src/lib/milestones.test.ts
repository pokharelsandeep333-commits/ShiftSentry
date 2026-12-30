import assert from "node:assert/strict";
import test from "node:test";
import { fromZonedTime } from "date-fns-tz";
import { MAX_SEEN, bestWeekValue, countMilestones, isMilestoneId, milestoneFacts, withSeen } from "./milestones";
import type { WorkedShift } from "./period-totals";

const ZONE = "America/Chicago";
const at = (local: string) => fromZonedTime(local, ZONE);
const NOW = at("2026-12-30T12:00:00");

function shift(start: string, end: string, overrides: Partial<WorkedShift> = {}): WorkedShift {
  return { jobId: "desk", jobName: "Help desk", jobColor: "#6d5ce7", startsAt: at(start), endsAt: at(end), unpaidBreakMinutes: 0, hourlyRateCents: 2_000, taxRateBasisPoints: 1_000, deductions: [], ...overrides };
}
/** One shift on each of these days, of so many hours. */
const days = (list: [string, number][], overrides: Partial<WorkedShift> = {}) => list.map(([day, hours]) => shift(`${day}T08:00:00`, `${day}T${String(8 + hours).padStart(2, "0")}:00:00`, overrides));
const facts = (shifts: WorkedShift[], workedMinutes = shifts.reduce((total, one) => total + (Math.min(one.endsAt.getTime(), NOW.getTime()) - one.startsAt.getTime()) / 60_000, 0)) =>
  milestoneFacts({ shifts, readFrom: at("2026-07-01T00:00:00"), workedMinutes, now: NOW, timeZone: ZONE, weekStartsOn: 0 });
const done = (day: string, minutes: number) => ({ endsAt: at(`${day}T17:00:00`), minutes });

test("a mark is reached by the shift that gets there, and only once", () => {
  const reached = countMilestones({ shifts: 98, minutes: 499 * 60 }, [done("2026-12-20", 59), done("2026-12-22", 1), done("2026-12-23", 300)]);
  assert.deepEqual(reached.map(({ id, reachedAt }) => [id, reachedAt]), [["shifts:100", at("2026-12-22T17:00:00").toISOString()], ["hours:500", at("2026-12-22T17:00:00").toISOString()]]);
  assert.deepEqual(reached.map(({ next }) => next), [250, 1000]);
  assert.deepEqual(countMilestones({ shifts: 100, minutes: 500 * 60 }, [done("2026-12-20", 60)]), []);
});

test("shifts given in any order count in the order they were finished", () => {
  const [first] = countMilestones({ shifts: 8, minutes: 0 }, [done("2026-12-23", 60), done("2026-12-20", 60)]);
  assert.equal(first.reachedAt, at("2026-12-23T17:00:00").toISOString());
});

test("the facts leave out a shift under way, and what is before the two weeks is counted, not listed", () => {
  const shifts = [...days([["2026-11-02", 5], ["2026-12-20", 4], ["2026-12-29", 3]]), shift("2026-12-30T10:00:00", "2026-12-30T18:00:00"), shift("2026-12-31T10:00:00", "2026-12-31T18:00:00")];
  // 40 hours were worked before the Overview's read begins.
  const { recent, minutesBefore } = facts(shifts, 40 * 60 + (5 + 4 + 3 + 2) * 60);
  assert.deepEqual(recent.map(({ minutes }) => minutes), [240, 180]);
  assert.equal(minutesBefore, 45 * 60);
});

const STEADY: [string, number][] = [["2026-11-16", 6], ["2026-11-23", 7], ["2026-11-30", 6], ["2026-12-07", 5]];

test("a best week beats every earlier one, and says what it beat", () => {
  const { week } = facts(days([...STEADY, ["2026-12-21", 5], ["2026-12-22", 4]]));
  assert.equal(week?.id, "week:2026-12-20");
  assert.equal(week?.minutes, 540);
  assert.equal(week?.netCents, 9 * 1_800);
  assert.equal(week?.before, 7 * 1_800);
  assert.equal(week?.reachedAt, at("2026-12-22T12:00:00").toISOString());
});

test("no best week while it only equals the last best, before there are four others, or when it is old", () => {
  assert.equal(facts(days([...STEADY, ["2026-12-21", 7]])).week, null);
  assert.equal(facts(days([...STEADY.slice(1), ["2026-12-21", 9]])).week, null);
  assert.equal(facts(days([...STEADY, ["2026-12-14", 9]])).week, null);
});

test("a quieter week afterwards does not hide last week's record", () => {
  assert.equal(facts(days([...STEADY, ["2026-12-21", 9], ["2026-12-28", 1]])).week?.id, "week:2026-12-20");
});

test("a week goes by pay, or by hours when nothing is paid", () => {
  const paid = facts([...days(STEADY), ...days([["2026-12-21", 4]], { hourlyRateCents: 9_000 })]).week;
  assert.deepEqual([paid?.by, paid?.minutes], ["pay", 240]);
  const unpaid = facts(days([...STEADY, ["2026-12-21", 9]], { hourlyRateCents: 0 })).week;
  assert.deepEqual([unpaid?.by, unpaid?.before], ["hours", 420]);
});

test("weeks before the read are told apart from its first whole week", () => {
  const { readFrom } = facts([]);
  assert.equal(readFrom.toISOString(), at("2026-07-05T00:00:00").toISOString());
  assert.equal(bestWeekValue(days([["2026-03-02", 6], ["2026-03-04", 6], ["2026-03-10", 8]]), "pay", ZONE, 0), 12 * 1_800);
  assert.equal(bestWeekValue([], "hours", ZONE, 0), 0);
});

test("closed cards are kept once each, and old weeks make room", () => {
  assert.deepEqual(withSeen(["shifts:100"], ["shifts:100", "hours:500"]), ["shifts:100", "hours:500"]);
  const weeks = Array.from({ length: 30 }, (_, index) => `week:2026-${String(1 + Math.floor(index / 4)).padStart(2, "0")}-${String(1 + index % 4 * 7).padStart(2, "0")}`);
  const kept = withSeen(["hours:100", ...weeks], ["week:2026-12-20"]);
  assert.equal(kept.length, 11);
  assert.ok(kept.includes("hours:100") && kept.includes("week:2026-12-20") && kept.length <= MAX_SEEN);
  assert.ok(isMilestoneId("week:2026-12-20") && isMilestoneId("hours:500") && isMilestoneId("year:2026") && !isMilestoneId("year:26") && !isMilestoneId("hours:") && !isMilestoneId("x hours:5"));
});
