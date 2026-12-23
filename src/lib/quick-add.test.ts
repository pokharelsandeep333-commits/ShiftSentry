import assert from "node:assert/strict";
import test from "node:test";
import { quickAddRows } from "./quick-add";

const now = new Date("2026-12-23T18:00:00Z");
const desk = { id: "desk", name: "Desk", color: "#2563eb" };
const cafe = { id: "cafe", name: "Café", color: "#16a34a" };
const week = (id: string, usedMinutes: number, scheduledMinutes = 0) => ({ ...(id === "desk" ? desk : cafe), id, usedMinutes, scheduledMinutes });
const rows = (given: Partial<Parameters<typeof quickAddRows>[0]>) => quickAddRows({ jobs: [], limitMinutes: null, clockJobs: [{ ...desk, limitMinutes: null }, { ...cafe, limitMinutes: null }], openShifts: [], ...given }, now);

test("every active job is offered, in order, and one without a limit says its hours so far", () => {
  assert.deepEqual(rows({ jobs: [week("cafe", 90, 30)] }).map(({ id, note, tone }) => ({ id, note, tone })), [
    { id: "desk", note: { kind: "week", minutes: 0 }, tone: "calm" },
    { id: "cafe", note: { kind: "week", minutes: 120 }, tone: "calm" },
  ]);
});

test("hours left counts planned shifts and takes the tighter of the two limits", () => {
  const clockJobs = [{ ...desk, limitMinutes: 600 }, { ...cafe, limitMinutes: null }];
  // Desk has 7h of its own left, but only 4h fit under the overall limit.
  const [first, second] = rows({ clockJobs, limitMinutes: 1200, jobs: [week("desk", 120, 60), week("cafe", 780)] });
  assert.deepEqual(first.note, { kind: "left", minutes: 240 });
  assert.deepEqual(second.note, { kind: "left", minutes: 240 });
  // With room overall, the job's own limit is the one that counts.
  assert.deepEqual(rows({ clockJobs, limitMinutes: 1200, jobs: [week("desk", 540)] })[0].note, { kind: "left", minutes: 60 });
  // Hours at a job that is archived now still use up the week.
  assert.deepEqual(rows({ limitMinutes: 600, jobs: [{ ...week("desk", 500), id: "gone" }] })[0].note, { kind: "left", minutes: 100 });
});

test("the figure turns amber from 80% used and coral at the limit, never below zero", () => {
  const tone = (used: number) => rows({ clockJobs: [{ ...desk, limitMinutes: 600 }], jobs: [week("desk", used)] })[0];
  assert.equal(tone(479).tone, "calm");
  assert.equal(tone(480).tone, "warning");
  assert.equal(tone(599).tone, "warning");
  assert.equal(tone(600).tone, "danger");
  assert.deepEqual(tone(700).note, { kind: "left", minutes: 0 });
});

test("a shift under way or about to start is what clocking in would pick up", () => {
  const shift = (jobId: string, startsAt: string, endsAt: string) => ({ id: `${jobId}-${startsAt}`, jobId, startsAt, endsAt, unpaidBreakMinutes: 0 });
  const clockJobs = [{ ...desk, limitMinutes: 60 }, { ...cafe, limitMinutes: null }];
  const jobs = [week("desk", 0, 240)];
  const soon = rows({ clockJobs, jobs, openShifts: [shift("desk", "2026-12-23T18:20:00Z", "2026-12-23T22:20:00Z")] });
  assert.deepEqual([soon[0].note, soon[0].tone], [{ kind: "planned", until: "2026-12-23T22:20:00.000Z" }, "calm"]);
  assert.equal(soon[1].note.kind, "week");
  // Later today is not yet: the hours it takes are counted, and none are left.
  assert.deepEqual(rows({ clockJobs, jobs, openShifts: [shift("desk", "2026-12-23T19:00:00Z", "2026-12-23T23:00:00Z")] })[0].note, { kind: "left", minutes: 0 });
});
