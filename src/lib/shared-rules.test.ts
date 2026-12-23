import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { calculateEarnings } from "./earnings";
import { checkOccurrences } from "./limit-check";
import { refusalOf, type Refusal } from "./refusal";

type Span = [job: string, startsAt: string, endsAt: string];
type Case = {
  name: string;
  timeZone: string;
  weekStartsOn: number;
  limit?: number;
  breaks?: [startDate: string, endDate: string, minutes: number][];
  jobs: Record<string, { rate: number; tax: number; deductions: number[]; limit?: number }>;
  saved: Span[];
  edits?: number;
  shift: Span;
  refused?: Refusal;
  pay?: [gross: number, tax: number, deductions: number, net: number];
};

/** The cases the triggers are held to, read from the database's own suite. */
const suite = readFileSync(new URL("../../supabase/tests/46_shared_rules.sql", import.meta.url), "utf8");
const cases = JSON.parse(suite.split("$cases$")[1]) as Case[];
const codes = JSON.parse(suite.split("$codes$")[1]) as Record<Refusal, string>;

/** The rule `limit-check.ts` would refuse the shift under, told apart in the database's order. */
function refusal({ timeZone, weekStartsOn, limit, breaks, jobs, saved, edits, shift: [job, startsAt, endsAt] }: Case): Refusal | undefined {
  const [check] = checkOccurrences({
    occurrences: [{ startsAt: new Date(startsAt), endsAt: new Date(endsAt) }],
    jobId: job,
    existing: saved.map(([jobId, start, end], index) => ({ id: String(index), jobId, startsAt: new Date(start), endsAt: new Date(end) })),
    excludeId: edits === undefined ? null : String(edits),
    timeZone,
    weekStartsOn,
    globalLimit: limit ?? null,
    jobLimit: jobs[job].limit ?? null,
    breakPeriods: (breaks ?? []).map(([start_date, end_date, weekly_limit_minutes]) => ({ id: start_date, start_date, end_date, weekly_limit_minutes, label: null })),
  });
  if (check.badSpan) return "bad-span";
  if (check.over) return `${check.over}-limit`;
  if (!check.overlap) return undefined;
  const same = check.overlap.jobId === job && Number(check.overlap.startsAt) === Date.parse(startsAt) && Number(check.overlap.endsAt) === Date.parse(endsAt);
  return same ? "duplicate" : "overlap";
}

test("the app and the database refuse the same shifts under the same rule", () => {
  assert.ok(cases.length >= 50);
  for (const item of cases) assert.equal(refusal(item), item.refused, item.name);
});

test("the app and the database pay the same, to the cent", () => {
  const paid = cases.filter((item) => item.pay);
  assert.ok(paid.length >= 20);
  for (const { name, jobs, shift: [job, startsAt, endsAt], pay } of paid) {
    const { rate, tax, deductions } = jobs[job];
    const earnings = calculateEarnings((Date.parse(endsAt) - Date.parse(startsAt)) / 60_000, { hourlyRateCents: rate, taxRateBasisPoints: tax, deductions: deductions.map((rateBasisPoints) => ({ name: "Deduction", rateBasisPoints })) });
    assert.deepEqual([earnings.grossCents, earnings.taxCents, earnings.deductionCents, earnings.netCents], pay, name);
  }
});

test("the app knows every rule by the code the database gives it, whatever the words", () => {
  for (const [rule, code] of Object.entries(codes)) assert.equal(refusalOf({ code, message: "reworded" }), rule);
});
