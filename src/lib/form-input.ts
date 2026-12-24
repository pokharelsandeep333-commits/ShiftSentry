import { parseMoneyToCents, parsePercentToBasisPoints } from "@/lib/earnings";
import type { FieldErrors } from "@/lib/form-state";
import { PAY_FIELDS } from "@/lib/form-values";
import { readUnpaidBreak } from "@/lib/unpaid-break";
import { deductionSchema, jobSchema, payScheduleFormSchema, profileSettingsSchema } from "@/lib/validation";
import { readWeeklyLimit } from "@/lib/weekly-limit";

export { readWeeklyLimit };

/**
 * Reading the job and settings forms into validated values, with every problem
 * filed under the input that caused it.
 *
 * These used to live in the actions as helpers that threw, so the first bad
 * field stopped the parse and its message went to the bottom of the form. They
 * are plain functions here so `validation.test.ts` can pin which input each
 * message lands on. The rules and messages are the ones the actions always
 * had; only where the messages go has changed. The database still enforces the
 * same rules on its own (see `supabase/CLAUDE.md`).
 */

export type FormRead<T> = { ok: true; data: T } | { ok: false; message: string; fieldErrors: FieldErrors };

type Issue = { path: readonly PropertyKey[]; message: string };

/**
 * Files schema issues under the form's input names. `names` maps a schema key
 * to its input (`hourlyRateCents` → `hourlyRate`). A field keeps its first
 * message, including one set before the schema ran. An issue on a key outside
 * `names` belongs to no field: the first of those is returned as the message.
 */
export function fileIssues(issues: readonly Issue[], names: Record<string, string>, fieldErrors: FieldErrors): string {
  let message = "";
  for (const issue of issues) {
    const key = issue.path[0];
    const field = typeof key === "string" ? names[key] : undefined;
    if (field) fieldErrors[field] ??= issue.message;
    else if (!message) message = issue.message;
  }
  return message;
}

function failed<T>(message: string, fieldErrors: FieldErrors, fallback: string): FormRead<T> {
  return { ok: false, message: message || (Object.keys(fieldErrors).length ? "" : fallback), fieldErrors };
}

const JOB_FIELDS = { name: "name", color: "color", weeklyLimitMinutes: "weeklyLimitHours", hourlyRateCents: "hourlyRate", taxRateBasisPoints: "taxRate", usualUnpaidBreakMinutes: "usualUnpaidBreak" };
const PAY_SCHEDULE_FIELDS = { frequency: "payFrequency", anchorDate: "payAnchorDate", monthDay: "payMonthDay", paydayOffsetDays: "paydayOffsetDays" };

type JobInput = {
  name: string;
  color: string;
  weeklyLimitMinutes: number | null;
  hourlyRateCents: number;
  taxRateBasisPoints: number;
  usualUnpaidBreakMinutes: number;
  /** The pay schedule as `jobs` columns, ready to spread into an insert or update. */
  schedule: ReturnType<typeof payScheduleFormSchema.parse>;
};

const HOURLY_RATE_MESSAGE = "Enter a valid hourly rate, such as 18.50.";
const TAX_RATE_MESSAGE = "Enter a valid tax rate between 0% and 100%.";

function readPaySchedule(formData: FormData) {
  return payScheduleFormSchema.safeParse({ frequency: formData.get("payFrequency") ?? "none", anchorDate: formData.get("payAnchorDate"), monthDay: formData.get("payMonthDay"), paydayOffsetDays: formData.get("paydayOffsetDays") });
}

/** The add-job form, read whole. A form without the pay schedule fields or the unpaid break (an older page) means none. */
export function readJobForm(formData: FormData): FormRead<JobInput> {
  const fieldErrors: FieldErrors = {};
  const limit = readWeeklyLimit(formData.get("weeklyLimitHours"));
  if ("error" in limit) fieldErrors.weeklyLimitHours = limit.error;
  const hourlyRateCents = parseMoneyToCents(String(formData.get("hourlyRate") ?? ""));
  if (hourlyRateCents === null) fieldErrors.hourlyRate = HOURLY_RATE_MESSAGE;
  const taxRateBasisPoints = parsePercentToBasisPoints(String(formData.get("taxRate") ?? ""));
  if (taxRateBasisPoints === null) fieldErrors.taxRate = TAX_RATE_MESSAGE;

  // A field that failed above already has its message; the stand-in values
  // only let the schema check the others.
  const job = jobSchema.safeParse({ name: formData.get("name"), color: formData.get("color"), weeklyLimitMinutes: "error" in limit ? null : limit.minutes, hourlyRateCents: hourlyRateCents ?? 0, taxRateBasisPoints: taxRateBasisPoints ?? 0, usualUnpaidBreakMinutes: formData.has("usualUnpaidBreak") ? readUnpaidBreak(formData.get("usualUnpaidBreak")) : 0 });
  let message = job.success ? "" : fileIssues(job.error.issues, JOB_FIELDS, fieldErrors);
  const schedule = readPaySchedule(formData);
  if (!schedule.success) message ||= fileIssues(schedule.error.issues, PAY_SCHEDULE_FIELDS, fieldErrors);

  if (!job.success || !schedule.success || Object.keys(fieldErrors).length) return failed(message, fieldErrors, "Invalid job.");
  return { ok: true, data: { ...job.data, weeklyLimitMinutes: job.data.weeklyLimitMinutes ?? null, schedule: schedule.data } };
}

/**
 * What an auto-saving form sent: only the fields that changed. Each one stands
 * alone, so an unfinished field never holds back the others. `data` holds the
 * ones that can be written, `saved` their input names, and the rest have a
 * message in `fieldErrors`. A field that was not sent is in neither.
 */
export type FormChanges<T> = { data: Partial<T>; saved: string[]; fieldErrors: FieldErrors };

type Read<Value> = { value: Value } | { error: string };

function readLimitField(value: FormDataEntryValue | null): Read<number | null> {
  const limit = readWeeklyLimit(value);
  return "error" in limit ? limit : { value: limit.minutes };
}

function parsed<Value>(result: { success: true; data: Value } | { success: false; error: { issues: readonly Issue[] } }, fallback: string): Read<Value> {
  return result.success ? { value: result.data } : { error: result.error.issues[0]?.message ?? fallback };
}

function readChanges<T extends object>(formData: FormData, readers: { [Key in keyof T]?: { input: string; read: (value: FormDataEntryValue | null) => Read<T[Key]> } }): FormChanges<T> {
  const changes: FormChanges<T> = { data: {}, saved: [], fieldErrors: {} };
  for (const key of Object.keys(readers) as (keyof T)[]) {
    const reader = readers[key];
    if (!reader || !formData.has(reader.input)) continue;
    const result = reader.read(formData.get(reader.input));
    if ("error" in result) changes.fieldErrors[reader.input] = result.error;
    else { changes.data[key] = result.value; changes.saved.push(reader.input); }
  }
  return changes;
}

/** The changed fields of a job's page. The pay schedule's inputs are one field: all of them or none. */
export function readJobChanges(formData: FormData): FormChanges<JobInput> {
  const fields = jobSchema.shape;
  const changes = readChanges<JobInput>(formData, {
    name: { input: "name", read: (value) => parsed(fields.name.safeParse(value), "Check the job name.") },
    color: { input: "color", read: (value) => parsed(fields.color.safeParse(value), "Check the color.") },
    weeklyLimitMinutes: { input: "weeklyLimitHours", read: readLimitField },
    hourlyRateCents: { input: "hourlyRate", read: (value) => {
      const cents = parseMoneyToCents(String(value ?? ""));
      return cents === null ? { error: HOURLY_RATE_MESSAGE } : parsed(fields.hourlyRateCents.safeParse(cents), HOURLY_RATE_MESSAGE);
    } },
    taxRateBasisPoints: { input: "taxRate", read: (value) => {
      const rate = parsePercentToBasisPoints(String(value ?? ""));
      return rate === null ? { error: TAX_RATE_MESSAGE } : { value: rate };
    } },
    usualUnpaidBreakMinutes: { input: "usualUnpaidBreak", read: (value) => parsed(fields.usualUnpaidBreakMinutes.safeParse(readUnpaidBreak(value)), "Choose one of the unpaid breaks.") },
  });
  if (!formData.has("payFrequency")) return changes;
  const schedule = readPaySchedule(formData);
  if (schedule.success) { changes.data.schedule = schedule.data; changes.saved.push(...PAY_FIELDS); }
  else fileIssues(schedule.error.issues, PAY_SCHEDULE_FIELDS, changes.fieldErrors);
  return changes;
}

/** The add-deduction form on a job's page. */
export function readDeductionForm(formData: FormData): FormRead<ReturnType<typeof deductionSchema.parse>> {
  const fieldErrors: FieldErrors = {};
  const rateBasisPoints = parsePercentToBasisPoints(String(formData.get("rate") ?? ""));
  if (rateBasisPoints === null) fieldErrors.rate = "Enter a valid deduction rate between 0% and 100%.";
  const parsed = deductionSchema.safeParse({ jobId: formData.get("jobId"), name: formData.get("name"), rateBasisPoints: rateBasisPoints ?? 0 });
  const message = parsed.success ? "" : fileIssues(parsed.error.issues, { name: "name", rateBasisPoints: "rate" }, fieldErrors);
  if (!parsed.success || Object.keys(fieldErrors).length) return failed(message, fieldErrors, "Invalid deduction.");
  return { ok: true, data: parsed.data };
}

type SettingsInput = ReturnType<typeof profileSettingsSchema.parse>;

/** The changed fields of Profile, or of Week and limit, in Settings. */
export function readSettingsChanges(formData: FormData): FormChanges<SettingsInput> {
  const fields = profileSettingsSchema.shape;
  return readChanges<SettingsInput>(formData, {
    displayName: { input: "displayName", read: (value) => parsed(fields.displayName.safeParse(value), "Check the name.") },
    timeZone: { input: "timeZone", read: (value) => parsed(fields.timeZone.safeParse(value), "Choose a time zone from the list.") },
    weekStartsOn: { input: "weekStartsOn", read: (value) => parsed(fields.weekStartsOn.safeParse(value), "Choose the day your week starts.") },
    globalWeeklyLimitMinutes: { input: "globalWeeklyLimitHours", read: readLimitField },
  });
}
