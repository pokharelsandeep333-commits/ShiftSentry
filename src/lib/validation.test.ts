import assert from "node:assert/strict";
import test from "node:test";
import { breakPeriodSchema, deductionSchema, jobGoogleSettingsSchema, jobSchema, profileSettingsSchema, payScheduleFormSchema, resourceIdSchema, shiftSchema, timerStartedAtSchema } from "./validation";
import { fileIssues, readDeductionForm, readJobChanges, readJobForm, readSettingsChanges } from "./form-input";
import { readWeeklyLimit } from "./weekly-limit";

test("rejects malformed and injection-shaped resource identifiers", () => {
  assert.equal(resourceIdSchema.safeParse("not-a-uuid").success, false);
  assert.equal(resourceIdSchema.safeParse("' OR 1=1 --").success, false);
  assert.equal(resourceIdSchema.safeParse("00000000-0000-0000-0000-000000000000").success, true);
});

test("rejects shifts whose end is not after the start", () => {
  const result = shiftSchema.safeParse({
    jobId: "00000000-0000-0000-0000-000000000000",
    startsAt: new Date("2026-08-25T15:00:00Z"),
    endsAt: new Date("2026-08-25T14:00:00Z"),
    unpaidBreakMinutes: 0,
    notes: "",
  });

  assert.equal(result.success, false);
  if (!result.success) assert.equal(result.error.issues[0]?.message, "End time must be after start time.");
});

test("a shift note is as long as the box says, line breaks included", () => {
  const save = (notes: unknown) => shiftSchema.safeParse({ jobId: "00000000-0000-0000-0000-000000000000", startsAt: new Date("2026-08-25T14:00:00Z"), endsAt: new Date("2026-08-25T15:00:00Z"), unpaidBreakMinutes: 0, notes });
  // 500 characters in the textarea, posted with each of its 9 line breaks as two.
  const note = `${"x".repeat(49)}\n`.repeat(9) + "x".repeat(50);
  assert.equal(note.length, 500);
  assert.equal(save(note.replaceAll("\n", "\r\n")).data?.notes, note);
  assert.equal(save("  covered for Priya\r\n").data?.notes, "covered for Priya");
  assert.deepEqual([save("").data?.notes, save(undefined).success, save(undefined).data?.notes], ["", true, undefined]);
  assert.deepEqual(save("x".repeat(501)).error?.issues.map((issue) => issue.message), ["Keep the note to 500 characters or fewer."]);
});

test("job Google settings: keyword trimmed and optional, calendar optional, sync is a checkbox", () => {
  const parsed = jobGoogleSettingsSchema.parse({ jobId: "5b7e0d52-6a4e-4b8e-9d1a-2f3c4d5e6f70", keyword: "  Campus  ", calendarId: "", sync: "on" });
  assert.deepEqual(parsed, { jobId: "5b7e0d52-6a4e-4b8e-9d1a-2f3c4d5e6f70", keyword: "Campus", googleColor: null, calendarId: null, wholeCalendar: false, sync: true });
  const blank = jobGoogleSettingsSchema.parse({ jobId: "5b7e0d52-6a4e-4b8e-9d1a-2f3c4d5e6f70", keyword: "   ", calendarId: "work@group.calendar.google.com", sync: null });
  assert.deepEqual([blank.keyword, blank.calendarId, blank.sync], [null, "work@group.calendar.google.com", false]);
  assert.equal(jobGoogleSettingsSchema.safeParse({ jobId: "5b7e0d52-6a4e-4b8e-9d1a-2f3c4d5e6f70", keyword: "k".repeat(201), calendarId: "", sync: null }).success, false);
  assert.equal(jobGoogleSettingsSchema.safeParse({ jobId: "not-a-uuid", keyword: "", calendarId: "", sync: null }).success, false);
});

test("job Google settings: keywords are a tidy comma-separated list of 2 characters or more each", () => {
  const id = "5b7e0d52-6a4e-4b8e-9d1a-2f3c4d5e6f70";
  const keyword = (value: string) => jobGoogleSettingsSchema.safeParse({ jobId: id, keyword: value, calendarId: "", sync: null });
  assert.equal(keyword(" [Teams] ,ITS,, Help desk , ").data?.keyword, "[Teams], ITS, Help desk");
  assert.equal(keyword(" , ,").data?.keyword, null, "only commas means the job name");
  assert.deepEqual(keyword("ITS, X").error?.issues.map((issue) => [issue.path[0], issue.message]), [["keyword", "Each keyword needs at least 2 characters."]]);
  assert.equal(keyword(Array.from({ length: 11 }, (_, i) => `k${i}`).join(",")).success, false, "at most 10 keywords");
  assert.equal(keyword(Array.from({ length: 10 }, (_, i) => `k${i}`).join(",")).success, true);
});

test("job Google settings: the event colour is one of Google's eleven ids, or none", () => {
  const id = "5b7e0d52-6a4e-4b8e-9d1a-2f3c4d5e6f70";
  const color = (value: unknown) => jobGoogleSettingsSchema.safeParse({ jobId: id, keyword: "", googleColor: value, calendarId: "", sync: null });
  assert.equal(color("10").data?.googleColor, 10);
  assert.equal(color("").data?.googleColor, null);
  assert.equal(color(null).data?.googleColor, null);
  for (const bad of ["0", "12", "1.5", "basil"]) assert.deepEqual(color(bad).error?.issues.map((issue) => issue.path[0]), ["googleColor"], bad);
});

test("job Google settings: taking a whole calendar needs one named calendar, never the primary", () => {
  const id = "5b7e0d52-6a4e-4b8e-9d1a-2f3c4d5e6f70";
  const whole = jobGoogleSettingsSchema.parse({ jobId: id, keyword: "", calendarId: "sling@import.calendar.google.com", wholeCalendar: "on", sync: "on" });
  assert.deepEqual([whole.calendarId, whole.wholeCalendar, whole.keyword], ["sling@import.calendar.google.com", true, null]);
  for (const calendarId of ["", "primary"]) {
    const refused = jobGoogleSettingsSchema.safeParse({ jobId: id, keyword: "", calendarId, wholeCalendar: "on", sync: null });
    assert.equal(refused.success, false);
    assert.deepEqual(refused.error?.issues.map((issue) => issue.path[0]), ["wholeCalendar"]);
  }
});

test("pay schedule form: maps each frequency onto exactly the columns its shape allows", () => {
  assert.deepEqual(payScheduleFormSchema.parse({ frequency: "2w", anchorDate: "2026-10-15", monthDay: "21", paydayOffsetDays: "6" }), {
    pay_schedule: "every_n_weeks", pay_interval_weeks: 2, pay_anchor_date: "2026-10-15", pay_month_day: null, payday_offset_days: 6,
  });
  assert.deepEqual(payScheduleFormSchema.parse({ frequency: "monthly", anchorDate: "2026-10-15", monthDay: "21", paydayOffsetDays: "" }), {
    pay_schedule: "monthly_day", pay_interval_weeks: null, pay_anchor_date: null, pay_month_day: 21, payday_offset_days: null,
  });
  // No schedule clears everything, the payday included.
  assert.deepEqual(payScheduleFormSchema.parse({ frequency: "none", anchorDate: "2026-10-15", monthDay: "21", paydayOffsetDays: "6" }), {
    pay_schedule: "none", pay_interval_weeks: null, pay_anchor_date: null, pay_month_day: null, payday_offset_days: null,
  });
});

test("pay schedule form: refuses what the database would", () => {
  const issue = (input: Record<string, unknown>) => {
    const result = payScheduleFormSchema.safeParse(input);
    return result.success ? null : result.error.issues[0]?.path[0];
  };
  assert.equal(issue({ frequency: "2w", anchorDate: "", monthDay: null, paydayOffsetDays: null }), "anchorDate");
  assert.equal(issue({ frequency: "2w", anchorDate: "2026-02-30", monthDay: null, paydayOffsetDays: null }), "anchorDate");
  assert.equal(issue({ frequency: "1w", anchorDate: "1999-12-31", monthDay: null, paydayOffsetDays: null }), "anchorDate");
  assert.equal(issue({ frequency: "monthly", anchorDate: null, monthDay: "", paydayOffsetDays: null }), "monthDay");
  assert.equal(issue({ frequency: "monthly", anchorDate: null, monthDay: "32", paydayOffsetDays: null }), "monthDay");
  assert.equal(issue({ frequency: "monthly", anchorDate: null, monthDay: "21", paydayOffsetDays: "32" }), "paydayOffsetDays");
  assert.equal(issue({ frequency: "monthly", anchorDate: null, monthDay: "21", paydayOffsetDays: "2.5" }), "paydayOffsetDays");
  assert.equal(issue({ frequency: "5w", anchorDate: "2026-10-15", monthDay: null, paydayOffsetDays: null }), "frequency");
});

test("a running timer's start is accepted only as the timestamp PostgREST returns", () => {
  // Kept verbatim (microseconds and all) so the action can match it back with eq().
  assert.equal(timerStartedAtSchema.safeParse("2026-11-17T22:37:12.123456+00:00").success, true);
  assert.equal(timerStartedAtSchema.safeParse("2026-11-17T22:37:12Z").success, true);
  assert.equal(timerStartedAtSchema.safeParse("2026-11-17").success, false);
  assert.equal(timerStartedAtSchema.safeParse("2026-11-17T22:37:12+00:00,started_at.gt.2000").success, false);
  assert.equal(timerStartedAtSchema.safeParse("2026-13-45T99:99:99Z").success, false);
  assert.equal(timerStartedAtSchema.safeParse(null).success, false);
});

// Form readers (src/lib/form-input.ts): each message lands under the input that caused it.

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const validJob = { name: "Campus desk", color: "#6d5ce7", hourlyRate: "18.50", taxRate: "7", weeklyLimitHours: "", payFrequency: "none" };

test("job form: a valid form reads into values and pay schedule columns", () => {
  const read = readJobForm(form({ ...validJob, weeklyLimitHours: "20" }));
  assert.equal(read.ok, true);
  if (!read.ok) return;
  assert.deepEqual({ ...read.data, schedule: read.data.schedule.pay_schedule }, { name: "Campus desk", color: "#6d5ce7", weeklyLimitMinutes: 1200, hourlyRateCents: 1850, taxRateBasisPoints: 700, usualUnpaidBreakMinutes: 0, schedule: "none" });
  const blank = readJobForm(form(validJob));
  assert.equal(blank.ok && blank.data.weeklyLimitMinutes, null);
});

test("job form: every bad field gets its own message, keyed by input name, with no top message", () => {
  const read = readJobForm(form({ ...validJob, name: " ", hourlyRate: "abc", taxRate: "150", weeklyLimitHours: "200", payFrequency: "2w", payAnchorDate: "" }));
  assert.equal(read.ok, false);
  if (read.ok) return;
  assert.equal(read.message, "");
  assert.deepEqual(read.fieldErrors, {
    name: "Job name is required.",
    hourlyRate: "Enter a valid hourly rate, such as 18.50.",
    taxRate: "Enter a valid tax rate between 0% and 100%.",
    weeklyLimitHours: "Enter a weekly limit between 1 and 168 hours, or leave it blank for no limit.",
    payAnchorDate: "Enter a date one of this job's pay periods started, such as the first day on your last paystub.",
  });
});

test("job form: a form without the pay schedule fields means no schedule", () => {
  const older = form(validJob);
  older.delete("payFrequency");
  const read = readJobForm(older);
  assert.equal(read.ok && read.data.schedule.pay_schedule, "none");
});

test("deduction form: rate and name messages go under rate and name; a bad job id is a top message", () => {
  const jobId = "5b7e0d52-6a4e-4b8e-9d1a-2f3c4d5e6f70";
  const bad = readDeductionForm(form({ jobId, name: "", rate: "x" }));
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.deepEqual([bad.message, bad.fieldErrors], ["", { rate: "Enter a valid deduction rate between 0% and 100%.", name: "Deduction name is required." }]);
  const lost = readDeductionForm(form({ jobId: "not-a-uuid", name: "Retirement", rate: "3" }));
  assert.equal(!lost.ok && lost.message.length > 0 && Object.keys(lost.fieldErrors).length === 0, true);
  const good = readDeductionForm(form({ jobId, name: " Retirement ", rate: "3" }));
  assert.deepEqual(good.ok && good.data, { jobId, name: "Retirement", rateBasisPoints: 300 });
});

test("a changed field is saved or refused by itself, and one that was not sent is in neither list", () => {
  const settings = readSettingsChanges(form({ timeZone: "Mars/Olympus", globalWeeklyLimitHours: "20" }));
  assert.deepEqual(settings, { data: { globalWeeklyLimitMinutes: 1200 }, saved: ["globalWeeklyLimitHours"], fieldErrors: { timeZone: "Choose a time zone from the list." } });
  assert.deepEqual(readSettingsChanges(form({ displayName: "", weekStartsOn: "0" })).data, { displayName: "", weekStartsOn: 0 });
  assert.deepEqual(readSettingsChanges(form({ globalWeeklyLimitHours: "" })).data, { globalWeeklyLimitMinutes: null }, "an emptied limit is no limit");

  const job = readJobChanges(form({ hourlyRate: "18", payFrequency: "2w", payAnchorDate: "", paydayOffsetDays: "7" }));
  assert.deepEqual([job.data, job.saved, Object.keys(job.fieldErrors)], [{ hourlyRateCents: 1800 }, ["hourlyRate"], ["payAnchorDate"]], "an unfinished pay schedule holds back only itself");
  assert.deepEqual(readJobChanges(form({ weeklyLimitHours: "10" })).data, { weeklyLimitMinutes: 600 }, "the rate, colour and schedule are left alone");
  const schedule = readJobChanges(form({ payFrequency: "none" }));
  assert.deepEqual([schedule.data.schedule?.pay_schedule, schedule.saved], ["none", ["payFrequency", "payAnchorDate", "payMonthDay", "paydayOffsetDays"]]);
  assert.deepEqual(readJobChanges(form({})), { data: {}, saved: [], fieldErrors: {} });
});

test("a weekly limit is digits, and anything else is an error, never no limit", () => {
  const minutes = (value: string) => { const read = readWeeklyLimit(value); return "error" in read ? "error" : read.minutes; };
  for (const bad of ["20-", "2e", "1e1", "0x10", "-5", "0", "169", "20 h", "20,5", ".", "abc"]) assert.equal(minutes(bad), "error", bad);
  for (const [good, expected] of [["20", 1200], ["37.5", 2250], ["20.", 1200], [" 168 ", 10_080], [".5", 30], ["", null], ["  ", null]] as const) assert.equal(minutes(good), expected, good);
  assert.deepEqual(readSettingsChanges(form({ globalWeeklyLimitHours: "20-" })).saved, []);
  assert.deepEqual(Object.keys(readJobChanges(form({ payFrequency: "1w", payAnchorDate: "2026-12-01", paydayOffsetDays: "7-" })).fieldErrors), ["paydayOffsetDays"]);
});

test("every refusal is a sentence for a person, in the units the form uses", () => {
  const uuid = "5b7e0d52-6a4e-4b8e-9d1a-2f3c4d5e6f70";
  const long = "x".repeat(200);
  const refusals = [
    profileSettingsSchema.safeParse({ displayName: long, timeZone: "", weekStartsOn: 9, globalWeeklyLimitMinutes: 12_000 }),
    profileSettingsSchema.safeParse({ displayName: long, timeZone: undefined, weekStartsOn: "x", globalWeeklyLimitMinutes: "x" }),
    jobSchema.safeParse({ name: long, color: "red", weeklyLimitMinutes: 12_000, hourlyRateCents: 2_000_000, taxRateBasisPoints: 0 }),
    deductionSchema.safeParse({ jobId: uuid, name: long, rateBasisPoints: 0 }),
    breakPeriodSchema.safeParse({ startDate: "2026-12-01", endDate: "2026-12-02", weeklyLimitMinutes: 12_000, label: long }),
    shiftSchema.safeParse({ jobId: null, startsAt: new Date(0), endsAt: new Date(1), notes: long.repeat(3) }),
  ];
  for (const refusal of refusals) {
    assert.equal(refusal.success, false);
    for (const { message } of refusal.error?.issues ?? []) assert.doesNotMatch(message, /expected|invalid|Too (big|small)|10080|1000000/i, message);
  }
});

test("fileIssues: first message per field wins, an earlier message is kept, unmapped issues become the top message", () => {
  const fieldErrors: Record<string, string | undefined> = { hourlyRate: "set first" };
  const message = fileIssues([
    { path: ["hourlyRateCents"], message: "from schema" },
    { path: ["name"], message: "first" },
    { path: ["name"], message: "second" },
    { path: ["jobId"], message: "lost row" },
    { path: [], message: "whole form" },
  ], { hourlyRateCents: "hourlyRate", name: "name" }, fieldErrors);
  assert.equal(message, "lost row");
  assert.deepEqual(fieldErrors, { hourlyRate: "set first", name: "first" });
});

test("a shift's dates have to fall between 1900 and 2199", () => {
  const save = (startsAt: string, endsAt: string) => shiftSchema.safeParse({ jobId: "00000000-0000-0000-0000-000000000000", startsAt: new Date(startsAt), endsAt: new Date(endsAt), unpaidBreakMinutes: 0 });
  assert.equal(save("1900-01-01T00:00:00Z", "1900-01-01T08:00:00Z").success, true);
  assert.equal(save("2199-12-31T12:00:00Z", "2199-12-31T20:00:00Z").success, true);
  for (const [start, end] of [["0026-08-25T14:00:00Z", "0026-08-25T15:00:00Z"], ["2199-12-31T20:00:00Z", "2200-01-01T00:00:00Z"]]) {
    const result = save(start, end);
    assert.equal(result.success, false);
    assert.equal(result.error?.issues[0]?.message, "Enter a date between 1900 and 2199.");
  }
});
