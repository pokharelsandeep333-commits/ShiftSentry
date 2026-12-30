import assert from "node:assert/strict";
import test from "node:test";
import { fromZonedTime } from "date-fns-tz";
import type { PaySnapshot } from "./earnings";
import type { WorkedShift } from "./period-totals";
import { hasOlderPay, olderPay, olderPayLine, payChangeFrom } from "./planned-pay";

const ZONE = "America/Chicago";
const OLD: PaySnapshot = { hourlyRateCents: 1700, taxRateBasisPoints: 1000, deductions: [{ name: "Retirement", rateBasisPoints: 300 }] };
const NOW: PaySnapshot = { hourlyRateCents: 1850, taxRateBasisPoints: 1200, deductions: [{ name: "Retirement", rateBasisPoints: 300 }, { name: "Parking", rateBasisPoints: 100 }] };
const shift = (start: string, end: string, pay = OLD, unpaidBreakMinutes = 0): WorkedShift => ({ jobId: "media", jobName: "Multimedia", jobColor: "#000000", startsAt: fromZonedTime(start, ZONE), endsAt: fromZonedTime(end, ZONE), unpaidBreakMinutes, ...pay });

test("rate, tax and deduction rates are other pay; a deduction's name or place is not", () => {
  assert.equal(hasOlderPay(NOW, NOW), false);
  assert.equal(hasOlderPay({ ...NOW, hourlyRateCents: 1849 }, NOW), true);
  assert.equal(hasOlderPay({ ...NOW, taxRateBasisPoints: 0 }, NOW), true);
  assert.equal(hasOlderPay({ ...NOW, deductions: NOW.deductions.slice(1) }, NOW), true);
  assert.equal(hasOlderPay({ ...NOW, deductions: [{ name: "Garage", rateBasisPoints: 100 }, { name: "Pension", rateBasisPoints: 300 }] }, NOW), false);
});

test("a planned shift is priced both ways, on its local day, without its unpaid break", () => {
  // The same figures as supabase/tests/50_pay_on_planned_shifts.sql.
  assert.deepEqual(olderPay([shift("2027-01-06T09:00", "2027-01-06T13:30", OLD, 30), shift("2027-01-07T23:00", "2027-01-08T03:00"), shift("2027-01-09T09:00", "2027-01-09T13:00", NOW)], NOW, ZONE), [
    { day: "2027-01-06", hourlyRateCents: 1700, netCents: 5916, newNetCents: 6216 },
    { day: "2027-01-07", hourlyRateCents: 1700, netCents: 5916, newNetCents: 6216 },
  ]);
});

test("the change counts from the chosen day, that day included", () => {
  const list = olderPay([shift("2027-01-06T09:00", "2027-01-06T13:00"), shift("2027-01-07T09:00", "2027-01-07T13:00"), shift("2027-01-12T09:00", "2027-01-12T13:00")], NOW, ZONE);
  assert.deepEqual(payChangeFrom(list, "2027-01-07"), { count: 2, first: "2027-01-07", last: "2027-01-12", netCents: 11832, newNetCents: 12432 });
  assert.deepEqual(payChangeFrom(list, "2027-01-13"), { count: 0, first: null, last: null, netCents: 0, newNetCents: 0 });
});

test("the line names the old rate only when it is every shift's", () => {
  const at = (...rates: number[]) => rates.map((hourlyRateCents) => ({ day: "2027-01-06", hourlyRateCents, netCents: 0, newNetCents: 0 }));
  assert.equal(olderPayLine(at(1700), 1850), "1 planned shift is still at $17.00 an hour.");
  assert.equal(olderPayLine(at(1700, 1700), 1850), "2 planned shifts are still at $17.00 an hour.");
  assert.equal(olderPayLine(at(1600, 1700), 1850), "2 planned shifts still have older pay.");
  assert.equal(olderPayLine(at(1700, 1850), 1850), "2 planned shifts still have older pay.");
  assert.equal(olderPayLine(at(1850), 1850), "1 planned shift still has your old tax or deductions.");
});
