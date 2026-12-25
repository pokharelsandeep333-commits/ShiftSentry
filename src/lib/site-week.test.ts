import assert from "node:assert/strict";
import test from "node:test";
import { calculateEarnings } from "./earnings";
import { clockTime, dollars, duration, netCents, PAY_CLIMB, PAY_CLIMB_CENTS, refusal, SATURDAY, SITE_JOBS, SITE_SHIFTS, WEEK_LIMIT_HOURS, weekNumbers } from "./site-week";
import { EXAMPLE_WEEK, jobMinutes, tryShift } from "./welcome-week";

const worked = SITE_SHIFTS.map(({ from, to }) => to - from);

test("the new landing plays the same example week as the current one", () => {
  assert.equal(WEEK_LIMIT_HOURS * 60, EXAMPLE_WEEK.limitMinutes);
  SITE_JOBS.forEach((job, index) => {
    const example = EXAMPLE_WEEK.jobs[index];
    assert.equal(job.name, example.name);
    assert.equal(job.limitHours === null ? null : job.limitHours * 60, example.limitMinutes);
    assert.equal(job.plannedHours * 60, jobMinutes(EXAMPLE_WEEK, example.id));
    assert.equal(job.netCentsPerHour, calculateEarnings(60, { hourlyRateCents: example.hourlyRateCents, taxRateBasisPoints: example.taxRateBasisPoints, deductions: [] }).netCents);
  });
  assert.deepEqual(SITE_SHIFTS.map(({ from, to, job }) => ({ jobId: EXAMPLE_WEEK.jobs[job].id, minutes: (to - from) * 60, day: clockTime(from, true).slice(0, 3) })), EXAMPLE_WEEK.shifts.map(({ jobId, minutes, day }) => ({ jobId, minutes, day })));
});

test("sixteen hours is the warning, twenty is full, and only past a limit is refused", () => {
  const friday = weekNumbers(worked, null);
  assert.deepEqual([friday.hours, friday.percent, friday.tone, dollars(friday.cents), friday.shifts], [16, 80, "warn", "$169.40", 4]);
  assert.equal(refusal(friday), null);

  const asked = weekNumbers(worked, SATURDAY);
  assert.equal(refusal(asked), "This shift puts that week at 21h, over your 20h weekly limit.");
  const fits = weekNumbers(worked, { ...SATURDAY, to: SATURDAY.to - 1 });
  assert.equal(refusal(fits), null);
  assert.equal(fits.tone, "bad", "a full week shows red, as in the app, and is still saved");
  assert.equal(fits.cents, PAY_CLIMB_CENTS);

  const desk = weekNumbers(worked, { from: 130, to: 132, job: 0 });
  assert.equal(refusal(desk), "This shift puts Campus desk at 13h that week, over its 12h limit.");

  for (const job of [0, 1] as const) for (let quarters = 1; quarters <= 40; quarters++) {
    const minutes = quarters * 15;
    const here = refusal(weekNumbers(worked, { from: 130, to: 130 + quarters / 4, job })) !== null;
    assert.equal(here, tryShift(EXAMPLE_WEEK, { jobId: EXAMPLE_WEEK.jobs[job].id, minutes }).status === "refused", `${job} ${minutes}`);
  }
});

test("the pay chart climbs by each shift's take-home", () => {
  const height = (cents: number) => 94 - cents / PAY_CLIMB_CENTS * 80;
  let sum = 0;
  const levels = [...new Set(PAY_CLIMB.map(([, y]) => y))].slice(1);
  [...SITE_SHIFTS, { from: 130, to: 134, job: 1 as const }].forEach(({ from, to, job }, index) => {
    sum += netCents(to - from, job);
    assert.ok(Math.abs(levels[index] - height(sum)) < 0.01, `step ${index}: ${levels[index]} for ${height(sum)}`);
  });
  assert.equal(sum, PAY_CLIMB_CENTS);
});

test("hours and times read as the app writes them", () => {
  assert.equal(duration(4), "4h");
  assert.equal(duration(4.25), "4h 15m");
  assert.equal(duration(0.5), "30m");
  assert.equal(duration(0), "0h");
  assert.equal(clockTime(0), "12:00 AM");
  assert.equal(clockTime(130.75, true), "Sat 10:45 AM");
  assert.equal(clockTime(24, false), "12:00 AM");
});
