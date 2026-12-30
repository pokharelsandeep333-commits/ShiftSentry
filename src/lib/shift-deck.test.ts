import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { displayFor } from "./display-preferences";
import { between, deckKeys, deckName, groupByDay, monthDays, monthOfWeek, nearestKey, partOfWeek, presentKey, restOfWeek, spanOf, sumOf, weekDistance, weeksOfMonth, zoomKey, type DeckClock, type DeckShift } from "./shift-deck";

// Wednesday Dec 30 2026, noon in Chicago, with weeks that start on Sunday.
const clock: DeckClock = { now: "2026-12-30T18:00:00.000Z", today: "2026-12-30", week: "2026-12-27", weekStartsOn: 0 };
const shift = (day: string, more: Partial<DeckShift> = {}): DeckShift => ({ id: day, jobId: "cafe", startsAt: `${day}T15:00:00.000Z`, endsAt: `${day}T19:00:00.000Z`, day, minutes: 240, netCents: 5000, unpaidBreakMinutes: 0, note: null, ...more });
const shifts = ["2025-12-31", "2026-11-30", "2026-12-01", "2026-12-15", "2026-12-28", "2026-12-31", "2027-01-04"].map((day) => shift(day));

test("each view covers its own days", () => {
  assert.deepEqual(spanOf("week", "2026-12-27"), ["2026-12-27", "2027-01-03"]);
  assert.deepEqual(spanOf("month", "2026-12"), ["2026-12-01", "2027-01-01"]);
  assert.deepEqual(spanOf("month", "2028-02"), ["2028-02-01", "2028-03-01"]);
  assert.deepEqual(spanOf("year", "2026"), ["2026-01-01", "2027-01-01"]);
  assert.deepEqual(between(shifts, "2026-12-01", "2027-01-01").map(({ day }) => day), ["2026-12-01", "2026-12-15", "2026-12-28", "2026-12-31"]);
  assert.deepEqual(between(shifts, "2020-01-01", "2020-02-01"), []);
});

test("what is earned stays apart from what is to come", () => {
  assert.deepEqual(sumOf(between(shifts, "2026-12-27", "2027-01-03"), clock.now), { count: 2, minutes: 480, earned: 5000, planned: 5000 });
  assert.deepEqual(sumOf([], clock.now), { count: 0, minutes: 0, earned: null, planned: null });
  // Unpaid shifts are still shifts.
  assert.deepEqual(sumOf([shift("2026-12-28", { netCents: null })], clock.now), { count: 1, minutes: 240, earned: 0, planned: null });
});

test("the cards run latest first, with the present and every noted week among them", () => {
  assert.deepEqual(deckKeys("week", shifts, clock, [], false), ["2027-01-03", "2026-12-27", "2026-12-13", "2026-11-29", "2025-12-28"]);
  assert.deepEqual(deckKeys("month", shifts, clock, [], false), ["2027-01", "2026-12", "2026-11", "2025-12"]);
  assert.deepEqual(deckKeys("year", shifts, clock, [], false), ["2027", "2026", "2025"]);
  assert.deepEqual(deckKeys("week", [], clock, ["2026-10-04"], false), ["2026-12-27", "2026-10-04"]);
  assert.deepEqual(deckKeys("month", [], clock, ["2026-10-04"], false), ["2026-12", "2026-10"]);
  // A filter shows only what matches it.
  assert.deepEqual(deckKeys("week", [shift("2026-12-15")], clock, ["2026-10-04"], true), ["2026-12-13"]);
  assert.deepEqual(deckKeys("week", [], clock, ["2026-10-04"], true), []);
  // Weeks that start on Monday.
  assert.deepEqual(deckKeys("week", [shift("2026-12-27")], { ...clock, week: "2026-12-28", weekStartsOn: 1 }, [], false), ["2026-12-28", "2026-12-21"]);
});

test("a place without a card goes to the next one back", () => {
  const keys = ["2026-12-27", "2026-12-13", "2026-11-29"];
  assert.equal(nearestKey(keys, "2026-12-13"), 1);
  assert.equal(nearestKey(keys, "2026-12-20"), 1);
  assert.equal(nearestKey(keys, "2030-01-06"), 0);
  assert.equal(nearestKey(keys, "2020-01-05"), 2);
});

test("this month lists this week on top, the ones ahead under it, then back to the 1st", () => {
  const early: DeckClock = { now: "2026-12-09T18:00:00.000Z", today: "2026-12-09", week: "2026-12-06", weekStartsOn: 0 };
  assert.deepEqual(weeksOfMonth("2026-12", shifts, early, [], false), ["2026-12-06", "2026-12-13", "2026-12-27", "2026-11-29"]);
  assert.deepEqual(weeksOfMonth("2026-12", shifts, clock, [], false), ["2026-12-27", "2026-12-13", "2026-11-29"]);
  // Another month runs from its end to the 1st, and a noted week is kept.
  assert.deepEqual(weeksOfMonth("2026-11", shifts, clock, ["2026-11-08"], false), ["2026-11-29", "2026-11-08"]);
  assert.deepEqual(weeksOfMonth("2026-11", shifts, clock, ["2026-11-08"], true), ["2026-11-29"]);
});

test("a week that two months share is cut where the month ends", () => {
  assert.deepEqual(partOfWeek("2026-12-27", "2026-12"), ["2026-12-27", "2027-01-01"]);
  assert.deepEqual(partOfWeek("2026-12-27", "2027-01"), ["2027-01-01", "2027-01-03"]);
  assert.deepEqual(restOfWeek("2026-12-27", "2026-12"), { first: "2027-01-01", last: "2027-01-02", month: "2027-01" });
  assert.deepEqual(restOfWeek("2026-12-27", "2027-01"), { first: "2026-12-27", last: "2026-12-31", month: "2026-12" });
  assert.equal(restOfWeek("2026-12-13", "2026-12"), null);
  // Zoomed out, a week is under the month with most of its days, and this week under today's.
  assert.equal(monthOfWeek("2026-11-29", clock), "2026-12");
  assert.equal(monthOfWeek("2026-12-27", clock), "2026-12");
  assert.equal(monthOfWeek("2026-12-27", { ...clock, today: "2027-01-01" }), "2027-01");
});

test("a month's squares start on the right weekday and tell worked from planned", () => {
  const { lead, days } = monthDays("2026-12", [shift("2026-12-28"), shift("2026-12-28", { id: "b", jobId: "help", startsAt: "2026-12-28T20:00:00.000Z" }), shift("2026-12-31")], clock);
  assert.deepEqual([lead, days.length], [2, 31]);
  assert.deepEqual(days[27], { day: "2026-12-28", kind: "worked", jobs: ["cafe", "help"] });
  assert.deepEqual(days[30], { day: "2026-12-31", kind: "planned", jobs: ["cafe"] });
  assert.equal(days[0].kind, "none");
  assert.equal(monthDays("2026-12", [], { ...clock, weekStartsOn: 1 }).lead, 1);
  assert.deepEqual([...groupByDay([shift("2026-12-28"), shift("2026-12-28"), shift("2026-12-31")])].map(([day, list]) => [day, list.length]), [["2026-12-28", 2], ["2026-12-31", 1]]);
});

test("the weeks beside this one have names, the others say how far away they are", () => {
  const named = displayFor({});
  assert.deepEqual(["2027-01-03", "2026-12-27", "2026-12-20", "2026-12-13"].map((week) => deckName("week", week, clock, named)), ["Next week", "This week", "Last week", "Dec 13 \u2013 19"]);
  assert.deepEqual([deckName("month", "2026-12", clock, named), deckName("year", "2026", clock, named)], ["December 2026", "2026"]);
  assert.equal(weekDistance("2026-12-20", clock, named), "Dec 20 \u2013 26");
  assert.equal(weekDistance("2026-12-13", clock, named), "2 weeks ago");
  assert.equal(weekDistance("2027-01-17", clock, named), "In 3 weeks");
  assert.deepEqual([presentKey("week", clock), presentKey("month", clock), presentKey("year", clock)], ["2026-12-27", "2026-12", "2026"]);
});

test("zooming in goes back to where you were, unless you moved somewhere else", () => {
  const week = { view: "week", at: "2026-10-11", open: "" } as const;
  assert.equal(zoomKey("month", week, {}, clock), "2026-10");
  assert.equal(zoomKey("year", week, {}, clock), "2026");
  const month = { view: "month", at: "2026-10", open: "" } as const;
  assert.equal(zoomKey("week", month, { week: "2026-10-11" }, clock), "2026-10-11");
  assert.equal(zoomKey("week", { ...month, open: "2026-10-18" }, { week: "2026-10-11" }, clock), "2026-10-18");
  // Another month: its last week, and this week in this month.
  assert.equal(zoomKey("week", { ...month, at: "2026-09" }, { week: "2026-10-11" }, clock), "2026-09-27");
  assert.equal(zoomKey("week", { ...month, at: "2026-12" }, { week: "2026-10-11" }, clock), "2026-12-27");
  const year = { view: "year", at: "2026", open: "" } as const;
  assert.equal(zoomKey("month", year, { month: "2026-10" }, clock), "2026-10");
  assert.equal(zoomKey("month", year, {}, clock), "2026-12");
  assert.equal(zoomKey("month", { ...year, at: "2025" }, { month: "2026-10" }, clock), "2025-12");
  assert.equal(zoomKey("month", { ...year, at: "2027" }, {}, clock), "2027-01");
});

test("no :has() in the deck's styles", () => {
  // With one, the browser worked out the style of the whole page again for every card that was drawn: the page lagged on a laptop.
  const rules = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(rules("../components/shifts/deck/shift-deck.module.css"), /:has\(/);
  for (const line of rules("../components/shifts/shifts.css").split("\n")) assert.ok(!/:has\(.*deck/.test(line), line);
});
