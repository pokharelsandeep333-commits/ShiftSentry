import assert from "node:assert/strict";
import test from "node:test";
import { TIME_HELP, applyEntries, minutesBetween, partsInZone, scheduleProblem, skippedTimes, type Entries, type ShiftSchedule } from "../components/shifts/schedule-entry";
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

const CHICAGO = "America/Chicago";
const DAY_SHIFT: ShiftSchedule = { startsAt: { date: "2026-12-23", time: "09:00" }, endsAt: { date: "2026-12-23", time: "14:00" } };
const BLANK: ShiftSchedule = { startsAt: { date: "2026-12-23", time: "" }, endsAt: { date: "", time: "" } };
const typed = (schedule: ShiftSchedule, entries: Entries, endDatePicked = false) => applyEntries(schedule, entries, { timeZone: CHICAGO, endDatePicked });
const problemIn = (read: { schedule: ShiftSchedule; entries: Entries }) => scheduleProblem(read, CHICAGO);

test("a time still in its box is part of what Save sends", () => {
  const edited = typed(DAY_SHIFT, { end: { text: "3:00 PM" } });
  assert.deepEqual(edited, { schedule: { ...DAY_SHIFT, endsAt: { date: "2026-12-23", time: "15:00" } }, entries: {} });
  assert.equal(problemIn(edited), null);

  const fresh = typed(typed(BLANK, { start: { text: "9am" } }).schedule, { end: { text: "5pm" } });
  assert.deepEqual(fresh.schedule, { startsAt: { date: "2026-12-23", time: "09:00" }, endsAt: { date: "2026-12-23", time: "17:00" } });
  assert.equal(problemIn(fresh), null);
  assert.deepEqual(typed(BLANK, { start: { text: "10pm" }, end: { text: "6am" } }).schedule.endsAt, { date: "2026-12-24", time: "06:00" }, "an overnight end follows on the next day");
});

test("an unreadable time stays in its box and holds Save, never the old time", () => {
  const unread = typed(DAY_SHIFT, { end: { text: "5:75pm" } });
  assert.deepEqual(unread.entries, { end: { text: "5:75pm", refused: TIME_HELP } });
  assert.deepEqual(problemIn(unread), { field: "endsAt", message: TIME_HELP });
  assert.deepEqual(problemIn(typed(DAY_SHIFT, { start: { text: "half nine" } })), { field: "startsAt", message: TIME_HELP });
  // The other box is still taken, and correcting the text clears the hold.
  assert.equal(typed(DAY_SHIFT, { start: { text: "8am" }, end: { text: "5:75pm" } }).schedule.startsAt.time, "08:00");
  assert.equal(problemIn(typed(unread.schedule, { end: { text: "5:45pm" } })), null);
});

test("an emptied time is missing, not the time that was there", () => {
  assert.deepEqual(problemIn(typed(DAY_SHIFT, { start: { text: " " } })), { field: "startsAt", message: "Enter a valid start date and time." });
  assert.deepEqual(problemIn(typed(DAY_SHIFT, { end: { text: "" } })), { field: "endsAt", message: "Enter a valid end date and time." });
  assert.deepEqual(problemIn(typed(BLANK, {})), { field: "startsAt", message: "Enter a valid start date and time." });
});

test("an end date the person picked stays put", () => {
  const picked: ShiftSchedule = { ...DAY_SHIFT, endsAt: { date: "2026-12-24", time: "02:00" } };
  assert.deepEqual(typed(picked, { end: { text: "4am" } }, true).schedule.endsAt, { date: "2026-12-24", time: "04:00" });
  const before = typed(DAY_SHIFT, { end: { text: "8am" } }, true);
  assert.deepEqual(problemIn(before), { field: "endsAt", message: "End time must be after start time." });
});

test("a typed length sets the end, or says why it cannot", () => {
  assert.deepEqual(typed(DAY_SHIFT, { length: { text: "8h 30m" } }), { schedule: { ...DAY_SHIFT, endsAt: { date: "2026-12-23", time: "17:30" } }, entries: {} });
  assert.deepEqual(typed(DAY_SHIFT, { length: { text: "  " } }), { schedule: DAY_SHIFT, entries: {} }, "emptied shows the current length again");
  for (const text of ["0", "25h", "abc"]) assert.equal(problemIn(typed(DAY_SHIFT, { length: { text } }))?.message, "Enter a length between 1 minute and 24h, such as 8h 30m.", text);
  // Typed before the start: it waits, then applies as soon as there is one.
  const waiting = typed(BLANK, { length: { text: "4h" } });
  assert.equal(waiting.entries.length?.refused, "Choose the start date and time first.");
  assert.deepEqual(typed(waiting.schedule, { ...waiting.entries, start: { text: "9am" } }), { schedule: { startsAt: { date: "2026-12-23", time: "09:00" }, endsAt: { date: "2026-12-23", time: "13:00" } }, entries: {} });
});

test("a readable end time and length replace each other's refused text", () => {
  assert.deepEqual(typed(DAY_SHIFT, { end: { text: "5:75pm", refused: TIME_HELP }, length: { text: "2h" } }), { schedule: { ...DAY_SHIFT, endsAt: { date: "2026-12-23", time: "11:00" } }, entries: {} });
  assert.deepEqual(typed(DAY_SHIFT, { length: { text: "abc", refused: "x" }, end: { text: "4pm" } }), { schedule: { ...DAY_SHIFT, endsAt: { date: "2026-12-23", time: "16:00" } }, entries: {} });
});

// The clocks go forward at 2:00 AM on Sun Mar 14, 2027 and back at 2:00 AM on Sun Nov 7, 2027.
const night = (start: [string, string], end: [string, string]): ShiftSchedule => ({ startsAt: { date: start[0], time: start[1] }, endsAt: { date: end[0], time: end[1] } });

test("a late shift on the night the clocks go forward keeps its real length, and says what 2 AM becomes", () => {
  const closing = night(["2027-03-13", "20:00"], ["2027-03-14", "02:00"]);
  assert.equal(minutesBetween(closing, CHICAGO), 6 * 60);
  assert.deepEqual(skippedTimes(closing, CHICAGO), [{ time: "02:00", becomes: "03:00" }]);
  assert.equal(minutesBetween(night(["2027-03-14", "02:30"], ["2027-03-14", "10:00"]), CHICAGO), 6.5 * 60);
  // A night either side has nothing to say.
  assert.deepEqual(skippedTimes(night(["2027-03-12", "20:00"], ["2027-03-13", "02:00"]), CHICAGO), []);
  // 2:30 counts as 3:30, so 3:15 is before it.
  assert.equal(problemIn({ schedule: night(["2027-03-14", "02:30"], ["2027-03-14", "03:15"]), entries: {} })?.message, "End time must be after start time.");
});

test("a length on the night the clocks go back lands on the right one of the two 1:30s", () => {
  const start = night(["2027-11-06", "22:00"], ["", ""]);
  const first = typed(start, { length: { text: "3h 30m" } }).schedule;
  const second = typed(start, { length: { text: "4h 30m" } }).schedule;
  assert.deepEqual(first.endsAt, { date: "2027-11-07", time: "01:30" });
  assert.deepEqual(second.endsAt, { date: "2027-11-07", time: "01:30", exact: "2027-11-07T07:30:00.000Z" });
  assert.deepEqual([first, second].map((schedule) => minutesBetween(schedule, CHICAGO)), [210, 270]);
});

test("typing the same time again keeps it the second one, and another time starts afresh", () => {
  const stored: ShiftSchedule = { startsAt: partsInZone(new Date("2027-11-06T23:00:00Z"), CHICAGO), endsAt: partsInZone(new Date("2027-11-07T07:30:00Z"), CHICAGO) };
  assert.equal(minutesBetween(stored, CHICAGO), 8.5 * 60);
  assert.equal(minutesBetween(typed(stored, { end: { text: "1:30am" } }).schedule, CHICAGO), 8.5 * 60);
  assert.equal(minutesBetween(typed(stored, { start: { text: "7pm" } }).schedule, CHICAGO), 7.5 * 60);
  const later = typed(stored, { end: { text: "2:30am" } }).schedule;
  assert.equal(minutesBetween(later, CHICAGO), 9.5 * 60);
  assert.equal(minutesBetween(typed(later, { end: { text: "1:30am" } }).schedule, CHICAGO), 8.5 * 60, "set back to what it was");
});

test("a shift inside the hour that repeats can end at an earlier time than it starts", () => {
  const inside: ShiftSchedule = { startsAt: partsInZone(new Date("2027-11-07T06:45:00Z"), CHICAGO), endsAt: partsInZone(new Date("2027-11-07T07:15:00Z"), CHICAGO) };
  assert.deepEqual([inside.startsAt.time, inside.endsAt.time], ["01:45", "01:15"]);
  assert.equal(problemIn({ schedule: inside, entries: {} }), null);
});
