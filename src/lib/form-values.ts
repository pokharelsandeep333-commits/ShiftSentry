import type { FormValues, PartialSave } from "@/lib/auto-saver";
import { parseMoneyToCents, parsePercentToBasisPoints } from "@/lib/earnings";
import { payFrequencyOf, payScheduleFromColumns, type JobPayColumns } from "@/lib/pay-period";
import { readWeeklyLimit } from "@/lib/weekly-limit";

/**
 * A saved row as its form shows it, by input name. The page fills the form
 * with these, and the `values` routes answer with them, so a form can compare
 * what it holds with what is saved now (`auto-saver.ts`).
 */

const hours = (minutes: number | null) => (minutes ? String(minutes / 60) : "");

type SettingsRow = { display_name: string | null; time_zone: string; week_starts_on: number; global_weekly_limit_minutes: number | null };

export function settingsFormValues(profile: SettingsRow) {
  return {
    displayName: profile.display_name ?? "",
    timeZone: profile.time_zone,
    weekStartsOn: String(profile.week_starts_on),
    globalWeeklyLimitHours: hours(profile.global_weekly_limit_minutes),
  };
}

type JobRow = JobPayColumns & { name: string; color: string; hourly_rate_cents: number; tax_rate_basis_points: number; weekly_limit_minutes: number | null; usual_unpaid_break_minutes: number };

/** The pay schedule's inputs. They describe one thing, so they are saved together. */
export const PAY_FIELDS = ["payFrequency", "payAnchorDate", "payMonthDay", "paydayOffsetDays"] as const;

/** Only the pay inputs the form draws for this schedule, as the form posts them. */
export function jobFormValues(job: JobRow): FormValues {
  const schedule = payScheduleFromColumns(job);
  return {
    name: job.name,
    color: job.color,
    hourlyRate: (job.hourly_rate_cents / 100).toFixed(2),
    taxRate: (job.tax_rate_basis_points / 100).toFixed(2),
    weeklyLimitHours: hours(job.weekly_limit_minutes),
    usualUnpaidBreak: String(job.usual_unpaid_break_minutes),
    payFrequency: payFrequencyOf(schedule),
    ...(schedule?.kind === "every_n_weeks" ? { payAnchorDate: schedule.anchorDate } : {}),
    ...(schedule?.kind === "monthly_day" ? { payMonthDay: String(schedule.monthDay) } : {}),
    ...(schedule ? { paydayOffsetDays: String(schedule.paydayOffsetDays ?? "") } : {}),
  };
}

/** What a typed value stands for, so "18" and "18.00" are one rate. Null when it can't be read. */
function meaning(name: string, value: string): string | number | null {
  if (name === "hourlyRate") return parseMoneyToCents(value);
  if (name === "taxRate") return parsePercentToBasisPoints(value);
  if (name === "weeklyLimitHours" || name === "globalWeeklyLimitHours") {
    const limit = readWeeklyLimit(value);
    return "error" in limit ? null : limit.minutes ?? "none";
  }
  if (name === "color") return value.toLowerCase();
  return value.trim();
}

export const sameFieldValue: NonNullable<PartialSave["same"]> = (name, left, right) => {
  if (left === right) return true;
  if (left === undefined || right === undefined) return false;
  const [a, b] = [meaning(name, left), meaning(name, right)];
  return a !== null && a === b;
};
