import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { applyPlan, type ShiftWrites, type WriteOutcome } from "./apply-plan";
import { GoogleAuthError, listEvents, listEventsForSync } from "./client";
import { syncNote } from "./sync-note";
import { readSyncWork } from "./sync-work";
import { SyncBudget, SyncBudgetExceeded, SYNC_LIMITS, calendarsToRead, pickForRun } from "./sync-budget";
import type { LinkedShift, SyncJob } from "../google-sync-plan";

const now = new Date("2026-10-01T00:00:00Z");
const range = { timeMin: now.toISOString(), timeMax: "2026-11-26T00:00:00Z" };
const job: SyncJob = { id: "job", name: "Campus desk", keyword: null, googleColor: null, calendarId: null, wholeCalendar: false, sync: true, ignored: [] };
const library: SyncJob = { ...job, id: "library", name: "Library" };
const HOUR = 60 * 60_000;
/** Hour `hour` of day `day`, counted from the run. */
const at = (day: number, hour: number) => new Date(now.getTime() + day * 24 * HOUR + hour * HOUR).toISOString();
const linked = (id: number, adopted = false): LinkedShift => ({
  id: String(id), jobId: job.id, startsAt: at(1 + Math.floor(id / 4), 1 + (id % 4) * 5), endsAt: at(1 + Math.floor(id / 4), 3 + (id % 4) * 5),
  calendarId: "primary", eventId: String(id), adopted,
});

type FakeEvent = { id: string; summary: string; from: string; to: string };
const event = (id: string, summary: string, day: number, from: number, to: number): FakeEvent => ({ id, summary, from: at(day, from), to: at(day, to) });
const asGoogle = ({ id, summary, from, to }: FakeEvent) => ({ id, summary, start: { dateTime: from }, end: { dateTime: to } });

/** Google with these calendars: pages, unknown events, and calendars or events that answer with an error. */
function google(t: TestContext, calendars: Record<string, FakeEvent[]>, { broken = {} as Record<string, number>, onRequest = () => {} } = {}) {
  const asked = { pages: [] as string[], events: [] as string[] };
  t.mock.method(globalThis, "fetch", async (input: URL) => {
    onRequest();
    const [, calendarId, eventId] = /\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(input.pathname)!.map((part) => part && decodeURIComponent(part));
    (eventId ? asked.events : asked.pages).push(eventId || calendarId);
    const status = broken[eventId || calendarId];
    if (status) return new Response(null, { status });
    const events = [...(calendars[calendarId] ?? [])].sort((a, b) => a.from.localeCompare(b.from));
    if (eventId) {
      const found = events.find((item) => item.id === eventId);
      return found ? Response.json(asGoogle(found)) : new Response(null, { status: 404 });
    }
    const inWindow = events.filter((item) => item.to > input.searchParams.get("timeMin")! && item.from < input.searchParams.get("timeMax")!);
    const from = Number(input.searchParams.get("pageToken") ?? 0), size = Number(input.searchParams.get("maxResults"));
    return Response.json({ items: inWindow.slice(from, from + size).map(asGoogle), ...(from + size < inWindow.length ? { nextPageToken: String(from + size) } : {}) });
  });
  return asked;
}

type Row = LinkedShift & { notes?: string };
/** What `remember_google_link` keeps when a shift loses its link, and clears when it has one. */
const letGo = (row?: Row): Partial<Row> => ({ calendarId: null, eventId: null, adopted: false, formerEventId: row?.eventId, made: !row?.adopted });
const LINKED: Partial<Row> = { formerEventId: null, made: false };
/** The shifts table as sync sees it: one user, no two shifts at once, one shift per event. */
function database(rows: Row[], { diesAfter = Infinity, how = "drops" as "drops" | "loses the reply" | "crashes" } = {}) {
  let writes = 0, created = 0;
  const overlaps = (row: Row) => rows.some((other) => other !== row && other.startsAt < row.endsAt && row.startsAt < other.endsAt);
  async function write(change: () => WriteOutcome): Promise<WriteOutcome> {
    writes += 1;
    if (writes <= diesAfter) return change();
    if (how === "crashes") throw new Error("the server stopped");
    if (how === "loses the reply" && writes === diesAfter + 1) change();
    return { unanswered: true };
  }
  const synced = (id: string) => {
    const row = rows.find((item) => item.id === id && item.eventId && item.startsAt > now.toISOString());
    // The real writes skip such a shift. The plan should not even try.
    if (row?.adopted) throw new Error("sync tried to change a shift the user typed");
    return row;
  };
  const patch = (row: Row | undefined, values: Partial<Row>): WriteOutcome => {
    if (!row) return { rows: 0 };
    const before = { ...row };
    Object.assign(row, values);
    if (!overlaps(row)) return { rows: 1 };
    Object.assign(row, before);
    return { refused: 'conflicting key value violates exclusion constraint "shifts_no_overlap"' };
  };
  const operations: ShiftWrites = {
    remove: (id) => write(() => { const row = synced(id); if (!row) return { rows: 0 }; rows.splice(rows.indexOf(row), 1); return { rows: 1 }; }),
    unlink: (id) => write(() => { const row = rows.find((item) => item.id === id && item.eventId); return patch(row, letGo(row)); }),
    move: ({ shiftId, ...values }) => write(() => patch(synced(shiftId), values)),
    relink: ({ shiftId, made, ...values }) => write(() => patch(made ? rows.find((row) => row.id === shiftId && !row.eventId && row.made && row.startsAt > now.toISOString()) : synced(shiftId), { ...values, ...LINKED })),
    adopt: ({ shiftId, calendarId, eventId, from, made }) => write(() => patch(rows.find((row) => row.id === shiftId && (made ? !row.eventId && row.made : from ? row.adopted && row.eventId === from : !row.eventId)), { calendarId, eventId, adopted: !made, ...LINKED })),
    create: (item) => write(() => {
      if (rows.some((row) => row.eventId === item.eventId && row.calendarId === item.calendarId)) return { refused: "duplicate key value violates unique constraint" };
      const row: Row = { id: `new-${item.eventId}-${++created}`, jobId: item.jobId, startsAt: item.startsAt, endsAt: item.endsAt, calendarId: item.calendarId, eventId: item.eventId, adopted: false };
      if (overlaps(row)) return { refused: 'violates exclusion constraint "shifts_no_overlap"' };
      rows.push(row);
      return { rows: 1 };
    }),
  };
  return { rows, operations, count: () => writes };
}

/** One whole run, `run` minutes after the first. */
async function sync(rows: Row[], { jobs = [job], selected = ["primary"], run = 0, budget = new SyncBudget(), ...failure }: { jobs?: SyncJob[]; selected?: string[]; run?: number; budget?: SyncBudget } & Parameters<typeof database>[1] = {}) {
  const time = new Date(now.getTime() + run * 60_000);
  const db = database(rows, failure);
  const work = await readSyncWork("test-token", selected, jobs, structuredClone(rows), range, "UTC", time, budget);
  const applied = await applyPlan(db.operations, budget, jobs, work, time);
  return { ...applied, unread: work.unread, more: work.more || applied.more, writes: db.count() };
}
const times = (rows: Row[]) => rows.map((row) => `${row.eventId ?? "typed"} ${row.startsAt.slice(8, 13)}-${row.endsAt.slice(8, 13)}${row.notes ? ` ${row.notes}` : ""}`).sort();
const read = (shifts: LinkedShift[] = [], jobs = [job], budget?: SyncBudget) => readSyncWork("test-token", ["primary"], jobs, shifts, range, "UTC", now, budget);

test("many events cancelled at once: each run removes what it has room to check, and other jobs still sync", async (t) => {
  const rows: Row[] = Array.from({ length: 120 }, (_, id) => linked(id));
  const asked = google(t, { primary: [event("shelving", "Library", 40, 9, 12)] });
  const left: number[] = [];
  for (let run = 0; run < 4; run++) {
    const before = asked.pages.length + asked.events.length;
    const result = await sync(rows, { jobs: [job, library], run });
    assert.ok(asked.pages.length + asked.events.length - before <= SYNC_LIMITS.requests);
    assert.equal(rows.filter((row) => row.jobId === "library").length, 1, "the other job's shift is there from the first run");
    left.push(rows.length - 1);
    assert.equal(result.more, left.at(-1) !== 0);
  }
  assert.deepEqual(left, [71, 22, 0, 0]);
});

test("an event this fetch holds but no job claims is settled without asking Google again", async (t) => {
  const rows: Row[] = Array.from({ length: 60 }, (_, id) => linked(id));
  const asked = google(t, { primary: rows.map((row) => ({ id: row.eventId!, summary: "Renamed", from: row.startsAt, to: row.endsAt })) });
  const result = await sync(rows);
  assert.deepEqual([asked.events.length, rows.length, rows.filter((row) => row.eventId).length, result.more], [0, 60, 0, false], "all kept, none following any more");
});

test("more new events than one run may write arrive over several runs, soonest first", async (t) => {
  const rows: Row[] = [];
  const events = Array.from({ length: 450 }, (_, id) => event(`e${id}`, "Campus desk", 1 + Math.floor(id / 10), (id % 10) * 2, (id % 10) * 2 + 1));
  google(t, { primary: events });
  const first = await sync(rows);
  assert.deepEqual([rows.length, first.more], [SYNC_LIMITS.writes, true]);
  assert.ok(events.slice(0, 100).every(({ id }) => rows.some((row) => row.eventId === id)));
  await sync(rows, { run: 5 });
  const last = await sync(rows, { run: 10 });
  assert.deepEqual([rows.length, last.more, last.issues.length], [450, false, 0]);
});

test("items that fail every time do not keep the ones behind them waiting", () => {
  const items = Array.from({ length: 1_000 }, (_, index) => index);
  const seen = new Set<number>();
  for (let run = 0; run < 12; run++) {
    const picked = pickForRun(items, 200, new Date(now.getTime() + run * 5 * 60_000 + run * 30_000));
    assert.equal(new Set(picked).size, 200);
    assert.deepEqual(picked.slice(0, 100), items.slice(0, 100));
    for (const item of picked) seen.add(item);
  }
  assert.ok(seen.size > 800);
  assert.deepEqual([pickForRun([1, 2], 2, now), pickForRun([1, 2], 0, now), pickForRun([1, 2, 3], 1, now)], [[1, 2], [], [1]]);
});

test("a run reads at most 25 calendars, the jobs' own before the rest, and says how many it left out", async (t) => {
  const named = Array.from({ length: 500 }, (_, id) => ({ ...job, id: String(id), calendarId: `named-${id}` }));
  const asked = google(t, {});
  assert.equal((await read([], named)).unread, 501 - SYNC_LIMITS.calendars);
  assert.equal(new Set(asked.pages).size, SYNC_LIMITS.calendars);
  assert.ok(asked.pages.length <= SYNC_LIMITS.pages);
  const picked = Array.from({ length: 25 }, (_, id) => `picked-${id}`);
  assert.deepEqual(calendarsToRead(picked, ["work"]), { ids: ["work", ...picked.slice(0, 24)], left: ["picked-24"] });
  assert.deepEqual(calendarsToRead(["a", "b"], ["work", "a"]), { ids: ["a", "b", "work"], left: [] }, "with room for all, the order in Settings stands");
});

test("allowed calendars are deduplicated and fetched with at most four requests in flight", async (t) => {
  let active = 0, peak = 0, calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++; peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active--;
    return Response.json({ items: [] });
  });
  const ids = Array.from({ length: 25 }, (_, id) => String(id));
  const result = await listEventsForSync("test-token", [...ids, ...ids], range, "UTC");
  assert.equal(calls, 25);
  assert.ok(peak <= SYNC_LIMITS.concurrency);
  assert.deepEqual(result, { events: [], failedCalendarIds: [], readUntil: {} });
});

test("calendars take turns, so one without an end leaves the others read and the checks their share", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    const id = /calendars\/([^/]+)/.exec(url.pathname)![1];
    calls.push(id);
    return Response.json({ items: [], ...(id === "0" ? { nextPageToken: "more" } : {}) });
  });
  const budget = new SyncBudget();
  const result = await listEventsForSync("test-token", Array.from({ length: 10 }, (_, id) => String(id)), range, "UTC", budget);
  assert.deepEqual(result.failedCalendarIds, ["0"]);
  assert.equal(new Set(calls).size, 10);
  assert.equal(calls.length, SYNC_LIMITS.pages);
  assert.ok(budget.requestsLeft() >= 10);
});

test("even filtered events count toward the aggregate response budget", async (t) => {
  let received = 0;
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    const size = Number(url.searchParams.get("maxResults"));
    received += size;
    return Response.json({ items: Array.from({ length: size }, () => ({ status: "cancelled" })), nextPageToken: "more" });
  });
  const result = await listEventsForSync("test-token", ["primary", "other"], range, "UTC");
  assert.deepEqual(result.failedCalendarIds, ["primary", "other"]);
  assert.ok(received <= SYNC_LIMITS.events + 250);
});

test("a calendar read only in part adds shifts, and removes them only up to where it was read", async (t) => {
  // 26 busy days of 100 events each: the 2,500 read end on day 25.
  const busy = Array.from({ length: 2_600 }, (_, id) => event(`busy${id}`, "Class", 1 + Math.floor(id / 100), 0, 1));
  const rows: Row[] = [{ ...linked(0), startsAt: at(10, 5), endsAt: at(10, 6), eventId: "gone-early" }, { ...linked(1), startsAt: at(40, 5), endsAt: at(40, 6), eventId: "gone-late" }];
  const asked = google(t, { primary: [...busy, event("desk", "Campus desk", 3, 10, 12)] });
  const result = await sync(rows);
  assert.deepEqual(times(rows).map((line) => line.split(" ")[0]), ["desk", "gone-late"]);
  assert.deepEqual([asked.events, result.unread], [["gone-early"], 1], "nothing is asked, or concluded, about the part not read");
});

test("a calendar that fails is counted, keeps its shifts, and does not stop the others", async (t) => {
  const rows: Row[] = [{ ...linked(0), calendarId: "work", eventId: "w" }];
  google(t, { primary: [event("desk", "Campus desk", 20, 9, 12)] }, { broken: { work: 404 } });
  const result = await sync(rows, { selected: ["primary", "work"] });
  assert.deepEqual([times(rows).length, result.unread, result.changed], [2, 1, 1]);
});

test("no calendar answering is a failed run, not an empty one", async (t) => {
  google(t, {}, { broken: { primary: 503, work: 429 } });
  await assert.rejects(readSyncWork("test-token", ["primary", "work"], [job], [linked(0)], range, "UTC", now), /returned 503/);
});

test("ordinary missing events delete generated shifts and detach adopted shifts; unreadable events stay and are asked again", async (t) => {
  google(t, {}, { broken: { 2: 500 } });
  const result = await read([linked(0), linked(1, true), linked(2)]);
  assert.deepEqual(result.resolved.map(({ pending, resolution }) => [pending.shiftId, resolution.action]), [["0", "delete"], ["1", "detach"]]);
  assert.equal(result.more, true);
});

test("a slow Google leaves time to save what was read", async (t) => {
  let time = 0;
  const budget = new SyncBudget(() => time);
  const rows: Row[] = [linked(0)];
  google(t, { primary: [event("desk", "Campus desk", 20, 9, 12)] }, { onRequest: () => { time = SYNC_LIMITS.readMs; } });
  const result = await sync(rows, { budget });
  assert.deepEqual([rows.length, result.more], [2, true], "the new shift is in, the missing one waits for the next run");
  time = SYNC_LIMITS.durationMs;
  assert.throws(() => budget.writeSignal(), SyncBudgetExceeded);
  assert.throws(() => budget.requestSignal(), SyncBudgetExceeded);
});

test("an authentication error still fails the whole snapshot", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));
  await assert.rejects(read(), GoogleAuthError);
});

test("back-to-back shifts that slide together all move in one run, later or earlier", async (t) => {
  for (const slide of [1, -1]) {
    const rows: Row[] = [9, 12, 15].map((hour, index) => ({ ...linked(index), startsAt: at(3, hour), endsAt: at(3, hour + 3), notes: `note${index}` }));
    google(t, { primary: [9, 12, 15].map((hour, index) => event(String(index), "Campus desk", 3, hour + slide, hour + 3 + slide)) });
    const result = await sync(rows);
    assert.deepEqual(rows.map((row) => [row.startsAt, row.endsAt, row.notes]), [9, 12, 15].map((hour, index) => [at(3, hour + slide), at(3, hour + 3 + slide), `note${index}`]));
    assert.deepEqual([result.changed, result.issues, result.more], [3, [], false]);
    t.mock.restoreAll();
  }
});

test("shifts that trade places directly are both kept and both reported", async (t) => {
  const rows: Row[] = [{ ...linked(0), startsAt: at(3, 9), endsAt: at(3, 12), notes: "keys" }, { ...linked(1), startsAt: at(3, 13), endsAt: at(3, 17) }];
  const before = structuredClone(rows);
  google(t, { primary: [event("0", "Campus desk", 3, 13, 16), event("1", "Campus desk", 3, 9, 13)] });
  const result = await sync(rows);
  assert.deepEqual(rows, before);
  assert.deepEqual([result.issues.map((issue) => issue.reason), result.writes], [["overlaps another shift", "overlaps another shift"], 2], "nothing moved, so there is no second try");
});

/** A shift typed 20 minutes shorter than its event, before sync has seen it and as an earlier run stored it. */
const typedRow = (): Row => ({ ...linked(0), startsAt: at(3, 9.25), endsAt: at(3, 11.92), calendarId: null, eventId: null, notes: "typed" });
const typedAndLinked = (): Row => ({ ...typedRow(), calendarId: "primary", eventId: "e", adopted: true });
const own = ({ id, jobId, startsAt, endsAt, notes }: Row) => ({ id, jobId, startsAt, endsAt, notes });

test("a typed shift keeps its time, job and place whatever becomes of its event, and gets no second one beside it", async (t) => {
  const cafe: SyncJob = { ...job, id: "cafe", name: "River cafe" };
  const other = "already logged at the time you typed";
  const fates: [string, { events?: FakeEvent[]; jobs?: SyncJob[]; selected?: string[]; reported?: string[]; linkedTo?: string | null }][] = [
    ["stays as it is", { events: [event("e", "Campus desk", 3, 9, 12)] }],
    ["moves two hours", { events: [event("e", "Campus desk", 3, 11, 14)], reported: [other] }],
    ["moves to another day", { events: [event("e", "Campus desk", 6, 9, 12)], reported: [other] }],
    ["gets an hour longer", { events: [event("e", "Campus desk", 3, 9, 13)], reported: [other] }],
    ["moves to yesterday", { events: [event("e", "Campus desk", -1, 9, 12)] }],
    ["moves past the weeks sync reads", { events: [event("e", "Campus desk", 3, 9, 12)].map((item) => ({ ...item, from: at(90, 9), to: at(90, 12) })) }],
    ["is cancelled", { events: [], linkedTo: null }],
    ["is cancelled and sent again", { events: [event("again", "Campus desk", 3, 9, 12)], linkedTo: "again" }],
    ["goes to another job", { events: [event("e", "River cafe", 3, 9, 12)] }],
    ["goes to another job and time", { events: [event("e", "River cafe", 3, 14, 17)], reported: [other] }],
    ["gets a name no job looks for", { events: [event("e", "Dentist", 3, 9, 12)] }],
    ["runs over a day", { events: [event("e", "Campus desk", 3, 9, 40)], reported: ["longer than 24 hours"] }],
    ["is on a calendar no longer ticked", { events: [event("e", "Campus desk", 3, 14, 17)], selected: ["work"] }],
    ["has its series stopped", { events: [event("e", "Campus desk", 3, 9, 12)], jobs: [{ ...job, ignored: ["primary:e"] }, cafe], linkedTo: null }],
  ];
  for (const [fate, { events = [], jobs = [job, cafe], selected = ["primary"], reported = [], linkedTo = "e" }] of fates) {
    const rows = [typedAndLinked()];
    const asked = google(t, { primary: events, work: [] });
    for (const run of [0, 5]) {
      const result = await sync(rows, { jobs, selected, run });
      assert.deepEqual(rows.map(own), [own(typedRow())], fate);
      assert.deepEqual([rows[0].eventId, result.issues.map((issue) => issue.reason), result.more], [linkedTo, reported, false], fate);
    }
    if (!selected.includes("primary")) assert.deepEqual(asked.events, [], "nothing to learn there");
    t.mock.restoreAll();
  }
});

test("a typed shift linked by way of a second calendar, or a calendar read only in part, does not move with its event either", async (t) => {
  const work: SyncJob = { ...job, calendarId: "work", keyword: "desk" };
  const busy = Array.from({ length: 2_600 }, (_, id) => event(`busy${id}`, "Class", 1 + Math.floor(id / 100), 0, 1));
  const both = (item: FakeEvent) => ({ primary: [item], work: [item] });
  const partly = (item: FakeEvent) => ({ primary: [...busy, item] });
  for (const [calendars, jobs] of [[both, [work]], [partly, [job]]] as const) {
    const rows = [typedRow()];
    const { eventId, adopted } = rows[0];
    assert.deepEqual([eventId, adopted], [null, false]);
    const hours: [number, number][] = [[9, 12], [11, 14], [14, 17]];
    for (const [run, [from, to]] of hours.entries()) {
      google(t, calendars(event("e", "Campus desk", 3, from, to)));
      const result = await sync(rows, { jobs: [...jobs], run: run * 5 });
      assert.deepEqual(rows.map(own), [own(typedRow())]);
      assert.deepEqual([rows[0].eventId, rows[0].adopted, result.issues.length], ["e", true, run === 0 ? 0 : 1]);
      t.mock.restoreAll();
    }
    google(t, calendars(event("other", "Class", 3, 9, 12)));
    await sync(rows, { jobs: [...jobs], run: 15 });
    assert.deepEqual([rows.map(own), rows[0].eventId, rows[0].adopted], [[own(typedRow())], null, false], "its event ended: the shift is the user's alone again");
    t.mock.restoreAll();
  }
});

test("a keyword changed and changed back does not bring the event of a typed shift in as a second one", async (t) => {
  const rows = [typedAndLinked()];
  google(t, { primary: [event("e", "Campus desk", 3, 14, 17)] });
  for (const [run, keyword] of [null, "Night", null].entries()) await sync(rows, { jobs: [{ ...job, keyword }], run: run * 5 });
  assert.deepEqual(rows.map(own), [own(typedRow())]);
});

test("sync turned off and on again, or a keyword retyped, while the event moves: no second shift, and each goes on as it was", async (t) => {
  const madeRow = (): Row => ({ ...typedAndLinked(), adopted: false, notes: "bring key" });
  const moved = event("e", "Campus desk", 5, 14, 17);
  const pauses: [string, (rows: Row[]) => Promise<unknown>][] = [
    ["sync off and on", async (rows) => { Object.assign(rows[0], letGo(rows[0])); }],
    ["another keyword and back", (rows) => sync(rows, { jobs: [{ ...job, keyword: "Night" }], run: 5 })],
  ];
  for (const [label, pause] of pauses) for (const start of [typedAndLinked, madeRow]) {
    const rows = [start()];
    google(t, { primary: [event("e", "Campus desk", 3, 9, 12)] });
    await pause(rows);
    t.mock.restoreAll();
    google(t, { primary: [moved] });
    for (const run of [10, 15]) {
      const result = await sync(rows, { run });
      const typed = start === typedAndLinked;
      const expected = typed ? own(typedRow()) : { ...own(typedRow()), startsAt: moved.from, endsAt: moved.to, notes: "bring key" };
      assert.deepEqual([rows.map(own), rows[0].eventId, rows[0].adopted], [[expected], "e", typed], label);
      assert.deepEqual(result.issues.map((issue) => issue.reason), typed ? ["already logged at the time you typed"] : [], label);
    }
    t.mock.restoreAll();
  }
  // One the user has changed meanwhile is theirs: it keeps the times they gave it.
  const rows: Row[] = [{ ...madeRow(), ...letGo(madeRow()), made: false, startsAt: at(3, 10) }];
  google(t, { primary: [moved] });
  await sync(rows);
  assert.deepEqual([rows.length, rows[0].startsAt, rows[0].adopted], [1, at(3, 10), true]);
});

test("a worked shift lets go of an event that moved ahead, which then counts as a shift of its own", async (t) => {
  const rows: Row[] = [{ ...linked(0), startsAt: at(-3, 9), endsAt: at(-3, 12), eventId: "e", notes: "worked" }];
  google(t, { primary: [event("e", "Campus desk", 4, 9, 12)] });
  await sync(rows);
  assert.deepEqual(times(rows), ["e 05T09-05T12", "typed 28T09-28T12 worked"]);
  const again = await sync(rows, { run: 5 });
  assert.deepEqual([again.changed, rows.length], [0, 2]);
  // Sync off and on after that: the new shift is found again, not the worked one.
  for (const row of rows) if (row.eventId) Object.assign(row, letGo(row));
  await sync(rows, { run: 10 });
  assert.deepEqual(times(rows), ["e 05T09-05T12", "typed 28T09-28T12 worked"]);
});

test("a shift beyond the weeks sync loads is found by its event, and moved instead of refused", async (t) => {
  const far: Row = { ...linked(0), startsAt: at(70, 9), endsAt: at(70, 12), eventId: "e", notes: "far" };
  google(t, { primary: [event("e", "Campus desk", 6, 9, 12)] });
  const result = await readSyncWork("test-token", ["primary"], [job], [], range, "UTC", now, new SyncBudget(), async (ids) => ids.includes("e") ? [far] : []);
  assert.deepEqual([result.plan.update, result.plan.create], [[{ shiftId: far.id, jobId: job.id, startsAt: at(6, 9), endsAt: at(6, 12) }], []]);
});

/** A bit of everything: gone, adopted and gone, moved, sliding, republished, typed by hand, new, worked. */
const busySchedule = (): Row[] => [
  { ...linked(0), startsAt: at(-1, 9), endsAt: at(-1, 12), eventId: "worked", notes: "worked" },
  { ...linked(1), startsAt: at(2, 9), endsAt: at(2, 12), eventId: "cancelled" },
  { ...linked(2, true), startsAt: at(3, 9), endsAt: at(3, 12), eventId: "typed-then-cancelled", notes: "typed" },
  { ...linked(3), startsAt: at(4, 9), endsAt: at(4, 12), eventId: "slide-1", notes: "first" },
  { ...linked(4), startsAt: at(4, 12), endsAt: at(4, 15), eventId: "slide-2", notes: "second" },
  { ...linked(5), startsAt: at(5, 9), endsAt: at(5, 12), eventId: "old-id", notes: "republished" },
  { ...linked(6), startsAt: at(6, 9), endsAt: at(6, 12), eventId: null, calendarId: null, notes: "by hand" },
];
const busyCalendar = [
  event("slide-1", "Campus desk", 4, 10, 13), event("slide-2", "Campus desk", 4, 13, 16), event("new-id", "Campus desk", 5, 9, 12),
  event("by-hand", "Campus desk", 6, 9, 12), event("new-1", "Campus desk", 7, 9, 12), event("new-2", "Campus desk", 2, 10, 13), event("shelving", "Library", 8, 9, 12),
];
const settled = [
  "by-hand 07T09-07T12 by hand", "new-1 08T09-08T12", "new-2 03T10-03T13", "new-id 06T09-06T12 republished", "shelving 09T09-09T12",
  "slide-1 05T10-05T13 first", "slide-2 05T13-05T16 second", "typed 04T09-04T12 typed", "worked 30T09-30T12 worked",
];

test("a full schedule settles in one run, and a second run finds nothing to do", async (t) => {
  const rows = busySchedule();
  google(t, { primary: busyCalendar });
  const result = await sync(rows, { jobs: [job, library] });
  assert.deepEqual([times(rows), result.issues, result.more], [settled, [], false]);
  const again = await sync(rows, { jobs: [job, library], run: 5 });
  assert.deepEqual([times(rows), again.changed, again.writes], [settled, 0, 0]);
});

test("a run cut off after any write loses no shift and no note, and the next one ends where a whole run does", async (t) => {
  google(t, { primary: busyCalendar });
  const whole = busySchedule();
  const { writes } = await sync(whole, { jobs: [job, library] });
  assert.ok(writes >= 9);
  for (const how of ["drops", "loses the reply", "crashes"] as const) for (let diesAfter = 0; diesAfter < writes; diesAfter++) {
    const rows = busySchedule();
    const cut = sync(rows, { jobs: [job, library], diesAfter, how });
    if (how === "crashes") await assert.rejects(cut, /the server stopped/); else assert.equal((await cut).more, true);
    const label = `${how} after ${diesAfter}`;
    assert.deepEqual(rows.flatMap((row) => row.notes ?? []).sort(), ["by hand", "first", "republished", "second", "typed", "worked"], label);
    // Every shift is where it was or where Google has it, never in between.
    const known = new Set([...times(busySchedule()), ...settled]);
    assert.ok(times(rows).every((line) => known.has(line)), `${label}: ${times(rows)}`);
    const next = await sync(rows, { jobs: [job, library], run: 5 });
    assert.deepEqual([times(rows), next.issues, next.more], [settled, [], false], label);
  }
});

test("a database that stops answering ends the run instead of using it up", async (t) => {
  google(t, { primary: Array.from({ length: 50 }, (_, id) => event(`e${id}`, "Campus desk", 1 + id, 9, 12)) });
  const result = await sync([], { diesAfter: 10 });
  assert.deepEqual([result.changed, result.writes, result.issues, result.more], [10, 13, [], true]);
});

test("a full month of events is read past the first page, and a failed further page keeps the rest", async (t) => {
  const events = Array.from({ length: 260 }, (_, id) => event(`e${id}`, "Class", 1 + Math.floor(id / 10), id % 10, (id % 10) + 1));
  const asked = google(t, { primary: events, other: [event("o", "Other", 1, 1, 2)] });
  const month = (options = {}) => listEvents("test-token", ["primary", "other"], range, "UTC", options);
  assert.equal((await month({ pageSize: 100, morePages: 5 })).length, 261);
  assert.equal(asked.pages.length, 4);
  assert.equal((await month({ pageSize: 100, morePages: 1 })).length, 201);
  assert.equal((await month({ pageSize: 100 })).length, 101, "one page each unless asked for more");
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", async (url: URL) => url.searchParams.get("pageToken") ? new Response(null, { status: 503 }) : Response.json({ items: events.slice(0, 100).map(asGoogle), nextPageToken: "2" }));
  assert.equal((await listEvents("test-token", ["primary"], range, "UTC", { pageSize: 100, morePages: 5 })).length, 100);
});

test("the line beside Sync now says up to date only when everything was read and saved", () => {
  const ok = { status: "ok", changed: 0, unread: 0, more: false };
  assert.equal(syncNote(null, "none"), null);
  assert.equal(syncNote(ok, "none"), null, "a run the page started stays quiet when all is well");
  assert.deepEqual(syncNote(ok, "ran"), { text: "Up to date", problem: false });
  assert.deepEqual(syncNote(ok, "too-soon"), { text: "Synced moments ago", problem: false });
  assert.equal(syncNote({ status: "unavailable", changed: 0 }, "ran")?.text, "Google couldn't be read");
  assert.equal(syncNote({ status: "unavailable", changed: 0 }, "too-soon")?.text, "Try again in a minute");
  assert.equal(syncNote({ ...ok, unread: 1 }, "none")?.text, "1 calendar couldn't be read");
  assert.equal(syncNote({ ...ok, unread: 3, more: true }, "ran")?.text, "3 calendars couldn't be read");
  assert.equal(syncNote({ ...ok, more: true }, "ran")?.text, "Partly synced, the rest comes next time");
  assert.equal(syncNote({ status: "failed", changed: 0 }, "ran")?.text, "Couldn't sync");
});

test("Sync now pressed while a change waits for its own run says so", () => {
  assert.deepEqual(syncNote({ status: "ok", changed: 0 }, "owed"), { text: "Your last change syncs in a moment", problem: false });
});
