import assert from "node:assert/strict";
import test from "node:test";
import type { CalendarEvent } from "./calendar-clash";
import { isSameShift, jobForEvent, keywordFromName, keywordsOf, matchEventsToShifts, sharedKeyword, suggestJob } from "./shift-match";

const event = (id: string, title: string, startsAt: string, endsAt: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({ id, calendarId: "primary", title, startsAt, endsAt, allDay: false, free: false, declined: false, ...extra });
const shift = { id: "s1", jobName: "Campus desk", startsAt: "2026-09-28T19:00:00.000Z", endsAt: "2026-09-28T23:00:00.000Z" }; // 2–6 PM Chicago

test("the same span within 15 minutes is the same shift, whatever the title", () => {
  assert.equal(isSameShift(event("a", "Work", "2026-09-28T19:10:00.000Z", "2026-09-28T22:50:00.000Z"), shift), true);
  assert.equal(isSameShift(event("b", "Work", "2026-09-28T19:20:00.000Z", "2026-09-28T23:00:00.000Z"), shift), false);
});

test("an overlapping event titled with the job name is the same shift", () => {
  assert.equal(isSameShift(event("c", "campus DESK late", "2026-09-28T20:00:00.000Z", "2026-09-29T01:00:00.000Z"), shift), true);
  assert.equal(isSameShift(event("d", "Campus desk", "2026-09-29T19:00:00.000Z", "2026-09-29T23:00:00.000Z"), shift), false, "same title on another day is not this shift");
});

test("all-day and declined events are never a shift", () => {
  assert.equal(isSameShift(event("e", "Campus desk", "2026-09-28T05:00:00.000Z", "2026-09-29T05:00:00.000Z", { allDay: true }), shift), false);
  assert.equal(isSameShift(event("f", "Campus desk", shift.startsAt, shift.endsAt, { declined: true }), shift), false);
});

test("each event matches the closest shift, keyed by calendar and id", () => {
  const early = { id: "early", jobName: "River café", startsAt: "2026-09-28T19:05:00.000Z", endsAt: "2026-09-28T23:05:00.000Z" };
  const matches = matchEventsToShifts([event("g", "Work", "2026-09-28T19:00:00.000Z", "2026-09-28T23:00:00.000Z"), event("h", "Chem lab", "2026-09-28T20:00:00.000Z", "2026-09-28T21:00:00.000Z")], [early, shift]);
  assert.equal(matches.get("primary:g"), "s1");
  assert.equal(matches.has("primary:h"), false);
});

test("suggests the job whose name the title contains, preferring the longest name", () => {
  const jobs = [{ id: "j1", name: "Desk" }, { id: "j2", name: "Campus desk" }, { id: "j3", name: "Café" }];
  assert.equal(suggestJob(event("i", "Campus Desk shift", shift.startsAt, shift.endsAt), jobs)?.id, "j2");
  assert.equal(suggestJob(event("j", "Chem lab", shift.startsAt, shift.endsAt), jobs), null);
  assert.equal(suggestJob(event("k", "Campus desk", "2026-09-28T05:00:00.000Z", "2026-09-29T05:00:00.000Z", { allDay: true }), jobs), null);
});

test("a job's Google keyword replaces its name for recognition and suggestions", () => {
  const keyed = { ...shift, keyword: "Work" };
  assert.equal(isSameShift(event("w", "Work", "2026-09-28T20:00:00.000Z", "2026-09-29T01:00:00.000Z"), keyed), true);
  assert.equal(isSameShift(event("n", "Campus desk", "2026-09-28T20:00:00.000Z", "2026-09-29T01:00:00.000Z"), keyed), false);
  assert.equal(suggestJob(event("s", "Work shift", shift.startsAt, shift.endsAt), [{ id: "j", name: "Campus desk", keyword: "Work" }])?.id, "j");
});

test("a job that takes its whole calendar recognises and suggests that calendar's events, whatever the title", () => {
  const feed = { ...shift, jobName: "Multimedia Streaming Technician", calendarId: "sling", wholeCalendar: true };
  const game = (id: string, calendarId = "sling") => event(id, "Basketball - Women - DSU", "2026-09-28T20:00:00.000Z", "2026-09-29T01:00:00.000Z", { calendarId });
  assert.equal(isSameShift(game("x"), feed), true, "an overlapping event on the job's calendar is its copy");
  assert.equal(isSameShift(game("y", "primary"), feed), false, "not on another calendar");
  assert.equal(isSameShift(game("z"), { ...feed, wholeCalendar: false }), false);
  const jobs = [{ id: "stream", name: "Multimedia Streaming Technician", calendarId: "sling", wholeCalendar: true }, { id: "desk", name: "Campus desk" }];
  assert.equal(suggestJob(game("s"), jobs)?.id, "stream");
  assert.equal(suggestJob(game("t", "primary"), jobs), null);
  assert.equal(suggestJob(event("u", "Campus desk", shift.startsAt, shift.endsAt, { calendarId: "sling" }), jobs)?.id, "desk", "a keyword beats the whole-calendar claim");
});

test("a job restricted to one calendar suggests only that calendar's events, like the sync", () => {
  const jobs = [{ id: "desk", name: "Campus desk", calendarId: "work" }];
  assert.equal(suggestJob(event("v", "Campus desk", shift.startsAt, shift.endsAt), jobs), null);
  assert.equal(suggestJob(event("w", "Campus desk", shift.startsAt, shift.endsAt, { calendarId: "work" }), jobs)?.id, "desk");
});

test("a job's keywords are a comma-separated list, and any one of them claims an event", () => {
  const its = { id: "its", name: "ITS Help Desk Support Technician", keyword: "[Teams], ITS, Help desk" };
  assert.deepEqual(keywordsOf(its), ["[Teams]", "ITS", "Help desk"]);
  assert.equal(suggestJob(event("a", "[Teams] ITS Help Desk", shift.startsAt, shift.endsAt), [its])?.id, "its");
  assert.equal(suggestJob(event("b", "ITS Help Desk", shift.startsAt, shift.endsAt), [its])?.id, "its", "no tag needed");
  assert.equal(suggestJob(event("c", "help  desk cover", shift.startsAt, shift.endsAt), [its])?.id, "its");
  assert.equal(suggestJob(event("d", "Visits office", shift.startsAt, shift.endsAt), [its]), null, "whole words only: ITS is not in Visits");
  assert.equal(isSameShift(event("e", "Help desk", "2026-09-28T20:00:00.000Z", "2026-09-29T01:00:00.000Z"), { ...shift, keyword: its.keyword }), true);
});

test("blank pieces of a keyword list are dropped, and the job name is never split", () => {
  assert.deepEqual(keywordsOf({ name: "Sodexo, Inc.", keyword: null }), ["Sodexo, Inc."]);
  assert.deepEqual(keywordsOf({ name: "Desk", keyword: "  " }), ["Desk"]);
  assert.deepEqual(keywordsOf({ name: "Desk", keyword: " Work ,, Shift , " }), ["Work", "Shift"]);
});

test("between two jobs, the one whose matching keyword is longest wins", () => {
  const desk = { id: "desk", name: "Desk", keyword: "Desk, Front desk" };
  const its = { id: "its", name: "ITS", keyword: "ITS, Help desk" };
  assert.equal(suggestJob(event("f", "Help desk", shift.startsAt, shift.endsAt), [desk, its])?.id, "its", "'Help desk' beats 'Desk'");
  assert.equal(suggestJob(event("g", "Front desk", shift.startsAt, shift.endsAt), [its, desk])?.id, "desk");
});

test("a job with a Google colour claims events given that colour, whatever the title", () => {
  const its = { id: "its", name: "ITS Help Desk", googleColor: 10 };
  const basil = (id: string, title: string, extra: Partial<CalendarEvent> = {}) => event(id, title, shift.startsAt, shift.endsAt, { colorId: 10, ...extra });
  assert.equal(suggestJob(basil("a", "Work"), [its])?.id, "its");
  assert.equal(suggestJob(basil("b", "Work", { colorId: 11 }), [its]), null, "another colour");
  assert.equal(suggestJob(basil("c", "Work", { colorId: null }), [its]), null, "an event left in its calendar's colour");
  assert.equal(suggestJob(basil("d", "Work", { allDay: true }), [its]), null, "all-day events never");
  assert.equal(suggestJob(basil("e", "Work", { calendarId: "school" }), [{ ...its, calendarId: "primary" }]), null, "only on the job's calendar");
  assert.equal(isSameShift(event("f", "Work", "2026-09-28T20:00:00.000Z", "2026-09-29T01:00:00.000Z", { colorId: 10 }), { ...shift, googleColor: 10 }), true);
  assert.equal(isSameShift(event("g", "Work", "2026-09-28T20:00:00.000Z", "2026-09-29T01:00:00.000Z", { colorId: 11 }), { ...shift, googleColor: 10 }), false);
});

test("a keyword claim beats a colour claim, which beats a whole-calendar claim", () => {
  const sodexo = { id: "sodexo", name: "Sodexo", keyword: "[Sodexo]" };
  const its = { id: "its", name: "ITS", googleColor: 10 };
  const sling = { id: "sling", name: "Sling", calendarId: "sling", wholeCalendar: true };
  assert.equal(suggestJob(event("h", "[Sodexo] Grill", shift.startsAt, shift.endsAt, { colorId: 10 }), [its, sodexo])?.id, "sodexo");
  assert.equal(suggestJob(event("i", "Basketball", shift.startsAt, shift.endsAt, { calendarId: "sling", colorId: 10 }), [sling, its])?.id, "its");
  assert.equal(suggestJob(event("j", "Basketball", shift.startsAt, shift.endsAt, { calendarId: "sling" }), [sling, its])?.id, "sling");
});

test("jobs that claim an event equally: the one that has it, then the name, then the id, whatever their order", () => {
  const tutor = [{ id: "b", name: "Tutor" }, { id: "a", name: "Tutor" }, { id: "z", name: "Aide", keyword: "Tutor" }];
  const lesson = event("t", "Tutor", shift.startsAt, shift.endsAt);
  for (const jobs of [tutor, [...tutor].reverse()]) {
    assert.equal(jobForEvent(lesson, jobs)?.id, "z");
    assert.equal(jobForEvent(lesson, jobs.filter((job) => job.name === "Tutor"))?.id, "a");
    assert.equal(jobForEvent(lesson, jobs, undefined, "b")?.id, "b");
    assert.equal(jobForEvent(lesson, jobs, undefined, "gone")?.id, "z");
  }
});

test("a keyword next to an event's own punctuation, or far into a long title, still counts once per word", () => {
  const jobs = [{ id: "teams", name: "Work", keyword: "[Teams], C++ lab, help  desk" }];
  for (const title of ["[Teams] Front desk", "Late c++ LAB", "Help desk (cover)", `${"x".repeat(400)} help desk`]) assert.equal(suggestJob(event("p", title, shift.startsAt, shift.endsAt), jobs)?.id, "teams", title.slice(-20));
  for (const title of ["Teams", "C lab", "Helpdesk", "help deskside"]) assert.equal(suggestJob(event("q", title, shift.startsAt, shift.endsAt), jobs), null, title);
});

test("a full calendar is matched quickly, and at most ten keywords count", () => {
  const keyword = Array.from({ length: 60 }, (_, index) => `k${index}`).join(",");
  assert.equal(keywordsOf({ name: "Desk", keyword }).length, 10);
  const minute = (count: number) => new Date(Date.parse(shift.startsAt) + count * 60_000).toISOString();
  const shifts = Array.from({ length: 1_000 }, (_, index) => ({ id: String(index), jobName: "Desk", keyword, startsAt: minute(index * 2), endsAt: minute(index * 2 + 1) }));
  const events = Array.from({ length: 200 }, (_, index) => event(`e${index}`, "Nothing here ".repeat(80), minute(index), minute(index + 2_000)));
  const started = performance.now();
  assert.equal(matchEventsToShifts(events, shifts).size, 0);
  // Took over four seconds when each pair built its own patterns; this leaves a slow machine room.
  assert.ok(performance.now() - started < 1_500);
});

test("the job page names another job that looks for the same events", () => {
  const desk = { name: "Desk", keyword: "[Teams], Help  Desk" };
  assert.deepEqual(sharedKeyword(desk, [{ name: "Library" }, { name: "Lab", keyword: "Lab, help desk" }]), { keyword: "Help  Desk", jobName: "Lab" });
  assert.deepEqual(sharedKeyword({ name: "Tutor" }, [{ name: "tutor" }]), { keyword: "Tutor", jobName: "tutor" }, "no keyword means the name");
  assert.equal(sharedKeyword({ ...desk, calendarId: "a" }, [{ ...desk, calendarId: "b" }]), null, "two calendars never share an event");
  assert.equal(sharedKeyword({ ...desk, calendarId: "a" }, [{ ...desk, name: "Any" }])?.jobName, "Any");
  assert.equal(sharedKeyword(desk, []), null);
});

test("the same word in another spelling still counts: curly apostrophes, separate accents, scripts without spaces", () => {
  const finds = (keyword: string, title: string) => suggestJob(event("e", title, shift.startsAt, shift.endsAt), [{ id: "j", name: "Any", keyword }]) !== null;
  assert.ok(finds("Sandy's Diner", "Sandy\u2019s Diner, evening") && finds("Sandy\u2019s Diner", "Sandy's Diner"));
  assert.ok(finds("Caf\u00e9", "Cafe\u0301 shift") && finds("Cafe\u0301", "Caf\u00e9 shift"));
  assert.ok(finds("図書館", "図書館シフト") && finds("ร้านกาแฟ", "กะร้านกาแฟเช้า") && finds("ITS", "ITSシフト"));
  // A vowel sign belongs to its letter: these are other words.
  assert.ok(finds("काम", "काम 9-5") && !finds("काम", "कामी") && !finds("กา", "กาแฟ".normalize("NFD").replace("แ", "\u0E31")));
  // An emoji beside the word is no part of it.
  assert.ok(finds("ITS", "\u2615\uFE0FITS") && finds("ITS", "1\uFE0F\u20E3ITS"));
  assert.ok(!finds("TA", "Statistics") && !finds("ITS", "BITS"));
});

test("a renamed job goes on by its old name, which is never split into several keywords", () => {
  assert.deepEqual([keywordFromName("ITS"), keywordFromName("Sodexo, Inc."), keywordFromName(" , ")], ["ITS", "Sodexo", null]);
});
