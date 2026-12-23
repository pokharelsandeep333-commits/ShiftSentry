import assert from "node:assert/strict";
import test from "node:test";
import { earliestNoteDate, isWeekStart, noteForWeek, weekStartDate, weekStartOfLocalDate, weekStartOfNote } from "./week-notes";

const tz = "America/Chicago";

test("the key is the local date the week starts on, for any week-start day", () => {
  const friday = new Date("2026-10-02T23:30:00.000Z"); // Fri Oct 2, 6:30 PM Chicago
  assert.equal(weekStartDate(friday, tz, 0), "2026-09-27");
  assert.equal(weekStartDate(friday, tz, 1), "2026-09-28");
  assert.equal(weekStartDate(friday, tz, 5), "2026-10-02");
  assert.equal(weekStartDate(friday, tz, 6), "2026-09-26");
  // 03:30 UTC Saturday is still Friday evening in Chicago.
  assert.equal(weekStartDate(new Date("2026-10-03T03:30:00.000Z"), tz, 6), "2026-09-26");
});

test("a week across the end of daylight saving keeps its start date", () => {
  const sunday = new Date("2026-11-01T15:00:00.000Z"); // DST ends that morning
  assert.equal(weekStartDate(sunday, tz, 0), "2026-11-01");
  assert.equal(weekStartDate(new Date("2026-11-07T23:00:00.000Z"), tz, 0), "2026-11-01");
  assert.equal(weekStartOfLocalDate("2026-11-04", tz, 0).toISOString(), "2026-11-01T05:00:00.000Z");
});

test("a note is found on the week it was saved for", () => {
  const notes = [{ id: "b", week_start: "2026-10-04", body: "next" }, { id: "a", week_start: "2026-09-27", body: "this" }];
  assert.deepEqual(noteForWeek(notes, "2026-09-27"), { body: "this", legacyIds: [] });
  assert.equal(noteForWeek(notes, "2026-09-20"), null);
  assert.equal(noteForWeek([], "2026-09-27"), null);
});

test("after a week-start change a note follows most of its week", () => {
  // Saved for Sunday to Saturday, Dec 13 to 19; weeks now start on Monday.
  const notes = [{ id: "n", week_start: "2026-12-13", body: "Asked for Friday off" }];
  assert.equal(weekStartOfNote(notes[0], 1), "2026-12-14");
  assert.deepEqual(noteForWeek(notes, "2026-12-14"), { body: "Asked for Friday off", legacyIds: ["n"] });
  assert.equal(noteForWeek(notes, "2026-12-07"), null);
});

test("a note edited after the change goes home when the day is changed back", () => {
  // Dec 6 was left alone; Dec 13 was edited while weeks started on Monday, so it now sits on Dec 14.
  const notes = [{ id: "a", week_start: "2026-12-06", body: "first" }, { id: "b", week_start: "2026-12-14", body: "edited" }];
  assert.deepEqual(noteForWeek(notes, "2026-12-06"), { body: "first", legacyIds: [] });
  assert.deepEqual(noteForWeek(notes, "2026-12-13"), { body: "edited", legacyIds: ["b"] });
});

test("two notes that land in one week are both shown, the week's own first", () => {
  const notes = [{ id: "old", week_start: "2026-12-12", body: "older" }, { id: "own", week_start: "2026-12-13", body: "own" }, { id: "same", week_start: "2026-12-15", body: "own" }];
  assert.deepEqual(noteForWeek(notes, "2026-12-13"), { body: "own\n\nolder", legacyIds: ["old", "same"] });
});

test("every date belongs to exactly one week, the one its note is listed under", () => {
  for (let weekStartsOn = 0; weekStartsOn < 7; weekStartsOn += 1) {
    for (let day = 1; day <= 28; day += 1) {
      const note = { id: "n", week_start: `2026-02-${String(day).padStart(2, "0")}`, body: "x" };
      const shown = weekStartOfNote(note, weekStartsOn);
      assert.equal(isWeekStart(shown, weekStartsOn), true);
      assert.ok(noteForWeek([note], shown));
      assert.ok(note.week_start >= earliestNoteDate(shown));
    }
  }
});

test("only a real date on the week-start weekday is a week start", () => {
  assert.equal(isWeekStart("2026-09-27", 0), true);
  assert.equal(isWeekStart("2026-09-27", 1), false);
  assert.equal(isWeekStart("2026-09-28", 1), true);
  assert.equal(isWeekStart("2026-02-30", 1), false);
  assert.equal(isWeekStart("27-09-2026", 0), false);
  assert.equal(isWeekStart("", 0), false);
});
