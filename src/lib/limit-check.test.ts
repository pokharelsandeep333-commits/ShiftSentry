import assert from "node:assert/strict";
import test from "node:test";
import { checkOccurrences, weeklyOccurrences, type ExistingShift } from "./limit-check";

// America/Chicago, weeks starting Sunday. 2026-10-18 is a Sunday (CDT, UTC-5).
const tz = "America/Chicago";
const desk = "job-desk";
const cafe = "job-cafe";
const at = (iso: string) => new Date(iso);
const shift = (id: string, jobId: string, start: string, end: string): ExistingShift => ({ id, jobId, startsAt: at(start), endsAt: at(end), unpaidBreakMinutes: 0 });

// 10h of desk and 6h of café already in the week of Oct 18.
const week = [
  shift("a", desk, "2026-10-19T14:00:00Z", "2026-10-20T00:00:00Z"),
  shift("b", cafe, "2026-10-21T14:00:00Z", "2026-10-21T20:00:00Z"),
];
const base = { jobId: desk, existing: week, timeZone: tz, weekStartsOn: 0 };

test("fits under both limits and reports the totals after it", () => {
  const [result] = checkOccurrences({ ...base, occurrences: [{ startsAt: at("2026-10-22T14:00:00Z"), endsAt: at("2026-10-22T18:00:00Z"), unpaidBreakMinutes: 0 }], globalLimit: 1200, jobLimit: 900 });
  assert.equal(result.fits, true);
  assert.deepEqual(result.weeks.map((w) => [w.minutes, w.globalAfter, w.jobAfter]), [[240, 1200, 840]]);
});

test("reaching a limit exactly is allowed; going one minute over is refused (the trigger's >)", () => {
  const exactly = checkOccurrences({ ...base, occurrences: [{ startsAt: at("2026-10-22T14:00:00Z"), endsAt: at("2026-10-22T18:00:00Z"), unpaidBreakMinutes: 0 }], globalLimit: 1200, jobLimit: null })[0];
  assert.equal(exactly.fits, true);
  const over = checkOccurrences({ ...base, occurrences: [{ startsAt: at("2026-10-22T14:00:00Z"), endsAt: at("2026-10-22T18:01:00Z"), unpaidBreakMinutes: 0 }], globalLimit: 1200, jobLimit: null })[0];
  assert.equal(over.over, "global");
  assert.equal(over.fits, false);
});

test("the job limit counts only that job's shifts, and the overall limit is checked first", () => {
  const job = checkOccurrences({ ...base, occurrences: [{ startsAt: at("2026-10-22T14:00:00Z"), endsAt: at("2026-10-22T16:00:00Z"), unpaidBreakMinutes: 0 }], globalLimit: null, jobLimit: 690 })[0];
  assert.equal(job.over, "job");
  const both = checkOccurrences({ ...base, occurrences: [{ startsAt: at("2026-10-22T14:00:00Z"), endsAt: at("2026-10-22T16:00:00Z"), unpaidBreakMinutes: 0 }], globalLimit: 1000, jobLimit: 690 })[0];
  assert.equal(both.over, "global");
});

test("an edited shift does not count against itself", () => {
  const [result] = checkOccurrences({ ...base, excludeId: "a", occurrences: [{ startsAt: at("2026-10-19T14:00:00Z"), endsAt: at("2026-10-20T00:00:00Z"), unpaidBreakMinutes: 0 }], globalLimit: 960, jobLimit: 600 });
  assert.equal(result.fits, true);
  assert.equal(result.weeks[0].globalAfter, 960);
});

test("an overnight shift across the week boundary counts its minutes in each week", () => {
  // Saturday Oct 24 10 PM to Sunday Oct 25 4 AM local: 2h in one week, 4h in the next.
  const [result] = checkOccurrences({ ...base, occurrences: [{ startsAt: at("2026-10-25T03:00:00Z"), endsAt: at("2026-10-25T09:00:00Z"), unpaidBreakMinutes: 0 }], globalLimit: null, jobLimit: null });
  assert.deepEqual(result.weeks.map((w) => w.minutes), [120, 240]);
});

test("overlaps are refused but back-to-back shifts are not", () => {
  const overlap = checkOccurrences({ ...base, occurrences: [{ startsAt: at("2026-10-19T23:00:00Z"), endsAt: at("2026-10-20T02:00:00Z"), unpaidBreakMinutes: 0 }], globalLimit: null, jobLimit: null })[0];
  assert.equal(overlap.overlap?.id, "a");
  assert.equal(overlap.fits, false);
  const touching = checkOccurrences({ ...base, occurrences: [{ startsAt: at("2026-10-20T00:00:00Z"), endsAt: at("2026-10-20T03:00:00Z"), unpaidBreakMinutes: 0 }], globalLimit: null, jobLimit: null })[0];
  assert.equal(touching.overlap, null);
  assert.equal(touching.fits, true);
});

test("a span that is empty or longer than 24 hours is refused before anything else", () => {
  const [empty, long] = checkOccurrences({ ...base, occurrences: [{ startsAt: at("2026-10-22T14:00:00Z"), endsAt: at("2026-10-22T14:00:00Z"), unpaidBreakMinutes: 0 }, { startsAt: at("2026-10-22T14:00:00Z"), endsAt: at("2026-10-23T14:01:00Z"), unpaidBreakMinutes: 0 }], globalLimit: null, jobLimit: null });
  assert.equal(empty.badSpan, true);
  assert.equal(long.badSpan, true);
  assert.equal(long.weeks.length, 0);
});

test("weekly repeats count accepted ones toward the next, and skip refused ones", () => {
  // Two 5h shifts in the same week (repeats are a week apart, so use two explicit occurrences in one week).
  const results = checkOccurrences({ ...base, existing: [], occurrences: [
    { startsAt: at("2026-10-19T14:00:00Z"), endsAt: at("2026-10-19T19:00:00Z"), unpaidBreakMinutes: 0 },
    { startsAt: at("2026-10-20T14:00:00Z"), endsAt: at("2026-10-20T19:00:00Z"), unpaidBreakMinutes: 0 },
    { startsAt: at("2026-10-21T14:00:00Z"), endsAt: at("2026-10-21T15:00:00Z"), unpaidBreakMinutes: 0 },
  ], globalLimit: 600, jobLimit: null });
  assert.deepEqual(results.map((r) => r.fits), [true, true, false]);
  assert.equal(results[2].weeks[0].globalAfter, 660);
});

// ---- repeats over the nights the clocks change -----------------------------------------

const hoursOf = (start: string, end: string, weeks: number, exact?: string) =>
  weeklyOccurrences({ value: start }, { value: end, exact }, weeks, tz, 0).map((occurrence) => occurrence && (occurrence.endsAt.getTime() - occurrence.startsAt.getTime()) / 3_600_000);

test("a weekly repeat keeps the picked times: only the night the clocks go forward ends at 3 AM", () => {
  // Sat Mar 13, 2027, 8 PM to 2 AM, then the three Saturdays after it: 2 AM exists again on those.
  assert.deepEqual(hoursOf("2027-03-13T20:00", "2027-03-14T02:00", 4), [6, 6, 6, 6]);
  assert.deepEqual(weeklyOccurrences({ value: "2027-03-13T20:00" }, { value: "2027-03-14T02:00" }, 2, tz, 0).map((occurrence) => occurrence?.endsAt.toISOString()), ["2027-03-14T08:00:00.000Z", "2027-03-21T07:00:00.000Z"]);
  // Started a week earlier, so the skipped hour falls on a repeat.
  assert.deepEqual(hoursOf("2027-03-06T20:00", "2027-03-07T02:00", 4), [6, 6, 6, 6]);
  // Picked to start inside it: 2:30 AM is 3:30 that Sunday and 2:30 on the others.
  assert.deepEqual(hoursOf("2027-03-14T02:30", "2027-03-14T10:00", 4), [6.5, 7.5, 7.5, 7.5]);
});

test("a weekly repeat over the night the clocks go back counts the extra hour once", () => {
  assert.deepEqual(hoursOf("2027-10-30T22:00", "2027-10-31T06:00", 3), [8, 9, 8]);
  // The second 1:30 AM belongs to the night it was read on, never to a repeat.
  assert.deepEqual(hoursOf("2027-11-06T18:00", "2027-11-07T01:30", 2, "2027-11-07T07:30:00.000Z"), [8.5, 7.5]);
});

test("an edit that adds no time to a week over its limit still fits", () => {
  // 16h saved, limits of 12h overall and 8h for the desk: both already passed.
  const over = { ...base, excludeId: "a", globalLimit: 720, jobLimit: 480 };
  const edit = (start: string, end: string, jobId = desk) => checkOccurrences({ ...over, jobId, occurrences: [{ startsAt: at(start), endsAt: at(end), unpaidBreakMinutes: 0 }] })[0];
  assert.equal(edit("2026-10-19T14:00:00Z", "2026-10-20T00:00:00Z").fits, true); // the same times
  assert.equal(edit("2026-10-19T14:00:00Z", "2026-10-19T23:00:00Z").fits, true); // shorter
  assert.equal(edit("2026-10-22T14:00:00Z", "2026-10-23T00:00:00Z").fits, true); // another day
  assert.equal(edit("2026-10-19T14:00:00Z", "2026-10-20T00:01:00Z").over, "global"); // a minute longer
  assert.equal(edit("2026-10-26T14:00:00Z", "2026-10-26T23:00:00Z").over, "job"); // all of it is new to the next week
});

test("an edit that moves a shift to another job counts it as new for that job", () => {
  const [result] = checkOccurrences({ ...base, jobId: cafe, excludeId: "a", globalLimit: 720, jobLimit: 900, occurrences: [{ startsAt: at("2026-10-19T14:00:00Z"), endsAt: at("2026-10-20T00:00:00Z"), unpaidBreakMinutes: 0 }] });
  assert.equal(result.over, "job");
});

test("a new shift in a week over its limit is still refused", () => {
  const [result] = checkOccurrences({ ...base, globalLimit: 720, jobLimit: null, occurrences: [{ startsAt: at("2026-10-22T14:00:00Z"), endsAt: at("2026-10-22T14:01:00Z"), unpaidBreakMinutes: 0 }] });
  assert.equal(result.over, "global");
});
