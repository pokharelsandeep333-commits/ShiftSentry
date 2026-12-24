import assert from "node:assert/strict";
import test from "node:test";
import { formValues } from "./auto-saver";
import { readJobChanges } from "./form-input";
import { jobFormValues, postedJobValues, sameFieldValue, scheduleOfValues, settingsFormValues } from "./form-values";

const job = { name: "Desk", color: "#3b82f6", hourly_rate_cents: 1850, tax_rate_basis_points: 700, weekly_limit_minutes: 1230, usual_unpaid_break_minutes: 30, pay_schedule: "none", pay_interval_weeks: null, pay_anchor_date: null, pay_month_day: null, payday_offset_days: null };

function posted(values: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
}

test("a job reads back from its form values as it was saved", () => {
  const schedules = [
    {},
    { pay_schedule: "every_n_weeks", pay_interval_weeks: 2, pay_anchor_date: "2026-10-15", payday_offset_days: 6 },
    { pay_schedule: "every_n_weeks", pay_interval_weeks: 1, pay_anchor_date: "2026-10-15" },
    { pay_schedule: "monthly_day", pay_month_day: 21, payday_offset_days: 0 },
  ];
  for (const schedule of schedules) {
    const row = { ...job, ...schedule };
    const values = jobFormValues(row);
    const { data, fieldErrors } = readJobChanges(posted(values));
    assert.deepEqual(fieldErrors, {});
    const { name, color, hourly_rate_cents, tax_rate_basis_points, weekly_limit_minutes, usual_unpaid_break_minutes, ...columns } = row;
    assert.deepEqual(data, { name, color, hourlyRateCents: hourly_rate_cents, taxRateBasisPoints: tax_rate_basis_points, weeklyLimitMinutes: weekly_limit_minutes, usualUnpaidBreakMinutes: usual_unpaid_break_minutes, schedule: columns });
    assert.deepEqual(formValues(posted(values)), values);
  }
});

test("settings show an unset name and limit as blank", () => {
  assert.deepEqual(settingsFormValues({ display_name: null, time_zone: "UTC", week_starts_on: 1, global_weekly_limit_minutes: null }), { displayName: "", timeZone: "UTC", weekStartsOn: "1", globalWeeklyLimitHours: "" });
});

test("one value in two spellings is the same, and an unreadable one is not", () => {
  const same = [["hourlyRate", "18", "18.00"], ["taxRate", "7.5", "7.50"], ["weeklyLimitHours", "20.0", "20"], ["globalWeeklyLimitHours", "", " "], ["color", "#ABCDEF", "#abcdef"], ["name", "Desk ", "Desk"]];
  for (const [name, left, right] of same) assert.equal(sameFieldValue(name, left, right), true, name);
  const different = [["hourlyRate", "18", "18.01"], ["weeklyLimitHours", "20-", "20"], ["weeklyLimitHours", "20-", ""], ["globalWeeklyLimitHours", "", "20"], ["name", "Desk", "desk"]];
  for (const [name, left, right] of different) assert.equal(sameFieldValue(name, left, right), false, `${name} ${left}`);
  assert.equal(sameFieldValue("payAnchorDate", undefined, ""), false);
});

test("a schedule reads from its inputs only once it is complete", () => {
  assert.equal(scheduleOfValues({ payFrequency: "none", payAnchorDate: "2026-10-15" }), null);
  assert.equal(scheduleOfValues({ payFrequency: "2w", payAnchorDate: "" }), null);
  assert.deepEqual(scheduleOfValues({ payFrequency: "2w", payAnchorDate: "2026-10-15", paydayOffsetDays: " 7 " }), { kind: "every_n_weeks", intervalWeeks: 2, anchorDate: "2026-10-15", paydayOffsetDays: 7 });
  assert.deepEqual(scheduleOfValues({ payFrequency: "monthly", payMonthDay: "15", paydayOffsetDays: "32" }), { kind: "monthly_day", monthDay: 15, paydayOffsetDays: null });
});

test("a job posts only the pay inputs its schedule uses, and all of them are accepted", () => {
  const values = { ...jobFormValues(job), payAnchorDate: "2026-10-15", payMonthDay: "21", paydayOffsetDays: "6" };
  const payOf = (payFrequency: string) => {
    const sent = postedJobValues({ ...values, payFrequency });
    assert.deepEqual(readJobChanges(posted(sent)).fieldErrors, {}, payFrequency);
    return Object.keys(sent).filter((name) => name.startsWith("pay")).sort();
  };
  assert.deepEqual(payOf("none"), ["payFrequency"]);
  assert.deepEqual(payOf("2w"), ["payAnchorDate", "payFrequency", "paydayOffsetDays"]);
  assert.deepEqual(payOf("monthly"), ["payFrequency", "payMonthDay", "paydayOffsetDays"]);
});
