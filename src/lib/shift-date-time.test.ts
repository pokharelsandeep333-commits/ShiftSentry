import assert from "node:assert/strict";
import test from "node:test";
import { TIME_HELP, applyEntries, scheduleProblem, type Entries, type ShiftSchedule } from "../components/shifts/schedule-entry";
import { addMinutesToLocalDateTime, addWeeksToLocalDateTime, combineShiftDateAndTime, formatShiftDateAndTime, formatShiftDateOnly, parseShiftDateTimeInput, stepQuarter, synchronizedEndDate } from "./shift-date-time";

test("parses compact shift date and time input", () => {
  assert.deepEqual(parseShiftDateTimeInput("8252026300pm"), {
    date: "2026-08-25",
    time: "15:00",
    value: "2026-08-25T15:00",
    formatted: "08/25/2026 03:00 PM",
  });
  assert.equal(parseShiftDateTimeInput("112026300pm")?.formatted, "01/01/2026 03:00 PM");
});

test("normalizes formatted and native shift date-time values", () => {
  assert.equal(parseShiftDateTimeInput("8/25/2026 3:00 pm")?.formatted, "08/25/2026 03:00 PM");
  assert.equal(parseShiftDateTimeInput("2026-08-25T00:05")?.formatted, "08/25/2026 12:05 AM");
  assert.equal(parseShiftDateTimeInput("123120261200pm")?.value, "2026-12-31T12:00");
});

test("rejects impossible or incomplete quick entry values", () => {
  assert.equal(parseShiftDateTimeInput("22920261200pm"), null);
  assert.equal(parseShiftDateTimeInput("82520261300pm"), null);
  assert.equal(parseShiftDateTimeInput("8252026300"), null);
  assert.equal(parseShiftDateTimeInput("8/25/2026 3:00"), null);
});

test("formats picker selections and only synchronizes an end date while linked", () => {
  assert.equal(combineShiftDateAndTime("2026-08-25", "15:00"), "2026-08-25T15:00");
  assert.equal(formatShiftDateAndTime("2026-08-25", "15:00"), "08/25/2026 03:00 PM");
  assert.equal(formatShiftDateAndTime("2026-08-25", ""), "08/25/2026");
  assert.equal(formatShiftDateOnly("2026-08-25"), "08/25/2026");
  assert.equal(synchronizedEndDate("2026-08-25", true), "2026-08-25");
  assert.equal(synchronizedEndDate("2026-08-25", false), null);
});

test("adds weeks to a local date-time without drifting the wall clock", () => {
  assert.equal(addWeeksToLocalDateTime("2026-08-25T15:00", 1), "2026-09-01T15:00");
  assert.equal(addWeeksToLocalDateTime("2026-08-25T15:00", 0), "2026-08-25T15:00");
  assert.equal(addWeeksToLocalDateTime("2026-08-25T15:00", 7), "2026-10-13T15:00");
  // Across the US DST end (2026-11-01) the wall-clock hour must survive.
  assert.equal(addWeeksToLocalDateTime("2026-10-28T23:30", 1), "2026-11-04T23:30");
  // Month and year rollover.
  assert.equal(addWeeksToLocalDateTime("2026-12-30T09:15", 1), "2027-01-06T09:15");
});

test("rejects unparseable or non-integer week offsets", () => {
  assert.equal(addWeeksToLocalDateTime("", 1), "");
  assert.equal(addWeeksToLocalDateTime("not-a-date", 1), "");
  assert.equal(addWeeksToLocalDateTime("2026-08-25T15:00", 1.5), "");
});

test("adds minutes to a local date-time on the wall clock", () => {
  assert.equal(addMinutesToLocalDateTime("2026-08-25T15:00", 120), "2026-08-25T17:00");
  assert.equal(addMinutesToLocalDateTime("2026-08-25T15:00", 0), "2026-08-25T15:00");
  assert.equal(addMinutesToLocalDateTime("2026-08-25T23:30", 120), "2026-08-26T01:30");
  assert.equal(addMinutesToLocalDateTime("2026-12-31T23:00", 90), "2027-01-01T00:30");
  assert.equal(addMinutesToLocalDateTime("2026-03-01T00:15", -30), "2026-02-28T23:45");
  // The US spring-forward night: still two hours on the clock.
  assert.equal(addMinutesToLocalDateTime("2026-03-08T01:30", 120), "2026-03-08T03:30");
});

test("rejects unparseable or non-integer minute offsets", () => {
  assert.equal(addMinutesToLocalDateTime("", 30), "");
  assert.equal(addMinutesToLocalDateTime("2026-08-25T25:00", 30), "");
  assert.equal(addMinutesToLocalDateTime("2026-08-25T15:00", 0.5), "");
});

test("quarter-hour steps snap to the grid and wrap round midnight", () => {
  assert.equal(stepQuarter("10:57", 1), "11:00");
  assert.equal(stepQuarter("10:57", -1), "10:45");
  assert.equal(stepQuarter("10:45", 1), "11:00");
  assert.equal(stepQuarter("10:45", -1), "10:30");
  assert.equal(stepQuarter("23:50", 1), "00:00");
  assert.equal(stepQuarter("00:00", -1), "23:45");
  assert.equal(stepQuarter("00:05", -1), "00:00");
});

const DAY_SHIFT: ShiftSchedule = { startsAt: { date: "2026-12-23", time: "09:00" }, endsAt: { date: "2026-12-23", time: "14:00" } };
const BLANK: ShiftSchedule = { startsAt: { date: "2026-12-23", time: "" }, endsAt: { date: "", time: "" } };
const typed = (schedule: ShiftSchedule, entries: Entries, endDatePicked = false) => applyEntries(schedule, entries, { timeZone: "America/Chicago", endDatePicked });

test("a time still in its box is part of what Save sends", () => {
  const edited = typed(DAY_SHIFT, { end: { text: "3:00 PM" } });
  assert.deepEqual(edited, { schedule: { ...DAY_SHIFT, endsAt: { date: "2026-12-23", time: "15:00" } }, entries: {} });
  assert.equal(scheduleProblem(edited), null);

  const fresh = typed(typed(BLANK, { start: { text: "9am" } }).schedule, { end: { text: "5pm" } });
  assert.deepEqual(fresh.schedule, { startsAt: { date: "2026-12-23", time: "09:00" }, endsAt: { date: "2026-12-23", time: "17:00" } });
  assert.equal(scheduleProblem(fresh), null);
  assert.deepEqual(typed(BLANK, { start: { text: "10pm" }, end: { text: "6am" } }).schedule.endsAt, { date: "2026-12-24", time: "06:00" }, "an overnight end follows on the next day");
});

test("an unreadable time stays in its box and holds Save, never the old time", () => {
  const unread = typed(DAY_SHIFT, { end: { text: "5:75pm" } });
  assert.deepEqual(unread.entries, { end: { text: "5:75pm", refused: TIME_HELP } });
  assert.deepEqual(scheduleProblem(unread), { field: "endsAt", message: TIME_HELP });
  assert.deepEqual(scheduleProblem(typed(DAY_SHIFT, { start: { text: "half nine" } })), { field: "startsAt", message: TIME_HELP });
  // The other box is still taken, and correcting the text clears the hold.
  assert.equal(typed(DAY_SHIFT, { start: { text: "8am" }, end: { text: "5:75pm" } }).schedule.startsAt.time, "08:00");
  assert.equal(scheduleProblem(typed(unread.schedule, { end: { text: "5:45pm" } })), null);
});

test("an emptied time is missing, not the time that was there", () => {
  assert.deepEqual(scheduleProblem(typed(DAY_SHIFT, { start: { text: " " } })), { field: "startsAt", message: "Enter a valid start date and time." });
  assert.deepEqual(scheduleProblem(typed(DAY_SHIFT, { end: { text: "" } })), { field: "endsAt", message: "Enter a valid end date and time." });
  assert.deepEqual(scheduleProblem(typed(BLANK, {})), { field: "startsAt", message: "Enter a valid start date and time." });
});

test("an end date the person picked stays put", () => {
  const picked: ShiftSchedule = { ...DAY_SHIFT, endsAt: { date: "2026-12-24", time: "02:00" } };
  assert.deepEqual(typed(picked, { end: { text: "4am" } }, true).schedule.endsAt, { date: "2026-12-24", time: "04:00" });
  const before = typed(DAY_SHIFT, { end: { text: "8am" } }, true);
  assert.deepEqual(scheduleProblem(before), { field: "endsAt", message: "End time must be after start time." });
});

test("a typed length sets the end, or says why it cannot", () => {
  assert.deepEqual(typed(DAY_SHIFT, { length: { text: "8h 30m" } }), { schedule: { ...DAY_SHIFT, endsAt: { date: "2026-12-23", time: "17:30" } }, entries: {} });
  assert.deepEqual(typed(DAY_SHIFT, { length: { text: "  " } }), { schedule: DAY_SHIFT, entries: {} }, "emptied shows the current length again");
  for (const text of ["0", "25h", "abc"]) assert.equal(scheduleProblem(typed(DAY_SHIFT, { length: { text } }))?.message, "Enter a length between 1 minute and 24h, such as 8h 30m.", text);
  // Typed before the start: it waits, then applies as soon as there is one.
  const waiting = typed(BLANK, { length: { text: "4h" } });
  assert.equal(waiting.entries.length?.refused, "Choose the start date and time first.");
  assert.deepEqual(typed(waiting.schedule, { ...waiting.entries, start: { text: "9am" } }), { schedule: { startsAt: { date: "2026-12-23", time: "09:00" }, endsAt: { date: "2026-12-23", time: "13:00" } }, entries: {} });
});

test("a readable end time and length replace each other's refused text", () => {
  assert.deepEqual(typed(DAY_SHIFT, { end: { text: "5:75pm", refused: TIME_HELP }, length: { text: "2h" } }), { schedule: { ...DAY_SHIFT, endsAt: { date: "2026-12-23", time: "11:00" } }, entries: {} });
  assert.deepEqual(typed(DAY_SHIFT, { length: { text: "abc", refused: "x" }, end: { text: "4pm" } }), { schedule: { ...DAY_SHIFT, endsAt: { date: "2026-12-23", time: "16:00" } }, entries: {} });
});
