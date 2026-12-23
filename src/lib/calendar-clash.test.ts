import assert from "node:assert/strict";
import test from "node:test";
import { findClashes, mergeCalendarResults, normalizeGoogleEvent, type CalendarEvent } from "./calendar-clash";

const tz = "America/Chicago";
const timed = (id: string, startsAt: string, endsAt: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({ id, calendarId: "primary", title: id, startsAt, endsAt, allDay: false, free: false, declined: false, ...extra });
const shift = { startsAt: "2026-09-28T19:00:00.000Z", endsAt: "2026-09-28T23:00:00.000Z" }; // 2–6 PM Chicago

test("flags an event that overlaps the shift", () => {
  const clashes = findClashes(shift, [timed("lab", "2026-09-28T20:00:00.000Z", "2026-09-28T21:30:00.000Z")]);
  assert.deepEqual(clashes.map((event) => event.id), ["lab"]);
});

test("back-to-back is not a clash, either side", () => {
  assert.equal(findClashes(shift, [timed("before", "2026-09-28T18:00:00.000Z", "2026-09-28T19:00:00.000Z"), timed("after", "2026-09-28T23:00:00.000Z", "2026-09-29T00:00:00.000Z")]).length, 0);
});

test("ignores all-day, free, and declined events", () => {
  const events = [
    timed("birthday", "2026-09-28T05:00:00.000Z", "2026-09-29T05:00:00.000Z", { allDay: true }),
    timed("hold", "2026-09-28T20:00:00.000Z", "2026-09-28T21:00:00.000Z", { free: true }),
    timed("nope", "2026-09-28T20:00:00.000Z", "2026-09-28T21:00:00.000Z", { declined: true }),
  ];
  assert.equal(findClashes(shift, events).length, 0);
});

test("an overnight shift clashes with an early-morning event", () => {
  const overnight = { startsAt: "2026-09-29T03:00:00.000Z", endsAt: "2026-09-29T11:00:00.000Z" }; // 10 PM – 6 AM
  assert.equal(findClashes(overnight, [timed("early", "2026-09-29T10:00:00.000Z", "2026-09-29T12:00:00.000Z")]).length, 1);
});

test("returns clashes in start order", () => {
  const clashes = findClashes(shift, [timed("b", "2026-09-28T21:00:00.000Z", "2026-09-28T22:00:00.000Z"), timed("a", "2026-09-28T19:30:00.000Z", "2026-09-28T20:00:00.000Z")]);
  assert.deepEqual(clashes.map((event) => event.id), ["a", "b"]);
});

test("normalises a timed event with an offset to UTC instants", () => {
  const event = normalizeGoogleEvent({ id: "x", summary: "Chem lab", start: { dateTime: "2026-09-28T14:00:00-05:00" }, end: { dateTime: "2026-09-28T15:30:00-05:00" } }, "primary", tz);
  assert.deepEqual(event, { id: "x", calendarId: "primary", title: "Chem lab", startsAt: "2026-09-28T19:00:00.000Z", endsAt: "2026-09-28T20:30:00.000Z", allDay: false, free: false, declined: false, seriesId: null, colorId: null });
});

test("keeps the series id of a repeating event's occurrence", () => {
  const event = normalizeGoogleEvent({ id: "weekly_20260928T190000Z", recurringEventId: "weekly", summary: "Desk", start: { dateTime: "2026-09-28T14:00:00-05:00" }, end: { dateTime: "2026-09-28T15:30:00-05:00" } }, "primary", tz);
  assert.equal(event?.seriesId, "weekly");
});

test("normalises an all-day event to local midnights in the viewer's zone", () => {
  const event = normalizeGoogleEvent({ id: "d", start: { date: "2026-09-28" }, end: { date: "2026-09-30" } }, "primary", tz);
  assert.equal(event?.allDay, true);
  assert.equal(event?.title, "(No title)");
  assert.equal(event?.startsAt, "2026-09-28T05:00:00.000Z");
  assert.equal(event?.endsAt, "2026-09-30T05:00:00.000Z");
});

test("reads free and declined, and drops cancelled or malformed events", () => {
  assert.equal(normalizeGoogleEvent({ id: "f", transparency: "transparent", start: { dateTime: "2026-09-28T14:00:00Z" }, end: { dateTime: "2026-09-28T15:00:00Z" } }, "primary", tz)?.free, true);
  assert.equal(normalizeGoogleEvent({ id: "n", attendees: [{ self: true, responseStatus: "declined" }], start: { dateTime: "2026-09-28T14:00:00Z" }, end: { dateTime: "2026-09-28T15:00:00Z" } }, "primary", tz)?.declined, true);
  assert.equal(normalizeGoogleEvent({ id: "c", status: "cancelled", start: { dateTime: "2026-09-28T14:00:00Z" }, end: { dateTime: "2026-09-28T15:00:00Z" } }, "primary", tz), null);
  assert.equal(normalizeGoogleEvent({ id: "m", start: {}, end: {} }, "primary", tz), null);
});

test("merging per-calendar results skips a calendar that failed and drops duplicate events", () => {
  const lab = { id: "lab", calendarId: "primary", title: "lab", startsAt: "2026-09-28T20:00:00.000Z", endsAt: "2026-09-28T21:00:00.000Z", allDay: false, free: false, declined: false };
  const merged = mergeCalendarResults([
    { status: "fulfilled", value: [lab] },
    { status: "fulfilled", value: [{ ...lab, calendarId: "shared" }] },
    { status: "rejected", reason: new Error("Calendar API events returned 404") },
  ]);
  assert.deepEqual(merged.map((event) => `${event.calendarId}:${event.id}`), ["primary:lab"]);
});

test("merging fails when every calendar failed, and passes an auth failure straight through", () => {
  class AuthFailure extends Error {}
  assert.throws(() => mergeCalendarResults([{ status: "rejected", reason: new Error("down") }]), /down/);
  assert.throws(() => mergeCalendarResults([{ status: "fulfilled", value: [] }, { status: "rejected", reason: new AuthFailure("expired") }], (reason) => reason instanceof AuthFailure), AuthFailure);
  assert.deepEqual(mergeCalendarResults([]), []);
});

test("an event's Google colour id is kept only when it is one of Google's eleven", () => {
  const base = { id: "c", summary: "Work", start: { dateTime: "2026-09-28T19:00:00Z" }, end: { dateTime: "2026-09-28T23:00:00Z" } };
  assert.equal(normalizeGoogleEvent({ ...base, colorId: "10" }, "primary", "America/Chicago")?.colorId, 10);
  for (const colorId of [undefined, "", "0", "12", "abc", "1.5"]) assert.equal(normalizeGoogleEvent({ ...base, colorId }, "primary", "America/Chicago")?.colorId, null, String(colorId));
});

test("marks an invite the viewer has not accepted, by their own answer on their own calendar", () => {
  const read = (responseStatus: string | undefined, calendarId = "primary", self = true) => normalizeGoogleEvent({ id: "i", attendees: [{ responseStatus: "needsAction" }, { self, responseStatus }], start: { dateTime: "2026-09-28T14:00:00Z" }, end: { dateTime: "2026-09-28T15:00:00Z" } }, calendarId, tz)?.unaccepted;
  assert.deepEqual([read("needsAction"), read("tentative"), read("accepted"), read("declined"), read(undefined)], [true, true, undefined, undefined, undefined]);
  assert.equal(read("needsAction", "work"), undefined, "on a shared calendar that answer is the calendar's, not the viewer's");
  assert.equal(read("needsAction", "primary", false), undefined, "someone else's answer");
});
