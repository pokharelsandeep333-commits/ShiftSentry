import assert from "node:assert/strict";
import test from "node:test";
import { cycleOf, offsetFor, ordinal, pickWords } from "./pay-days";
import { payPeriodFor, type PaySchedule } from "./pay-period";

const weekly: PaySchedule = { kind: "every_n_weeks", intervalWeeks: 1, anchorDate: "2026-12-21", paydayOffsetDays: null };
const fortnight: PaySchedule = { ...weekly, intervalWeeks: 2 };
const monthly: PaySchedule = { kind: "monthly_day", monthDay: 1, paydayOffsetDays: null };

test("the calendar says what a click sets, in the words of the schedule", () => {
  assert.deepEqual([weekly, fortnight, monthly].map(cycleOf), ["pay week", "pay period", "pay month"]);
  assert.equal(pickWords(weekly, "start"), "Pick the day your pay week starts");
  assert.equal(pickWords(monthly, "payday"), "Pick the day you get paid");
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 28].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "28th"]);
});

test("a payday clicked after this period's end is counted from that end", () => {
  // Dec 21 to 27.
  assert.equal(offsetFor("2026-12-27", "2026-12-25", weekly), 0);
  assert.equal(offsetFor("2027-01-01", "2026-12-25", weekly), 5);
  // Dec 21 to Jan 3.
  assert.equal(offsetFor("2027-01-08", "2026-12-25", fortnight), 5);
  assert.equal(offsetFor("2027-01-05", "2026-12-25", monthly), 5);
});

test("a payday clicked inside a period pays the one before it", () => {
  // Friday the 25th pays the week that ended on Sunday the 20th.
  assert.equal(offsetFor("2026-12-25", "2026-12-25", weekly), 5);
  assert.equal(offsetFor("2026-12-15", "2026-12-25", monthly), 15);
});

test("any day of the calendar gives an offset a schedule can hold", () => {
  for (const schedule of [weekly, fortnight, monthly]) for (let day = 1; day <= 31; day += 1) {
    const offset = offsetFor(`2026-12-${String(day).padStart(2, "0")}`, "2026-12-25", schedule);
    assert.ok(offset >= 0 && offset <= 31, `${schedule.kind} ${payPeriodFor("2026-12-25", schedule).start} day ${day}: ${offset}`);
  }
});
