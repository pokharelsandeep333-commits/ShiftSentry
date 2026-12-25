import assert from "node:assert/strict";
import test from "node:test";
import { displayFor } from "./display-preferences";
import { returnTarget, savedHref, withReturn } from "./return-path";
import { createDeletionQueue, type ShiftDeletion } from "./shift-deletion";
import { WEEKS_PER_PAGE, arrangeWeeks, clampWeeks, groupByWeek, isFiltered, logWindow, readAllPages, readShiftFilters, shiftLogHref, shiftSavedMessage, weekLabel, weekPay } from "./shift-log";

const job = "11111111-2222-4333-8444-555555555555";

test("reads filters and drops anything unrecognised", () => {
  const params = new URLSearchParams({ show: "upcoming", job });
  assert.deepEqual(readShiftFilters((name) => params.get(name)), { show: "upcoming", job });
  assert.deepEqual(readShiftFilters((name) => ({ show: "everything", job: "'; drop table" } as Record<string, string>)[name]), { show: "all", job: "" });
  assert.deepEqual(readShiftFilters(() => undefined), { show: "all", job: "" });
  assert.equal(readShiftFilters((name) => (name === "show" ? ["worked", "all"] : null)).show, "worked");
});

test("knows when a view is filtered", () => {
  assert.equal(isFiltered({ show: "all", job: "" }), false);
  assert.equal(isFiltered({ show: "worked", job: "" }), true);
  assert.equal(isFiltered({ show: "all", job }), true);
});

test("builds log addresses without defaults and keeps filters through a redirect", () => {
  assert.equal(shiftLogHref(WEEKS_PER_PAGE, { show: "all", job: "" }), "/shifts");
  assert.equal(shiftLogHref(16, { show: "upcoming", job }), `/shifts?weeks=16&show=upcoming&job=${job}`);
  assert.equal(shiftLogHref(clampWeeks("8"), { show: "worked", job: "" }, { saved: "shift-deleted" }), "/shifts?show=worked&saved=shift-deleted");
});

const tz = "America/Chicago";
const shift = (starts_at: string, ends_at: string, net_cents: number | null = 1000) => ({ starts_at, ends_at, unpaid_break_minutes: 0, net_cents });

test("the first week loaded starts at local midnight on the far side of a clock change", () => {
  // Clocks went back on Nov 1: seven weeks of 24-hour days before Dec 20 is 1 AM.
  const now = new Date("2026-12-23T18:00:00.000Z");
  const { currentWeek, firstWeek, startsAt } = logWindow(now, tz, 0, 8);
  assert.equal(currentWeek, "2026-12-20");
  assert.equal(firstWeek, "2026-11-01");
  assert.equal(startsAt.toISOString(), "2026-11-01T05:00:00.000Z");
  // A shift at 12:15 AM that Sunday belongs to the first week loaded.
  assert.ok(new Date("2026-11-01T05:15:00.000Z") >= startsAt);
});

test("the first week loaded is right when the clocks go forward, and south of the equator", () => {
  // Clocks go forward on Mar 14 2027.
  assert.equal(logWindow(new Date("2027-04-20T18:00:00.000Z"), tz, 0, 8).startsAt.toISOString(), "2027-02-28T06:00:00.000Z");
  // Sydney moved forward on Oct 4 2026, with weeks starting on Monday.
  const sydney = logWindow(new Date("2026-11-11T02:00:00.000Z"), "Australia/Sydney", 1, 8);
  assert.equal(sydney.firstWeek, "2026-09-21");
  assert.equal(sydney.startsAt.toISOString(), "2026-09-20T14:00:00.000Z");
});

test("a week is named by its own first and last dates, clock change or not", () => {
  const named = displayFor({});
  assert.equal(weekLabel(named, "2026-11-01"), "Nov 1 \u2013 7");
  assert.equal(weekLabel(named, "2027-03-14"), "Mar 14 \u2013 20");
  assert.equal(weekLabel(named, "2026-12-27"), "Dec 27 \u2013 Jan 2");
  assert.equal(weekLabel(displayFor({ date_format: "iso" }), "2026-11-01"), "2026-11-01 \u2013 2026-11-07");
});

test("shifts are filed under the local week they start in", () => {
  const groups = groupByWeek([
    shift("2026-11-01T05:15:00.000Z", "2026-11-01T06:15:00.000Z"), // Sun 12:15 AM, before the clocks go back
    shift("2026-11-08T05:30:00.000Z", "2026-11-08T07:30:00.000Z"), // Sat 11:30 PM, after they have
    shift("2026-11-08T06:30:00.000Z", "2026-11-08T07:00:00.000Z"), // Sun 12:30 AM
  ], tz, 0, ["2026-11-01", "2026-11-15"]);
  assert.deepEqual(groups.map((group) => [group.weekStart, group.shifts.length, group.minutes]), [["2026-11-01", 2, 180], ["2026-11-08", 1, 30], ["2026-11-15", 0, 0]]);
  // The remembered open state is kept under the instant the week starts.
  assert.equal(groups[0].key, "2026-11-01T05:00:00.000Z");
});

test("this week leads, the weeks ahead run forward and the earlier ones back", () => {
  const weeks = ["2027-01-03", "2026-12-06", "2026-12-20", "2026-12-27", "2026-12-13"].map((weekStart) => ({ weekStart }));
  const { current, ahead, earlier } = arrangeWeeks(weeks, "2026-12-20");
  assert.equal(current?.weekStart, "2026-12-20");
  assert.deepEqual(ahead.map((week) => week.weekStart), ["2026-12-27", "2027-01-03"]);
  assert.deepEqual(earlier.map((week) => week.weekStart), ["2026-12-13", "2026-12-06"]);
  assert.equal(arrangeWeeks(weeks, "2026-11-01").current, null);
});

test("a week's pay keeps what is earned apart from what is planned", () => {
  const now = new Date("2026-12-23T18:00:00.000Z");
  const worked = shift("2026-12-21T14:00:00.000Z", "2026-12-21T18:00:00.000Z", 4671);
  const planned = shift("2026-12-24T22:00:00.000Z", "2026-12-25T00:30:00.000Z", 3300);
  assert.deepEqual(weekPay([worked, planned], now), { earned: 4671, planned: 3300 });
  assert.deepEqual(weekPay([planned], now), { earned: null, planned: 3300 });
  assert.deepEqual(weekPay([worked], now), { earned: 4671, planned: null });
  // Unpaid shifts are still shifts; a week without any has neither.
  assert.deepEqual(weekPay([{ ...planned, net_cents: null }], now), { earned: null, planned: 0 });
  assert.deepEqual(weekPay([], now), { earned: null, planned: null });
});

test("a log longer than one answer is read to its end", async () => {
  const all = Array.from({ length: 2300 }, (_, index) => index);
  const asked: number[][] = [];
  const read = await readAllPages(async (from, to) => { asked.push([from, to]); return { data: all.slice(from, to + 1), error: null }; });
  assert.deepEqual(read.data, all);
  assert.deepEqual(asked, [[0, 999], [1000, 1999], [2000, 2999]]);
  // A full last page needs one more look, and a failure is reported rather than cut short.
  assert.equal((await readAllPages(async (from, to) => ({ data: all.slice(0, 20).slice(from, to + 1), error: null }), 10)).data.length, 20);
  assert.deepEqual(await readAllPages(async (from) => from ? { data: null, error: "down" } : { data: all.slice(0, 10), error: null }, 10), { data: [], error: "down" });
});

test("the shift form goes back to the page it was opened from", () => {
  assert.deepEqual(returnTarget("/"), { href: "/", label: "Overview" });
  assert.deepEqual(returnTarget("/calendar?view=month&date=2026-12-25"), { href: "/calendar?view=month&date=2026-12-25", label: "Calendar" });
  assert.deepEqual(returnTarget(`/shifts?weeks=16&show=worked&job=${job}`), { href: `/shifts?weeks=16&show=worked&job=${job}`, label: "Shifts" });
  assert.deepEqual(returnTarget(`/jobs/${job}?saved=shift`), { href: `/jobs/${job}/settings`, label: "Job settings" });
  // The plus button is on these too.
  for (const [given, label] of [["/jobs", "Jobs"], [`/jobs/${job}/settings`, "Job settings"], ["/pay-periods", "Pay periods"], [`/pay-periods?job=${job}&weeks=24`, "Pay periods"], ["/pay-periods?view=report&year=2026", "Report"], [`/pay-periods/timesheet?job=${job}&start=2026-12-13&scope=job`, "Timesheet"]]) assert.deepEqual(returnTarget(given), { href: given, label });
  assert.equal(returnTarget("/pay-periods?view=report&created=1&year=x").href, "/pay-periods?view=report");
  assert.equal(returnTarget("/pay-periods/timesheet?job=x&start=soon&next=//example.com").href, "/pay-periods/timesheet");
  // No page named, as on a bookmark, is the shift log.
  for (const nothing of [undefined, null, "", ["/", "/calendar"]]) assert.deepEqual(returnTarget(nothing), { href: "/shifts", label: "Shifts" });
});

test("the way back never leaves those pages, whatever the address says", () => {
  for (const given of ["https://example.com/", "//example.com", "/\\example.com", "javascript:alert(1)", "/calendar/../admin", "/calendar@example.com", "/shifts/../admin", "/jobs/new", `/jobs/${job}/settings/x`, `/jobs/${job}x`, "/pay-periods/../admin", "/pay-periods/report/export", "/pay-periods.example.com", `/jobs/${job}/../../admin`, `//jobs/${job}`, "/admin", "/shifts.example.com?weeks=16"]) assert.equal(returnTarget(given).href, "/shifts", given);
  assert.equal(returnTarget("/calendar?view=year&date=2026-02-31&next=//example.com").href, "/calendar?view=week");
  assert.equal(returnTarget("/shifts?weeks=99999&show=all&job=x%27&next=//example.com").href, "/shifts?weeks=260");
});

test("a link to the form carries its page, and a save adds what it did", () => {
  const link = withReturn("/shifts/new?date=2026-12-25", "/calendar?view=month&date=2026-12-25");
  const params = new URL(link, "http://localhost").searchParams;
  assert.deepEqual([params.get("date"), params.get("from")], ["2026-12-25", "/calendar?view=month&date=2026-12-25"]);
  assert.equal(savedHref(params.get("from"), { saved: "shift" }), "/calendar?view=month&date=2026-12-25&saved=shift");
  assert.equal(savedHref("/", { created: "1" }), "/?created=1");
  assert.equal(savedHref(undefined, { created: "3", skipped: "1" }), "/shifts?created=3&skipped=1");
});

test("the page a save goes back to says what it did", () => {
  assert.equal(shiftSavedMessage({ saved: "shift" }), "Shift saved");
  assert.equal(shiftSavedMessage({ created: "1" }), "Shift added");
  assert.equal(shiftSavedMessage({ created: "3", skipped: "1" }), "3 shifts added. 1 skipped: they clash with an existing shift or a weekly limit.");
  assert.equal(shiftSavedMessage({ created: "1", first: "1" }), "First shift added. You're all set.");
  assert.equal(shiftSavedMessage({ created: "3", first: "1" }), "First 3 shifts added. You're all set.");
  assert.match(shiftSavedMessage({ created: "3", skipped: "1", first: "1" }), /^3 shifts added\. 1 skipped/);
  for (const nothing of [{}, { saved: "job" }, { created: "0" }, { created: "<b>" }]) assert.equal(shiftSavedMessage(nothing), "");
});

/** A queue whose sends and answers are written down in `log`. */
function deletions(send: (deletion: ShiftDeletion) => Promise<boolean>) {
  const log: string[] = [];
  const queue = createDeletionQueue((deletion) => { log.push(`send ${deletion.id}`); return send(deletion); }, (deletion, deleted) => log.push(`${deletion.id} ${deleted ? "deleted" : "kept"}`), 1000);
  return { log, queue };
}
/** Lets the answers of a mocked send arrive. */
const answers = async () => { for (let turn = 0; turn < 5; turn += 1) await Promise.resolve(); };

test("a delete waits, and Undo means it was never asked for", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { log, queue } = deletions(async () => true);
  queue.hold({ id: "a", series: false }, () => log.push("undo gone"));
  t.mock.timers.tick(999);
  assert.deepEqual([log, queue.read().get("a")], [[], "held"]);
  assert.equal(queue.undo("a"), true);
  t.mock.timers.tick(5000);
  await answers();
  assert.deepEqual([log, queue.read().size, queue.undo("a")], [[], 0, false]);

  queue.hold({ id: "a", series: false }, () => log.push("undo gone"));
  t.mock.timers.tick(1000);
  assert.equal(queue.undo("a"), false);
  await answers();
  // It stays marked, because a page read before the delete can still list it.
  assert.deepEqual([log, queue.read().get("a")], [["undo gone", "send a", "a deleted"], "sent"]);
});

test("moving on sends every waiting delete once", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { log, queue } = deletions(async () => true);
  queue.hold({ id: "a", series: false }, () => {});
  queue.hold({ id: "b", series: true }, () => {});
  queue.hold({ id: "a", series: false }, () => {});
  await queue.flush();
  t.mock.timers.tick(5000);
  await queue.flush();
  assert.deepEqual(log, ["send a", "send b", "a deleted", "b deleted"]);
});

test("a delete that failed puts the shift back, refused or offline", async () => {
  for (const send of [async () => false, async () => { throw new Error("offline"); }]) {
    const { log, queue } = deletions(send);
    let drawn = 0;
    const stop = queue.subscribe(() => { drawn += 1; });
    queue.hold({ id: "a", series: false }, () => {});
    await queue.flush();
    stop();
    assert.deepEqual([log, queue.read().size, drawn], [["send a", "a kept"], 0, 3]);
  }
});
