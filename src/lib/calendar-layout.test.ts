import assert from "node:assert/strict";
import test from "node:test";
import type { CalendarEvent } from "./calendar-clash";
import { buildCalendarItems, itemsOnDay, itemsThatFit, layoutDay, type CalendarItem, type CalendarShiftInput } from "./calendar-layout";
import { textOn } from "@/components/calendar/item-style";
import { resolveCalendarRange } from "./calendar-range";
import { calendarTotals } from "./calendar-totals";

const tz = "America/Chicago";
const item = (key: string, startsAt: string, endsAt: string, allDay = false): CalendarItem => ({ key, kind: "event", title: key, startsAt, endsAt, allDay, color: "#000", href: null, overlap: false, alsoInGoogle: false, importHref: null, importJob: null });
const event = (id: string, startsAt: string, endsAt: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({ id, calendarId: "primary", title: id, startsAt, endsAt, allDay: false, free: false, declined: false, ...extra });

test("overlapping items share the width in lanes; a later one gets the full width", () => {
  const placed = layoutDay([
    item("a", "2026-09-28T14:00:00.000Z", "2026-09-28T16:00:00.000Z"),
    item("b", "2026-09-28T15:00:00.000Z", "2026-09-28T17:00:00.000Z"),
    item("c", "2026-09-28T19:00:00.000Z", "2026-09-28T20:00:00.000Z"),
  ], "2026-09-28", tz);
  const by = Object.fromEntries(placed.map((p) => [p.item.key, p]));
  assert.deepEqual([by.a.lane, by.a.lanes, by.b.lane, by.b.lanes], [0, 2, 1, 2]);
  assert.deepEqual([by.c.lane, by.c.lanes], [0, 1]);
  assert.equal(by.a.top, 9 * 60);
  assert.equal(by.a.height, 120);
});

test("back-to-back items stay in one lane", () => {
  const placed = layoutDay([item("a", "2026-09-28T14:00:00.000Z", "2026-09-28T15:00:00.000Z"), item("b", "2026-09-28T15:00:00.000Z", "2026-09-28T16:00:00.000Z")], "2026-09-28", tz);
  assert.deepEqual(placed.map((p) => [p.lane, p.lanes]), [[0, 1], [0, 1]]);
});

test("an overnight shift is drawn on both days, clipped at local midnight", () => {
  const overnight = item("n", "2026-09-29T03:00:00.000Z", "2026-09-29T11:00:00.000Z"); // Mon 10 PM – Tue 6 AM
  const monday = layoutDay([overnight], "2026-09-28", tz)[0];
  const tuesday = layoutDay([overnight], "2026-09-29", tz)[0];
  assert.deepEqual([monday.top, monday.height], [22 * 60, 120]);
  assert.deepEqual([tuesday.top, tuesday.height], [0, 360]);
});

test("itemsOnDay puts all-day items first; layoutDay places only timed ones", () => {
  const items = [item("timed", "2026-09-28T14:00:00.000Z", "2026-09-28T15:00:00.000Z"), item("allday", "2026-09-28T05:00:00.000Z", "2026-09-29T05:00:00.000Z", true)];
  assert.deepEqual(itemsOnDay(items, "2026-09-28", tz).map((i) => i.key), ["allday", "timed"]);
  assert.equal(itemsOnDay(items, "2026-09-29", tz).length, 0);
  assert.equal(layoutDay(items, "2026-09-28", tz).length, 1);
});

test("buildCalendarItems marks both sides of a clash and drops declined events", () => {
  const items = buildCalendarItems(
    [{ id: "s1", jobName: "Campus desk", color: "#9486ff", startsAt: "2026-09-28T19:00:00.000Z", endsAt: "2026-09-28T23:00:00.000Z", unpaidBreakMinutes: 0 }],
    [event("lab", "2026-09-28T20:00:00.000Z", "2026-09-28T21:00:00.000Z"), event("bday", "2026-09-28T05:00:00.000Z", "2026-09-29T05:00:00.000Z", { allDay: true }), event("no", "2026-09-28T20:00:00.000Z", "2026-09-28T21:00:00.000Z", { declined: true })],
    new Map([["primary", "#33b679"]]),
  );
  const by = Object.fromEntries(items.map((i) => [i.key, i]));
  assert.equal(by["shift:s1"].overlap, true);
  assert.equal(by["shift:s1"].href, "/shifts/s1/edit");
  assert.equal(by["event:primary:lab"].overlap, true);
  assert.equal(by["event:primary:lab"].color, "#33b679");
  assert.equal(by["event:primary:bday"].overlap, false);
  assert.equal(by["event:primary:no"], undefined);
});

test("on daylight-saving days items sit at their wall-clock hour", () => {
  const spring = layoutDay([item("s", "2026-03-08T14:00:00.000Z", "2026-03-08T22:00:00.000Z")], "2026-03-08", tz)[0]; // 9 AM – 5 PM CDT
  assert.deepEqual([spring.top, spring.height], [9 * 60, 8 * 60]);
  const fall = layoutDay([item("f", "2026-11-01T15:00:00.000Z", "2026-11-01T23:00:00.000Z")], "2026-11-01", tz)[0]; // 9 AM – 5 PM CST
  assert.deepEqual([fall.top, fall.height], [9 * 60, 8 * 60]);
  const late = layoutDay([item("l", "2026-11-02T05:00:00.000Z", "2026-11-02T05:30:00.000Z")], "2026-11-01", tz)[0]; // 11 – 11:30 PM CST
  assert.deepEqual([late.top, late.height], [23 * 60, 30]);
});

test("a Google copy of a shift is merged into the shift and never clashes with it", () => {
  const items = buildCalendarItems(
    [{ id: "s1", jobName: "Campus desk", color: "#9486ff", startsAt: "2026-09-28T19:00:00.000Z", endsAt: "2026-09-28T23:00:00.000Z", unpaidBreakMinutes: 0 }],
    [event("copy", "2026-09-28T19:00:00.000Z", "2026-09-28T23:00:00.000Z", { title: "Work" })],
    new Map(),
  );
  assert.deepEqual(items.map((i) => i.key), ["shift:s1"]);
  assert.equal(items[0].alsoInGoogle, true);
  assert.equal(items[0].overlap, false);
});

test("a Google event named for a job, with no shift yet, offers to be added as that job", () => {
  const items = buildCalendarItems([], [event("sat", "2026-10-03T15:00:00.000Z", "2026-10-03T20:00:00.000Z", { title: "River café shift" })], new Map(), { jobs: [{ id: "j-cafe", name: "River café" }], timeZone: tz });
  assert.equal(items[0].importJob, "River café");
  assert.equal(items[0].importHref, "/shifts/new?jobId=j-cafe&startsAt=2026-10-03T10%3A00&endsAt=2026-10-03T15%3A00");
  assert.equal(buildCalendarItems([], [event("lab", "2026-10-03T15:00:00.000Z", "2026-10-03T20:00:00.000Z")], new Map(), { jobs: [{ id: "j-cafe", name: "River café" }], timeZone: tz })[0].importHref, null);
});

test("a month cell shows every item until it has been measured, however it started", () => {
  // Week to Month: the cell appears empty, then its shifts arrive.
  assert.equal(itemsThatFit(0, null), 0);
  assert.equal(itemsThatFit(1, null), 1);
  assert.equal(itemsThatFit(6, null), 6);
});

test("a month cell trims to whole items and keeps room for the +N more line", () => {
  const room = { height: 132, item: 24 };
  assert.equal(itemsThatFit(1, room), 1);
  assert.equal(itemsThatFit(5, room), 5); // 5 items and 4 gaps are 128
  assert.equal(itemsThatFit(6, room), 4); // 4 items with their gaps, then "+2 more": 124
  assert.equal(itemsThatFit(5, { height: 128, item: 24 }), 5);
  assert.equal(itemsThatFit(5, { height: 127, item: 24 }), 4);
  for (let height = 20; height < 200; height++) {
    const fit = itemsThatFit(9, { height, item: 24 });
    assert.ok(fit === 9 ? 9 * 26 - 2 <= height : fit * 26 + 20 <= height, `${fit} items in ${height}px`);
  }
});

test("a label on a job colour reads at 4.5:1 on every colour", () => {
  const luminance = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const steps = [0, 32, 64, 96, 128, 160, 192, 224, 255];
  const hex = (...rgb: number[]) => `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  for (const r of steps) for (const g of steps) for (const b of steps) {
    const fill = hex(r, g, b);
    const [hi, lo] = [luminance(fill), luminance(textOn(fill))].sort((x, y) => y - x);
    assert.ok((hi + 0.05) / (lo + 0.05) >= 4.5, `${textOn(fill)} on ${fill}`);
  }
  assert.equal(textOn("#8b5cf6"), "#000000");
});

test("a month cell too short for one item says only how many there are", () => {
  assert.equal(itemsThatFit(3, { height: 40, item: 24 }), 0);
  assert.equal(itemsThatFit(3, { height: 8, item: 24 }), 0);
  assert.equal(itemsThatFit(1, { height: 24, item: 24 }), 1);
});

test("a day whose midnight the clocks skip starts at 1 AM, so the evening before stays on its own day", () => {
  // Santiago goes from Sat Sep 5, 2026, 11:59 PM straight to Sun 1:00 AM (04:00Z).
  const santiago = "America/Santiago";
  const evening = item("e", "2026-09-06T02:30:00.000Z", "2026-09-06T03:59:00.000Z"); // 10:30 to 11:59 PM
  assert.equal(layoutDay([evening], "2026-09-05", santiago).length, 1);
  assert.equal(layoutDay([evening], "2026-09-06", santiago).length, 0);
});

test("the totals count what starts in the week or month on screen, earned once started", () => {
  const paid = (startsAt: string, endsAt: string, netCents: number | null, unpaidBreakMinutes = 0) => ({ id: startsAt, startsAt, endsAt, unpaidBreakMinutes, netCents }) as CalendarShiftInput;
  const now = new Date("2026-12-23T18:00:00Z");
  const totals = (view: "week" | "month", shifts: CalendarShiftInput[]) => calendarTotals(shifts, resolveCalendarRange({ view, date: "2026-12-23" }, now, tz, 0), tz, now);
  const shifts = [
    // Starts Saturday, Dec 19 at 10 PM: the week before, though it is drawn on Sunday too.
    paid("2026-12-20T04:00:00Z", "2026-12-20T10:00:00Z", 9900),
    paid("2026-12-21T14:00:00Z", "2026-12-21T18:00:00Z", 5000),
    paid("2026-12-23T17:00:00Z", "2026-12-23T19:30:00Z", 3000),
    // Starts Saturday, Dec 26 at 10 PM and counts whole, past the end of the week.
    paid("2026-12-27T04:00:00Z", "2026-12-27T10:00:00Z", 8000),
    // The first days of January fill December's last row and are not December's.
    paid("2027-01-01T15:00:00Z", "2027-01-01T18:00:00Z", 7000),
  ];
  assert.deepEqual(totals("week", shifts), { minutes: 750, earned: 8000, planned: 8000 });
  assert.deepEqual(totals("month", shifts), { minutes: 1110, earned: 17900, planned: 8000 });
  assert.equal(totals("week", [shifts[0]]), null);
  assert.deepEqual(totals("week", [paid("2026-12-21T14:00:00Z", "2026-12-21T15:00:00Z", null)]), { minutes: 60, earned: 0, planned: null });
  assert.equal(totals("week", [paid("2026-12-21T14:00:00Z", "2026-12-21T18:00:00Z", 4375, 30)])?.minutes, 210);
});
