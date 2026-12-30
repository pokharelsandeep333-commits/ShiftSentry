import assert from "node:assert/strict";
import test from "node:test";
import { fromZonedTime } from "date-fns-tz";
import { buildEarningsReport } from "./earnings-report";
import { bucketWorkedShiftsByMonth, type WorkedShift } from "./period-totals";
import { MAX_DOTS, STORY_MINUTES, buildYearStory, finishedYear, storyOnOffer } from "./year-story";

const ZONE = "America/Chicago";
const at = (local: string) => fromZonedTime(local, ZONE);
const NOW = at("2026-12-30T12:00:00");
const NONE = { shifts: 0, minutes: 0 };

function shift(start: string, end: string, overrides: Partial<WorkedShift> = {}): WorkedShift {
  return { jobId: "desk", jobName: "Help desk", jobColor: "#6d5ce7", startsAt: at(start), endsAt: at(end), unpaidBreakMinutes: 0, hourlyRateCents: 1_537, taxRateBasisPoints: 1_250, deductions: [{ name: "Union", rateBasisPoints: 175 }], ...overrides };
}
const CAFE = { jobId: "cafe", jobName: "Cafe", jobColor: "#16a34a", hourlyRateCents: 3_000 };

const SHIFTS = [
  shift("2025-12-31T21:00:00", "2026-01-01T03:00:00"),
  shift("2026-03-10T17:00:00", "2026-03-10T21:13:00", CAFE),
  shift("2026-06-01T09:00:00", "2026-06-01T17:30:00", { unpaidBreakMinutes: 30 }),
  shift("2026-06-03T09:00:00", "2026-06-03T13:00:00"),
  shift("2026-06-05T20:00:00", "2026-06-06T02:00:00", CAFE),
  // Under way at noon on the 30th, and one still to come.
  shift("2026-12-30T10:00:00", "2026-12-30T18:00:00"),
  shift("2026-12-31T10:00:00", "2026-12-31T18:00:00"),
];
const story = (shifts = SHIFTS, year = 2026, before = NONE) => buildYearStory({ year, shifts, before, now: NOW, timeZone: ZONE, weekStartsOn: 0 });

test("the totals are the earnings report's own, to the cent", () => {
  const told = story()!;
  const report = buildEarningsReport({ year: 2026, shifts: SHIFTS, now: NOW, timeZone: ZONE });
  assert.equal(told.minutes, report.total.minutes);
  assert.deepEqual(told.earnings, { grossCents: report.total.earnings.grossCents, netCents: report.total.earnings.netCents });
  assert.equal(told.jobs.reduce((total, job) => total + job.minutes, 0), told.minutes);
  assert.equal(told.jobs.reduce((total, job) => total + job.netCents, 0), told.earnings.netCents);
  assert.equal(Object.values(told.days).reduce((total, day) => total + day.minutes, 0), told.minutes);
});

test("a shift over New Year gives each year its own hours, and counts once, where it started", () => {
  const night = [SHIFTS[0]];
  const after = story(night)!;
  const before = story(night, 2025)!;
  assert.deepEqual([before.minutes, before.shifts, after.minutes, after.shifts], [180, 1, 180, 0]);
  assert.equal(before.longest?.minutes, 360);
  assert.equal(after.longest, null);
  assert.equal(before.soFar, false);
  assert.equal(after.soFar, true);
});

test("only worked time counts: a shift under way up to now, one to come not at all", () => {
  const told = story(SHIFTS.slice(5))!;
  assert.equal(told.minutes, 120);
  assert.equal(told.shifts, 1);
  assert.equal(told.longest, null);
  assert.equal(story([SHIFTS[6]]), null);
  assert.equal(story([]), null);
});

test("the biggest week goes by paid hours and lists its seven days from the week's first", () => {
  const { week, month, longest, jobs, weekday } = story()!;
  assert.equal(week?.start, "2026-05-31");
  assert.equal(week?.minutes, 480 + 240 + 360);
  assert.deepEqual(week?.days.map((day) => day.minutes), [0, 480, 0, 240, 0, 240, 120]);
  assert.deepEqual(month, { key: "2026-06", minutes: 1080 });
  assert.deepEqual(longest && [longest.minutes, longest.job], [480, 0]);
  assert.deepEqual(jobs.map((job) => job.name), ["Help desk", "Cafe"]);
  assert.equal(weekday, 3);
});

test("the top job goes by hours, not by pay", () => {
  const told = story([shift("2026-02-02T09:00:00", "2026-02-02T19:00:00", { hourlyRateCents: 100 }), shift("2026-02-03T09:00:00", "2026-02-03T14:00:00", CAFE)])!;
  assert.equal(told.jobs[0].name, "Help desk");
});

test("there is a dot an hour, each job's within one of its hours", () => {
  const told = story()!;
  assert.equal(told.dots.length, Math.round(told.minutes / 60));
  told.jobs.forEach((job, index) => assert.ok(Math.abs(told.dots.filter((dot) => dot === index).length - job.minutes / 60) <= 1, job.name));
  assert.equal(told.dotHours, 1);
});

test("a very full year has fewer dots, each worth more", () => {
  const full = Array.from({ length: 360 }, (_, day) => {
    const start = new Date(at("2026-01-02T06:00:00").getTime() + day * 86_400_000);
    return shift("2026-01-01T00:00:00", "2026-01-01T00:00:00", { startsAt: start, endsAt: new Date(start.getTime() + 12 * 3_600_000) });
  });
  const told = story(full)!;
  assert.equal(told.dotHours, 2);
  assert.ok(told.dots.length <= MAX_DOTS && told.dots.length > MAX_DOTS / 2);
});

test("milestones count on from the years before, and a night over New Year is counted once", () => {
  // 9 shifts and 97 hours were finished before 2026; three more hours were worked before midnight.
  const { milestones } = story(SHIFTS, 2026, { shifts: 9, minutes: 97 * 60 + 180 })!;
  assert.deepEqual(milestones.map(({ id }) => id), ["shifts:10", "hours:100"]);
  assert.equal(milestones[0].reachedAt, at("2026-01-01T03:00:00").toISOString());
});

test("the Overview offers a story around New Year, when there is one to tell", () => {
  const months = (minutes: number) => bucketWorkedShiftsByMonth([shift("2026-05-04T08:00:00", "2026-05-04T08:00:00", { endsAt: new Date(at("2026-05-04T08:00:00").getTime() + minutes * 60_000) })], NOW, ZONE);
  const enough = months(STORY_MINUTES);
  assert.equal(storyOnOffer(enough, NOW, ZONE), 2026);
  assert.equal(storyOnOffer(enough, at("2026-12-14T23:00:00"), ZONE), null);
  assert.equal(storyOnOffer(enough, at("2026-12-15T00:00:00"), ZONE), 2026);
  assert.equal(storyOnOffer(enough, at("2027-01-31T23:00:00"), ZONE), 2026);
  assert.equal(storyOnOffer(enough, at("2027-02-01T00:00:00"), ZONE), null);
  assert.equal(storyOnOffer(months(STORY_MINUTES - 1), NOW, ZONE), null);
  assert.equal(storyOnOffer([], NOW, ZONE), null);
});

test("a year is finished from its last midnight in the viewer's zone, and news through January", () => {
  assert.equal(finishedYear(at("2026-12-31T23:59:59"), ZONE), null);
  assert.equal(finishedYear(at("2027-01-01T00:00:00"), ZONE), 2026);
  // Already the new year in Kathmandu, not yet in Chicago.
  assert.equal(finishedYear(at("2026-12-31T13:00:00"), "Asia/Kathmandu"), 2026);
  assert.equal(finishedYear(at("2027-01-31T23:59:59"), ZONE), 2026);
  assert.equal(finishedYear(at("2027-02-01T00:00:00"), ZONE), null);
});
