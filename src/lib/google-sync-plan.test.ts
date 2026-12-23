import assert from "node:assert/strict";
import test from "node:test";
import type { CalendarEvent } from "./calendar-clash";
import { isIgnored, jobForEvent, planShiftSync, resolveMissing, seriesIdOf, withEventIgnored, withSeriesIgnored, workForUnchangedJobs, type LinkedShift, type SyncJob } from "./google-sync-plan";

const now = new Date("2026-09-28T12:00:00.000Z");
const job = (extra: Partial<SyncJob> = {}): SyncJob => ({ id: "campus", name: "Campus desk", keyword: null, googleColor: null, calendarId: null, wholeCalendar: false, sync: true, ignored: [], usualUnpaidBreakMinutes: 0, ...extra });
const event = (id: string, title: string, startsAt: string, endsAt: string, extra: Partial<CalendarEvent> = {}): CalendarEvent => ({ id, calendarId: "primary", title, startsAt, endsAt, allDay: false, free: false, declined: false, ...extra });
const shift = (id: string, startsAt: string, endsAt: string, extra: Partial<LinkedShift> = {}): LinkedShift => ({ id, jobId: "campus", startsAt, endsAt, calendarId: null, eventId: null, adopted: false, ...extra });
const plan = (input: Partial<Parameters<typeof planShiftSync>[0]>) => planShiftSync({ events: [], jobs: [job()], shifts: [], selectedCalendarIds: ["primary"], failedCalendarIds: [], now, ...input });
const future = { startsAt: "2026-10-01T14:00:00.000Z", endsAt: "2026-10-01T18:00:00.000Z" };
const linked = (id: string, eventId: string, extra: Partial<LinkedShift> = {}) => shift(id, future.startsAt, future.endsAt, { calendarId: "primary", eventId, ...extra });

test("a new event for a synced job becomes a shift", () => {
  const result = plan({ events: [event("e1", "Campus desk", future.startsAt, future.endsAt)] });
  assert.deepEqual(result.create, [{ jobId: "campus", ...future, unpaidBreakMinutes: 0, calendarId: "primary", eventId: "e1" }]);
  assert.deepEqual([result.adopt, result.update, result.relink, result.verify, result.issues], [[], [], [], [], []]);
});

test("a shift already typed in by hand is adopted, not duplicated -- and only by its own job", () => {
  const typed = shift("manual", "2026-10-01T14:10:00.000Z", "2026-10-01T18:00:00.000Z");
  const result = plan({ events: [event("e1", "Campus desk", future.startsAt, future.endsAt)], shifts: [typed] });
  assert.deepEqual(result.adopt, [{ shiftId: "manual", calendarId: "primary", eventId: "e1", jobId: "campus", startsAt: typed.startsAt, endsAt: typed.endsAt }]);
  assert.equal(result.create.length, 0);
  const otherJob = plan({ events: [event("e1", "Campus desk", future.startsAt, future.endsAt)], shifts: [{ ...typed, jobId: "cafe" }] });
  assert.deepEqual([otherJob.adopt.length, otherJob.create.length], [0, 1]);
});

test("an upcoming synced shift follows its event, including a change of job", () => {
  const moved = event("e1", "River café", "2026-10-01T15:00:00.000Z", "2026-10-01T19:00:00.000Z");
  const result = plan({ jobs: [job(), job({ id: "cafe", name: "River café" })], events: [moved], shifts: [linked("s1", "e1")] });
  assert.deepEqual(result.update, [{ shiftId: "s1", jobId: "cafe", startsAt: moved.startsAt, endsAt: moved.endsAt }]);
});

test("a synced shift that has started is never touched, whether its event moved or vanished", () => {
  const started = shift("s2", "2026-09-28T10:00:00.000Z", "2026-09-28T15:00:00.000Z", { calendarId: "primary", eventId: "e2" });
  const moved = plan({ events: [event("e2", "Campus desk", "2026-09-28T11:00:00.000Z", "2026-09-28T16:00:00.000Z")], shifts: [started] });
  const vanished = plan({ shifts: [started] });
  assert.deepEqual([moved.update, moved.verify, vanished.verify], [[], [], []]);
});

test("an upcoming synced shift missing from this fetch is checked with Google, never removed on sight", () => {
  assert.deepEqual(plan({ shifts: [linked("s1", "gone")] }).verify, [{ shiftId: "s1", calendarId: "primary", eventId: "gone", jobId: "campus", adopted: false, startsAt: future.startsAt, endsAt: future.endsAt }]);
  assert.deepEqual(plan({ shifts: [linked("s1", "gone")], failedCalendarIds: ["primary"] }).verify, []);
});

test("a republished event re-links to the shift of the one it replaced, keeping the shift", () => {
  const result = plan({ events: [event("new-id", "Campus desk", future.startsAt, future.endsAt)], shifts: [linked("s1", "old-id")] });
  assert.deepEqual(result.relink, [{ shiftId: "s1", calendarId: "primary", eventId: "new-id", jobId: "campus", startsAt: future.startsAt, endsAt: future.endsAt }]);
  assert.deepEqual([result.create, result.verify], [[], []]);
});

test("an event the user deleted here stays deleted, whichever calendar copy it arrives on", () => {
  assert.equal(plan({ jobs: [job({ ignored: ["work:e1"] })], events: [event("e1", "Campus desk", future.startsAt, future.endsAt)] }).create.length, 0);
  const ignoredTwin = plan({ jobs: [job({ ignored: ["primary:e1"] })], events: [event("e1", "Campus desk", future.startsAt, future.endsAt)], shifts: [shift("manual", future.startsAt, future.endsAt)] });
  assert.equal(ignoredTwin.adopt.length, 0);
});

test("an event longer than 24 hours is reported, not created", () => {
  const result = plan({ events: [event("long", "Campus desk", "2026-10-01T00:00:00.000Z", "2026-10-02T01:00:00.000Z")] });
  assert.equal(result.create.length, 0);
  assert.deepEqual(result.issues, [{ jobName: "Campus desk", startsAt: "2026-10-01T00:00:00.000Z", endsAt: "2026-10-02T01:00:00.000Z", reason: "longer than 24 hours" }]);
});

test("keywords match whole words, longest wins, a calendar restriction holds", () => {
  const ta = [job({ id: "ta", name: "TA" })];
  assert.equal(jobForEvent(event("a", "Statistics lecture", future.startsAt, future.endsAt), ta, ["primary"]), null);
  assert.equal(jobForEvent(event("b", "Italian 101", future.startsAt, future.endsAt), ta, ["primary"]), null);
  assert.equal(jobForEvent(event("c", "TA shift (CS 101)", future.startsAt, future.endsAt), ta, ["primary"])?.id, "ta");
  assert.equal(jobForEvent(event("d", "A", future.startsAt, future.endsAt), [job({ keyword: "A" })], ["primary"]), null, "one-letter keywords never match");
  const jobs = [job({ id: "shift", name: "Any", keyword: "Shift" }), job({ id: "campus", keyword: "Campus" })];
  assert.equal(jobForEvent(event("e", "Shift - Campus", future.startsAt, future.endsAt), jobs, ["primary"])?.id, "campus");
  const workOnly = [job({ calendarId: "work", keyword: "Campus" })];
  assert.equal(jobForEvent(event("f", "Campus", future.startsAt, future.endsAt), workOnly, ["primary", "work"]), null);
  assert.equal(jobForEvent(event("g", "Campus", future.startsAt, future.endsAt, { calendarId: "work" }), workOnly, ["primary"])?.id, "campus");
  assert.equal(plan({ jobs: [job({ sync: false })], events: [event("h", "Campus desk", future.startsAt, future.endsAt)] }).create.length, 0);
});

test("a job that takes its whole calendar claims every timed event there, whatever the title", () => {
  const sling = job({ id: "stream", name: "Multimedia Streaming Technician", calendarId: "sling", wholeCalendar: true });
  const game = (id: string, extra: Partial<CalendarEvent> = {}) => event(id, "Basketball - Women - DSU", future.startsAt, future.endsAt, { calendarId: "sling", ...extra });
  assert.equal(jobForEvent(game("a"), [sling], ["primary", "sling"])?.id, "stream");
  assert.equal(jobForEvent(game("b", { calendarId: "primary" }), [sling], ["primary", "sling"]), null, "only its own calendar");
  assert.equal(jobForEvent(game("c", { allDay: true }), [sling], ["sling"]), null, "all-day events are never shifts");
  assert.equal(jobForEvent(game("d", { declined: true }), [sling], ["sling"]), null);
  assert.equal(jobForEvent(game("e"), [{ ...sling, calendarId: null }], ["sling"]), null, "the claim needs a named calendar");
  assert.equal(jobForEvent(game("f"), [{ ...sling, wholeCalendar: false }], ["sling"]), null, "without it the keyword rule still applies");
  // A keyword claim beats the whole-calendar one, so one feed can still be split by keyword.
  const football = job({ id: "football", name: "Football crew", keyword: "Football", calendarId: "sling" });
  assert.equal(jobForEvent(event("g", "Football - DSU", future.startsAt, future.endsAt, { calendarId: "sling" }), [sling, football], ["sling"])?.id, "football");
  assert.equal(jobForEvent(game("h"), [sling, football], ["sling"])?.id, "stream");
  assert.deepEqual(plan({ jobs: [sling], events: [game("i")] }).create, [{ jobId: "stream", ...future, unpaidBreakMinutes: 0, calendarId: "sling", eventId: "i" }]);
});

test("a shift from a whole calendar is detached, not deleted, once the job stops taking that calendar", () => {
  const sling = job({ id: "stream", name: "Streaming", calendarId: "sling", wholeCalendar: true });
  const pending = { shiftId: "s1", calendarId: "sling", eventId: "e1", jobId: "stream", adopted: false, ...future };
  const still = event("e1", "Basketball - Men - DSU", future.startsAt, future.endsAt, { calendarId: "sling" });
  assert.deepEqual(resolveMissing(pending, still, [sling], ["sling"]), { action: "keep" });
  assert.deepEqual(resolveMissing(pending, still, [{ ...sling, wholeCalendar: false }], ["sling"]), { action: "detach" });
});

test("an invite on two calendars is read from the copy on the job's own calendar", () => {
  const onPrimary = event("inv", "Campus desk", future.startsAt, future.endsAt);
  const onWork = { ...onPrimary, calendarId: "work" };
  const result = plan({ jobs: [job({ calendarId: "work" })], selectedCalendarIds: ["primary"], events: [onPrimary, onWork] });
  assert.deepEqual(result.create.map((item) => item.calendarId), ["work"]);
});

test("a linked shift whose job no longer syncs is left alone by the planner", () => {
  assert.deepEqual(plan({ jobs: [job({ sync: false })], shifts: [linked("s1", "gone")] }).verify, []);
});

test("resolving a missing event: gone deletes (or unlinks a hand-typed shift), alive follows or unlinks", () => {
  const pending = { shiftId: "s1", calendarId: "primary", eventId: "e1", jobId: "campus", adopted: false, startsAt: future.startsAt, endsAt: future.endsAt };
  const jobs = [job()];
  assert.deepEqual(resolveMissing(pending, "gone", jobs, ["primary"]), { action: "delete" });
  assert.deepEqual(resolveMissing({ ...pending, adopted: true }, "gone", jobs, ["primary"]), { action: "detach" });
  const later = event("e1", "Campus desk", "2026-12-01T14:00:00.000Z", "2026-12-01T18:00:00.000Z");
  assert.deepEqual(resolveMissing(pending, later, jobs, ["primary"]), { action: "update", jobId: "campus", startsAt: later.startsAt, endsAt: later.endsAt });
  assert.deepEqual(resolveMissing(pending, { ...later, title: "Dentist" }, jobs, ["primary"]), { action: "detach" });
  assert.deepEqual(resolveMissing(pending, later, jobs, []), { action: "detach" }, "calendar unticked: keep the shift, stop following");
  assert.deepEqual(resolveMissing(pending, { ...later, declined: true }, jobs, ["primary"]), { action: "delete" });
});

test("a repeating event's series comes from Google's recurringEventId, or from the occurrence id", () => {
  assert.equal(seriesIdOf({ id: "4r399mprtqdv7u9f499bnapsbs_20261210T140000Z" }), "4r399mprtqdv7u9f499bnapsbs");
  assert.equal(seriesIdOf({ id: "allday_20261210" }), "allday");
  assert.equal(seriesIdOf({ id: "p37mdf9lstt47kicqq6o1p5034" }), null);
  assert.equal(seriesIdOf({ id: "odd_name_here" }), null);
  assert.equal(seriesIdOf({ id: "renamed-instance", seriesId: "base" }), "base");
});

test("stopping a series ignores every occurrence, on any calendar copy, and nothing else", () => {
  const stopped = job({ ignored: withSeriesIgnored([], "work@group.calendar.google.com", "weekly") });
  const occurrence = (date: string, calendarId = "work@group.calendar.google.com") => event(`weekly_${date}T140000Z`, "Campus desk", future.startsAt, future.endsAt, { calendarId });
  assert.equal(isIgnored(stopped, occurrence("20261215")), true);
  assert.equal(isIgnored(stopped, occurrence("20261217", "primary")), true);
  assert.equal(isIgnored(stopped, { id: "moved-occurrence", seriesId: "weekly" }), true);
  assert.equal(isIgnored(stopped, { id: "weekly" }), false, "a one-off event that happens to share the id is not an occurrence");
  assert.equal(isIgnored(stopped, { id: "weeklyish_20261215T140000Z" }), false);
  const result = plan({
    jobs: [stopped],
    events: [occurrence("20261215", "primary"), occurrence("20261217", "primary"), event("one-off", "Campus desk", "2026-10-02T14:00:00.000Z", "2026-10-02T18:00:00.000Z")],
  });
  assert.deepEqual(result.create.map((item) => item.eventId), ["one-off"]);
});

test("ignoring one occurrence still ignores only that one", () => {
  const skipped = job({ ignored: withEventIgnored([], "primary", "weekly_20261215T140000Z") });
  assert.equal(isIgnored(skipped, { id: "weekly_20261215T140000Z" }), true);
  assert.equal(isIgnored(skipped, { id: "weekly_20261217T140000Z" }), false);
});

test("a series key replaces that series' single-occurrence keys and keeps the rest", () => {
  const before = ["primary:weekly_20261208T140000Z", "primary:weekly_20261210T140000Z", "primary:other_20261210T140000Z", "primary:p37mdf9lstt47kicqq6o1p5034", "primary:series:older"];
  assert.deepEqual(withSeriesIgnored(before, "primary", "weekly"), ["primary:other_20261210T140000Z", "primary:p37mdf9lstt47kicqq6o1p5034", "primary:series:older", "primary:series:weekly"]);
  assert.deepEqual(withSeriesIgnored(["primary:series:weekly"], "primary", "weekly"), ["primary:series:weekly"]);
  const full = Array.from({ length: 600 }, (_, index) => `primary:event${index}`);
  const capped = withSeriesIgnored(full, "primary", "weekly");
  assert.equal(capped.length, 500);
  assert.equal(capped.at(-1), "primary:series:weekly");
});

test("a linked shift whose series was stopped is removed when Google still has the event", () => {
  const jobs = [job({ ignored: ["primary:series:weekly"] })];
  const pending = { shiftId: "s1", calendarId: "primary", eventId: "weekly_20261001T140000Z", jobId: "campus", adopted: false, ...future };
  const alive = event("weekly_20261001T140000Z", "Campus desk", future.startsAt, future.endsAt, { seriesId: "weekly" });
  assert.deepEqual(resolveMissing(pending, alive, jobs, ["primary"]), { action: "delete" });
  assert.deepEqual(resolveMissing({ ...pending, adopted: true }, alive, jobs, ["primary"]), { action: "detach" });
});

test("an invite the user has not accepted makes no shift and links no typed one, until they accept it", () => {
  const invite = event("inv", "Campus desk", future.startsAt, future.endsAt, { unaccepted: true });
  const typed = shift("manual", future.startsAt, future.endsAt);
  const empty = { release: [], create: [], adopt: [], relink: [], update: [], verify: [], issues: [] };
  assert.deepEqual(plan({ events: [invite] }), empty);
  assert.deepEqual(plan({ events: [invite], shifts: [typed] }), empty);
  assert.deepEqual(plan({ events: [{ ...invite, endsAt: "2026-10-03T14:00:00.000Z" }] }).issues, [], "nor is it reported");
  const accepted = { ...invite, unaccepted: undefined };
  assert.equal(plan({ events: [accepted] }).create.length, 1);
});

test("a shift that already follows an unanswered invite is kept, moved with it, and survives the invite being sent again", () => {
  const later = { startsAt: "2026-10-01T15:00:00.000Z", endsAt: "2026-10-01T19:00:00.000Z" };
  const same = plan({ events: [event("inv", "Campus desk", future.startsAt, future.endsAt, { unaccepted: true })], shifts: [linked("s1", "inv")] });
  assert.deepEqual([same.update, same.verify], [[], []]);
  const moved = plan({ events: [event("inv", "Campus desk", later.startsAt, later.endsAt, { unaccepted: true })], shifts: [linked("s1", "inv")] });
  assert.deepEqual(moved.update, [{ shiftId: "s1", jobId: "campus", ...later }]);
  const resent = plan({ events: [event("again", "Campus desk", future.startsAt, future.endsAt, { unaccepted: true })], shifts: [linked("s1", "inv")] });
  assert.deepEqual([resent.relink.map((item) => [item.shiftId, item.eventId]), resent.verify], [[["s1", "again"]], []]);
  const pending = { shiftId: "s1", calendarId: "primary", eventId: "inv", jobId: "campus", adopted: false, ...future };
  assert.deepEqual(resolveMissing(pending, event("inv", "Campus desk", future.startsAt, future.endsAt, { unaccepted: true }), [job()], ["primary"]), { action: "keep" });
});

test("an invite on two calendars counts once, by the copy a job claims, whichever was read first", () => {
  const work = job({ id: "work", name: "Work app", calendarId: "work", wholeCalendar: true });
  const mine = event("inv", "Front desk", future.startsAt, future.endsAt);
  const theirs = { ...mine, calendarId: "work" };
  for (const events of [[mine, theirs], [theirs, mine]]) {
    assert.deepEqual(plan({ jobs: [work], events, selectedCalendarIds: ["primary", "work"] }).create, [{ jobId: "work", ...future, unpaidBreakMinutes: 0, calendarId: "work", eventId: "inv" }]);
    // The unanswered copy is the user's own; the work calendar's needs no answer from them.
    assert.equal(plan({ jobs: [work], events: events.map((copy) => copy.calendarId === "primary" ? { ...copy, unaccepted: true as const } : copy) }).create.length, 1);
    // Said no on their own calendar: no shift, though the work calendar still lists it.
    assert.equal(plan({ jobs: [work], events: events.map((copy) => copy.calendarId === "primary" ? { ...copy, declined: true } : copy) }).create.length, 0);
  }
});

test("a declined invite removes the shift that follows that copy, and leaves one that follows another copy", () => {
  const declined = event("inv", "Campus desk", future.startsAt, future.endsAt, { declined: true });
  const onWork = { ...declined, calendarId: "work", declined: false };
  const both = { events: [declined, onWork], selectedCalendarIds: ["primary", "work"] };
  const own = plan({ ...both, shifts: [linked("s1", "inv")] });
  assert.deepEqual(own.verify.map((item) => item.event && resolveMissing(item, item.event, [job()], ["primary", "work"])), [{ action: "delete" }]);
  const other = plan({ ...both, shifts: [linked("s1", "inv", { calendarId: "work" })] });
  assert.deepEqual([other.verify, other.update, other.create], [[], [], []]);
});

test("two jobs with the same keyword never swap a shift, and a new one goes to the same job every time", () => {
  const cheap = job({ id: "a", name: "Tutor" });
  const dear = job({ id: "b", name: "Tutor" });
  const events = [event("e1", "Tutor", future.startsAt, future.endsAt)];
  for (const jobs of [[cheap, dear], [dear, cheap]]) {
    for (const jobId of ["a", "b"]) {
      assert.deepEqual(plan({ jobs, events, shifts: [linked("s1", "e1", { jobId })] }).update, [], `stays with ${jobId}`);
      const pending = { shiftId: "s1", calendarId: "primary", eventId: "e1", jobId, adopted: false, ...future };
      assert.deepEqual(resolveMissing(pending, events[0], jobs, ["primary"]), { action: "keep" });
    }
    assert.equal(plan({ jobs, events }).create[0].jobId, "a");
  }
  const better = job({ id: "c", name: "Evening tutor" });
  assert.equal(plan({ jobs: [cheap, better], events: [event("e1", "Evening tutor", future.startsAt, future.endsAt)], shifts: [linked("s1", "e1", { jobId: "a" })] }).update[0]?.jobId, "c", "a better match still moves it");
});

test("in a calendar read only in part, a missing event counts only before the point it was read to", () => {
  const shifts = [linked("early", "gone-1"), shift("late", "2026-11-01T14:00:00.000Z", "2026-11-01T18:00:00.000Z", { calendarId: "primary", eventId: "gone-2" })];
  const upTo = (readUntil?: Record<string, string>) => plan({ shifts, failedCalendarIds: ["primary"], readUntil }).verify.map((item) => item.shiftId);
  assert.deepEqual(upTo(), []);
  assert.deepEqual(upTo({ primary: "2026-10-15T00:00:00.000Z" }), ["early"]);
  assert.deepEqual(upTo({ primary: future.startsAt }), [], "events starting at that very moment may be on the next page");
});

test("work for a job that changed while Google was read is dropped, the rest goes ahead", () => {
  const campus = job(), cafe = job({ id: "cafe", name: "River café" });
  const work = {
    plan: plan({ jobs: [campus, cafe], events: [event("e1", "Campus desk", future.startsAt, future.endsAt), event("e2", "River café", "2026-10-02T14:00:00.000Z", "2026-10-02T18:00:00.000Z")] }),
    resolved: ["campus", "cafe"].map((jobId) => ({ pending: { shiftId: jobId, calendarId: "primary", eventId: jobId, jobId, adopted: false, ...future }, resolution: { action: "delete" as const } })),
  };
  const kept = (current: SyncJob[]) => { const left = workForUnchangedJobs(work, [campus, cafe], current); return [left.plan.create.map((item) => item.jobId), left.resolved.map((item) => item.pending.shiftId), left.dropped]; };
  assert.deepEqual(kept([cafe, campus]), [["campus", "cafe"], ["campus", "cafe"], false]);
  for (const changed of [{ sync: false }, { keyword: "Desk" }, { calendarId: "work" }, { ignored: ["primary:e1"] }]) assert.deepEqual(kept([{ ...campus, ...changed }, cafe]), [["cafe"], ["cafe"], true], JSON.stringify(changed));
  assert.deepEqual(kept([cafe]), [["cafe"], ["cafe"], true], "archived or deleted meanwhile");
});

test("an event moved on after its shift was worked becomes a new shift, and the worked one only lets go of it", () => {
  const worked = (extra: Partial<LinkedShift> = {}) => shift("s1", "2026-09-26T14:00:00.000Z", "2026-09-26T18:00:00.000Z", { calendarId: "primary", eventId: "e1", ...extra });
  const moved = event("e1", "Campus desk", future.startsAt, future.endsAt);
  for (const adopted of [false, true]) {
    const result = plan({ events: [moved], shifts: [worked({ adopted })] });
    assert.deepEqual([result.release, result.create], [[{ shiftId: "s1", jobId: "campus" }], [{ jobId: "campus", ...future, unpaidBreakMinutes: 0, calendarId: "primary", eventId: "e1" }]]);
    assert.deepEqual([result.update, result.adopt, result.verify, result.issues], [[], [], [], []]);
  }
  // Let go of already, by this run or an earlier one: still a new shift, not the worked one again.
  const released = plan({ events: [moved], shifts: [worked({ calendarId: null, eventId: null, formerEventId: "e1", made: true })] });
  assert.deepEqual([released.create.length, released.adopt.length, released.relink.length], [1, 0, 0]);
  // Corrected in the past, or stretched while under way: the worked shift stands.
  for (const [startsAt, endsAt] of [["2026-09-26T15:00:00.000Z", "2026-09-26T19:00:00.000Z"], ["2026-09-27T14:00:00.000Z", "2026-09-27T18:00:00.000Z"]]) {
    const past = plan({ events: [event("e1", "Campus desk", startsAt, endsAt)], shifts: [worked()] });
    assert.deepEqual([past.release, past.create, past.update], [[], [], []]);
  }
  const underWay = shift("now", "2026-09-28T10:00:00.000Z", "2026-09-28T16:00:00.000Z", { calendarId: "primary", eventId: "e2" });
  const later = plan({ events: [event("e2", "Campus desk", "2026-09-28T13:00:00.000Z", "2026-09-28T17:00:00.000Z")], shifts: [underWay] });
  assert.deepEqual([later.release, later.create], [[], []]);
  assert.deepEqual(plan({ events: [{ ...moved, unaccepted: true }], shifts: [worked()] }).release, [], "not before the new time is accepted");
});

test("an event a typed shift of its job already covers is neither added nor reported", () => {
  const covered = (startsAt: string, endsAt: string, extra: Partial<LinkedShift> = {}) => {
    const result = plan({ jobs: [job(), job({ id: "cafe", name: "River café" })], events: [event("e1", "Campus desk", future.startsAt, future.endsAt)], shifts: [shift("typed", startsAt, endsAt, extra)] });
    return [result.create.length, result.adopt.length, result.issues.length];
  };
  assert.deepEqual(covered("2026-10-01T14:25:00.000Z", future.endsAt), [0, 0, 0], "typed at the times really worked");
  assert.deepEqual(covered("2026-10-01T13:00:00.000Z", "2026-10-01T22:00:00.000Z"), [0, 0, 0], "typed as one long shift");
  assert.deepEqual(covered("2026-10-01T10:00:00.000Z", "2026-10-01T14:30:00.000Z"), [1, 0, 0], "a morning that runs into it is another shift");
  assert.deepEqual(covered("2026-10-01T14:25:00.000Z", future.endsAt, { jobId: "cafe" }), [1, 0, 0], "so is another job's");
});

test("a repeating event moved to another hour keeps its shifts, and the weeks deleted here stay deleted", () => {
  const zone = "America/Chicago";
  // 5 PM in Chicago is 22:00Z the same day; 7:30 PM is already the next day there.
  const before = "weekly_20261001T220000Z", after = "weekly_20261002T003000Z";
  const moved = event(after, "Campus desk", "2026-10-02T00:30:00.000Z", "2026-10-02T03:00:00.000Z", { seriesId: "weekly" });
  const old = (extra: Partial<LinkedShift> = {}) => shift("s1", "2026-10-01T22:00:00.000Z", "2026-10-02T00:30:00.000Z", { calendarId: "primary", eventId: before, ...extra });
  const result = plan({ events: [moved], shifts: [old()], timeZone: zone });
  assert.deepEqual(result.relink, [{ shiftId: "s1", calendarId: "primary", eventId: after, jobId: "campus", startsAt: moved.startsAt, endsAt: moved.endsAt }]);
  assert.deepEqual([result.create, result.verify], [[], []]);

  const typed = plan({ events: [moved], shifts: [old({ adopted: true })], timeZone: zone });
  assert.deepEqual([typed.adopt.map((item) => [item.from, item.eventId, item.startsAt]), typed.create.length], [[[before, after, "2026-10-01T22:00:00.000Z"]], 0]);
  assert.deepEqual(typed.issues.map((issue) => issue.reason), ["already logged at the time you typed"]);

  const deleted = job({ ignored: withEventIgnored([], "primary", before) });
  assert.equal(plan({ jobs: [deleted], events: [moved], timeZone: zone }).create.length, 0);
  assert.equal(plan({ jobs: [deleted], events: [moved] }).create.length, 1, "the day is the user's, not UTC's");
  assert.equal(plan({ jobs: [deleted], events: [{ ...moved, id: "weekly_20261009T003000Z" }], timeZone: zone }).create.length, 1, "other weeks are not affected");
  // Twice a day: the occurrence deleted here is still in Google, so the evening one is its own.
  const morning = event(before, "Campus desk", "2026-10-01T22:00:00.000Z", "2026-10-02T00:30:00.000Z", { seriesId: "weekly" });
  assert.deepEqual(plan({ jobs: [deleted], events: [morning, moved], timeZone: zone }).create.map((item) => item.eventId), [after]);
  assert.equal(plan({ events: [morning, moved], shifts: [old()], timeZone: zone }).create.length, 1);
});
