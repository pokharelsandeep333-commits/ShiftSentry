import assert from "node:assert/strict";
import { test } from "node:test";
import { allocateShiftMinutes, exactInstant, localReading, localToInstant, percentage, startOfLocalDay, weekEndFor, weekStartFor } from "@/lib/time";

const CHICAGO = "America/Chicago";

function totalMinutes(startsAt: Date, endsAt: Date) {
  return Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000);
}

test("a shift inside one local day produces a single allocation", () => {
  const startsAt = new Date("2026-06-15T14:00:00Z"); // 09:00 CDT
  const endsAt = new Date("2026-06-15T22:00:00Z"); // 17:00 CDT
  assert.deepEqual(allocateShiftMinutes({ startsAt, endsAt, unpaidBreakMinutes: 0 }, CHICAGO), [{ date: "2026-06-15", minutes: 480 }]);
});

test("an overnight shift splits at local midnight", () => {
  const startsAt = new Date("2026-06-16T03:00:00Z"); // 22:00 CDT on the 15th
  const endsAt = new Date("2026-06-16T11:00:00Z"); // 06:00 CDT on the 16th
  assert.deepEqual(allocateShiftMinutes({ startsAt, endsAt, unpaidBreakMinutes: 0 }, CHICAGO), [
    { date: "2026-06-15", minutes: 120 },
    { date: "2026-06-16", minutes: 360 },
  ]);
});

// 2026-03-08 is the US spring-forward date: 02:00 local becomes 03:00, so a
// 22:00-06:00 shift is seven real hours, not eight. Allocation must report the
// hours actually worked, or the shift bills an hour nobody was there for and
// spends an hour of weekly cap that was never used.
test("a shift across spring forward loses the skipped hour", () => {
  const startsAt = new Date("2026-03-08T04:00:00Z"); // 22:00 CST on the 7th
  const endsAt = new Date("2026-03-08T11:00:00Z"); // 06:00 CDT on the 8th
  const allocations = allocateShiftMinutes({ startsAt, endsAt, unpaidBreakMinutes: 0 }, CHICAGO);
  assert.deepEqual(allocations, [
    { date: "2026-03-07", minutes: 120 },
    { date: "2026-03-08", minutes: 300 },
  ]);
  assert.equal(allocations.reduce((sum, a) => sum + a.minutes, 0), totalMinutes(startsAt, endsAt));
});

// 2026-11-01 is the fall-back date: 02:00 local happens twice, so the same
// wall-clock span is nine real hours.
test("a shift across fall back gains the repeated hour", () => {
  const startsAt = new Date("2026-11-01T03:00:00Z"); // 22:00 CDT on Oct 31
  const endsAt = new Date("2026-11-01T12:00:00Z"); // 06:00 CST on Nov 1
  const allocations = allocateShiftMinutes({ startsAt, endsAt, unpaidBreakMinutes: 0 }, CHICAGO);
  assert.deepEqual(allocations, [
    { date: "2026-10-31", minutes: 120 },
    { date: "2026-11-01", minutes: 420 },
  ]);
  assert.equal(allocations.reduce((sum, a) => sum + a.minutes, 0), totalMinutes(startsAt, endsAt));
});

test("allocation preserves the exact duration of a multi-day shift", () => {
  const startsAt = new Date("2026-06-15T20:00:00Z");
  const endsAt = new Date("2026-06-17T05:30:00Z");
  const allocations = allocateShiftMinutes({ startsAt, endsAt, unpaidBreakMinutes: 0 }, CHICAGO);
  assert.equal(allocations.reduce((sum, a) => sum + a.minutes, 0), totalMinutes(startsAt, endsAt));
  assert.deepEqual(allocations.map((a) => a.date), ["2026-06-15", "2026-06-16", "2026-06-17"]);
});

test("weekStartFor honours the profile's first day of the week", () => {
  const thursday = new Date("2026-06-18T15:00:00Z"); // 10:00 CDT Thursday
  // Sunday-start weeks begin on the 14th; Monday-start weeks on the 15th.
  assert.equal(weekStartFor(thursday, CHICAGO, 0).toISOString(), "2026-06-14T05:00:00.000Z");
  assert.equal(weekStartFor(thursday, CHICAGO, 1).toISOString(), "2026-06-15T05:00:00.000Z");
});

test("weekStartFor resolves to local midnight, not UTC midnight", () => {
  const winter = new Date("2026-01-15T15:00:00Z"); // 09:00 CST Thursday
  // 2026-01-11 00:00 CST is 06:00 UTC -- an hour later than the summer offset.
  assert.equal(weekStartFor(winter, CHICAGO, 0).toISOString(), "2026-01-11T06:00:00.000Z");
});

test("an instant just before local midnight belongs to the outgoing week", () => {
  const lateSaturday = new Date("2026-06-14T04:59:00Z"); // 23:59 CDT Saturday the 13th
  assert.equal(weekStartFor(lateSaturday, CHICAGO, 0).toISOString(), "2026-06-07T05:00:00.000Z");
  const earlySunday = new Date("2026-06-14T05:01:00Z"); // 00:01 CDT Sunday the 14th
  assert.equal(weekStartFor(earlySunday, CHICAGO, 0).toISOString(), "2026-06-14T05:00:00.000Z");
});

// weekEndFor bounds the dashboard's "this week" query and decides which shifts
// count as upcoming. It must land on the next week's local midnight even when
// the week contains a DST transition, where seven local days are not 168 hours.
test("weekEndFor lands on the next local midnight across spring forward", () => {
  const inDstWeek = new Date("2026-03-11T15:00:00Z"); // Wednesday of the spring-forward week
  const start = weekStartFor(inDstWeek, CHICAGO, 0);
  assert.equal(start.toISOString(), "2026-03-08T06:00:00.000Z");
  assert.equal(weekEndFor(inDstWeek, CHICAGO, 0).toISOString(), "2026-03-15T05:00:00.000Z");
});

test("weekEndFor lands on the next local midnight across fall back", () => {
  const inDstWeek = new Date("2026-10-28T15:00:00Z"); // Wednesday of the fall-back week
  const start = weekStartFor(inDstWeek, CHICAGO, 0);
  assert.equal(start.toISOString(), "2026-10-25T05:00:00.000Z");
  assert.equal(weekEndFor(inDstWeek, CHICAGO, 0).toISOString(), "2026-11-01T05:00:00.000Z");
});

test("weekEndFor is the start of the following week", () => {
  const anyDay = new Date("2026-06-18T15:00:00Z");
  const nextWeek = new Date("2026-06-25T15:00:00Z");
  assert.equal(weekEndFor(anyDay, CHICAGO, 0).getTime(), weekStartFor(nextWeek, CHICAGO, 0).getTime());
});

test("percentage rounds and treats a missing limit as zero", () => {
  assert.equal(percentage(600, 1200), 50);
  assert.equal(percentage(719, 1200), 60);
  assert.equal(percentage(600, null), 0);
  assert.equal(percentage(1199, 1200), 99); // a minute left is not the limit
  assert.equal(percentage(1200, 1200), 100);
  assert.equal(percentage(1201, 1200), 100);
  assert.equal(percentage(1240, 1200), 103);
});
test("week boundaries match PostgreSQL when midnight is skipped or repeated", () => {
  const zone = "America/Havana";
  assert.equal(weekStartFor(new Date("2026-03-08T15:00:00Z"), zone, 0).toISOString(), "2026-03-08T05:00:00.000Z");
  assert.equal(weekEndFor(new Date("2026-10-31T15:00:00Z"), zone, 0).toISOString(), "2026-11-01T05:00:00.000Z");
});

// ---- typed times on the two nights the clocks change ------------------------------

test("a time the clocks skip moves forward with them, never back", () => {
  const becomes = (value: string, zone: string) => localReading(localToInstant(value, zone), zone).slice(11);
  assert.equal(becomes("2027-03-14T02:00", CHICAGO), "03:00");
  assert.equal(becomes("2027-03-14T02:59", CHICAGO), "03:59");
  assert.equal(becomes("2027-03-14T02:30", "America/Los_Angeles"), "03:30");
  assert.equal(becomes("2027-03-28T01:30", "Europe/London"), "02:30");
  assert.equal(becomes("2026-10-04T02:15", "Australia/Lord_Howe"), "02:45"); // its clocks move half an hour
  assert.equal(becomes("2026-09-06T00:00", "America/Santiago"), "01:00"); // midnight itself is skipped
  // Either side of the hour, and in a zone with no clock change, nothing moves.
  for (const [value, zone] of [["2027-03-14T01:59", CHICAGO], ["2027-03-14T03:00", CHICAGO], ["2027-03-14T02:30", "America/Phoenix"], ["2027-03-14T02:30", "Asia/Kathmandu"]]) assert.equal(becomes(value, zone), value.slice(11), `${value} ${zone}`);
});

test("8 PM to 2 AM is six hours on the night the clocks go forward", () => {
  const [startsAt, endsAt] = ["2027-03-13T20:00", "2027-03-14T02:00"].map((value) => localToInstant(value, CHICAGO));
  assert.equal(totalMinutes(startsAt, endsAt), 360);
  assert.equal(endsAt.toISOString(), "2027-03-14T08:00:00.000Z");
});

test("a time that comes twice means the first one, in every zone", () => {
  assert.equal(localToInstant("2027-11-07T01:30", CHICAGO).toISOString(), "2027-11-07T06:30:00.000Z");
  assert.equal(localToInstant("2027-10-31T01:30", "Europe/London").toISOString(), "2027-10-31T00:30:00.000Z");
  assert.equal(localToInstant("2027-04-04T02:30", "Australia/Sydney").toISOString(), "2027-04-03T15:30:00.000Z");
});

test("the instant a time was read from is kept while it still reads the same, and only then", () => {
  const second = "2027-11-07T07:30:00.000Z"; // 1:30 AM CST, an hour after the first 1:30
  assert.equal(exactInstant(new Date(second), CHICAGO), second);
  assert.equal(localToInstant("2027-11-07T01:30", CHICAGO, second).toISOString(), second);
  assert.equal(localToInstant("2027-11-07T01:45", CHICAGO, second).toISOString(), "2027-11-07T06:45:00.000Z");
  assert.equal(localToInstant("2027-11-14T01:30", CHICAGO, second).toISOString(), "2027-11-14T07:30:00.000Z");
  for (const junk of ["", "nonsense", "2030-01-01T00:00:00Z"]) assert.equal(localToInstant("2027-11-07T01:30", CHICAGO, junk).toISOString(), "2027-11-07T06:30:00.000Z");
  // Nearly every time needs nothing beside it: the first 1:30, and any ordinary one.
  for (const plain of ["2027-11-07T06:30:00Z", "2027-11-07T08:00:00Z", "2027-03-14T08:00:00Z", "2026-06-15T14:00:00Z"]) assert.equal(exactInstant(new Date(plain), CHICAGO), undefined, plain);
});

test("typed times come out the same wherever the code runs", () => {
  const cases = [["2027-03-14T02:30", CHICAGO], ["2027-11-07T01:30", CHICAGO], ["2027-10-31T01:30", "Europe/London"], ["2027-03-28T01:30", "Europe/London"], ["2026-09-06T00:00", "America/Santiago"]] as const;
  const home = process.env.TZ;
  const seen = ["UTC", CHICAGO, "Asia/Tokyo", "Europe/London", "Pacific/Auckland"].map((zone) => {
    process.env.TZ = zone;
    return cases.map(([value, timeZone]) => localToInstant(value, timeZone).toISOString()).join();
  });
  if (home === undefined) delete process.env.TZ; else process.env.TZ = home;
  assert.equal(new Set(seen).size, 1);
});

test("a day split counts every minute on the date the clock showed, where midnight is skipped or repeated too", () => {
  // Chile and Egypt skip midnight in spring, Lebanon and Cuba too; the Azores and Cuba repeat it in autumn.
  const nights = [["America/Santiago", "2026-09-06"], ["Africa/Cairo", "2026-04-24"], ["Asia/Beirut", "2026-03-29"], ["America/Havana", "2026-03-08"], ["America/Havana", "2025-11-02"], ["Atlantic/Azores", "2026-10-25"], ["Atlantic/Azores", "2026-03-29"], ["America/Santiago", "2026-04-05"], [CHICAGO, "2027-03-14"], [CHICAGO, "2027-11-07"]] as const;
  for (const [zone, day] of nights) {
    const startsAt = new Date(localToInstant(`${day}T12:00`, zone).getTime() - 17 * 3_600_000);
    const endsAt = new Date(startsAt.getTime() + 13 * 3_600_000);
    const expected = new Map<string, number>();
    for (let at = startsAt.getTime(); at < endsAt.getTime(); at += 60_000) {
      const date = localReading(new Date(at), zone).slice(0, 10);
      expected.set(date, (expected.get(date) ?? 0) + 1);
    }
    assert.equal(expected.size, 2, `${zone} ${day} runs overnight`);
    assert.deepEqual(allocateShiftMinutes({ startsAt, endsAt, unpaidBreakMinutes: 0 }, zone), Array.from(expected, ([date, minutes]) => ({ date, minutes })), `${zone} ${day}`);
  }
  assert.equal(localReading(startOfLocalDay("2026-09-06", "America/Santiago"), "America/Santiago"), "2026-09-06T01:00");
});
