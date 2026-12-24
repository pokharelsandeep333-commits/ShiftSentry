import assert from "node:assert/strict";
import test from "node:test";
import type { PayClimbStep } from "./dashboard-insights";
import { climbCentsAt, climbPoints, crowdedLabels } from "./pay-climb";

const HOUR = 3_600_000;
const start = Date.parse("2026-12-20T06:00:00Z");
const end = start + 168 * HOUR;
const step = (from: number, to: number, earned: number, planned: number): PayClimbStep => ({
  id: String(from), jobId: "desk", jobName: "Desk", jobColor: "#2563eb", startsAt: new Date(start + from * HOUR).toISOString(), endsAt: new Date(start + to * HOUR).toISOString(), earnedNetCents: earned, plannedNetCents: planned,
});

test("the line is solid to now and dashed after, meeting at what is earned", () => {
  const now = start + 50 * HOUR;
  const { past, future } = climbPoints([step(10, 14, 4_000, 0), step(100, 104, 0, 6_000)], start, end, now);
  assert.deepEqual([past.at(-1), future[0]], [{ t: now, cents: 4_000 }, { t: now, cents: 4_000 }]);
  assert.deepEqual([past[0], future.at(-1)], [{ t: start, cents: 0 }, { t: end, cents: 10_000 }]);
});

test("running along the line reads the pay at that moment", () => {
  // Now is halfway through the first shift.
  const line = climbPoints([step(10, 14, 2_000, 2_000), step(100, 104, 0, 6_000)], start, end, start + 12 * HOUR);
  const at = (hour: number) => climbCentsAt(line, start + hour * HOUR);
  assert.deepEqual([0, 10, 11, 12, 13, 14, 60, 102, 104, 168].map(at), [0, 0, 1_000, 2_000, 3_000, 4_000, 4_000, 7_000, 10_000, 10_000]);
  assert.equal(at(200), 10_000);
});

test("a week with nothing in it stays at zero", () => {
  assert.equal(climbCentsAt(climbPoints([], start, end, start + 5 * HOUR), start + 80 * HOUR), 0);
});

test("on a phone a label that would land on another gives way, the next shift's never", () => {
  const label = (left: number, bottom: number, isNext = false) => ({ left, bottom, isNext });
  const apart = [label(10, 20), label(24, 34), label(38, 48)];
  assert.equal(crowdedLabels(apart).size, 0, "one step up is room enough");
  const [small, next, last] = [label(10, 20), label(24, 25, true), label(38, 30)];
  assert.deepEqual([...crowdedLabels([small, next, last])], [last, small]);
  assert.equal(crowdedLabels([label(10, 20), label(50, 22)]).size, 0, "far enough along the week");
});
