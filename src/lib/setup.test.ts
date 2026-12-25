import assert from "node:assert/strict";
import test from "node:test";
import { cityOf, setupProgress, setupStepFor, shortClock, weekDaysFrom } from "./setup";

const ZONE = "America/Chicago";
// A Wednesday, late evening in Chicago and already Thursday in UTC.
const NOW = new Date("2027-01-14T04:00:00Z");

test("setup goes on at the first question left, and then to what comes next", () => {
  const nothing = setupProgress({ name: null, limitMinutes: null });
  assert.equal(setupStepFor(undefined, nothing), "you");
  assert.equal(setupStepFor("limit", nothing), "limit");
  assert.equal(setupStepFor("shifts", nothing), "you");
  const named = setupProgress({ name: " Sam ", limitMinutes: null });
  assert.deepEqual(named, { you: true, limit: false });
  assert.equal(setupStepFor(null, named), "limit");
  assert.equal(setupStepFor("done", named), "done");
  assert.equal(setupStepFor(null, setupProgress({ name: "Sam", limitMinutes: 60 })), "done");
  assert.equal(setupProgress({ name: "  ", limitMinutes: 0 }).you, false);
});

test("the week is the person's own", () => {
  assert.deepEqual(weekDaysFrom(NOW, ZONE, 0), ["2027-01-10", "2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-16"]);
  assert.equal(weekDaysFrom(NOW, ZONE, 1)[0], "2027-01-11");
});

test("a short clock keeps minutes only when there are some", () => {
  assert.deepEqual([540, 1050, 0, 1440, 720].map((minute) => shortClock(minute)), ["9a", "5:30p", "12a", "12a", "12p"]);
  assert.equal(shortClock(1050, true), "17:30");
});

test("a time zone is named by its city", () => {
  assert.deepEqual(["America/Los_Angeles", "Asia/Kathmandu · GMT+5:45", "UTC"].map(cityOf), ["Los Angeles", "Kathmandu", "UTC"]);
});
