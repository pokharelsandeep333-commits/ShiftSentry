import "server-only";
import type { DeductionSnapshot } from "@/lib/earnings";
import { recentCompletedShifts, type RecentCompletedShift } from "@/lib/dashboard-insights";
import { monthTotalsFromRows, type MonthJobRow, type WorkedShift } from "@/lib/period-totals";
import { readAllPages, shiftMinutes } from "@/lib/shift-log";
import type { createServerSupabaseClient } from "@/lib/supabase/server";
import type { MonthTotals, PlannedShift } from "@/lib/types";

/**
 * The one place that reads shifts to add up hours and pay: the columns, the
 * paging past PostgREST's 1,000-row cap and the row conversion. Every read goes
 * through the RLS client and leaves archived jobs out in the query, so hours and
 * pay always drop out together. The weekly limit counts archived jobs too and
 * has its own read (`cap-shifts.ts`).
 */
type Client = Awaited<ReturnType<typeof createServerSupabaseClient>>;

export type PaidShift = WorkedShift & { id: string };

const PAID_COLUMNS = "id,job_id,starts_at,ends_at,unpaid_break_minutes,hourly_rate_cents,tax_rate_basis_points,deductions_snapshot,jobs!inner(name,color)";
type PaidRow = { id: string; job_id: string; starts_at: string; ends_at: string; unpaid_break_minutes: number; hourly_rate_cents: number; tax_rate_basis_points: number; deductions_snapshot: unknown; jobs: { name: string; color: string } };

function paidShift(row: PaidRow): PaidShift {
  return {
    id: row.id,
    jobId: row.job_id,
    jobName: row.jobs.name,
    jobColor: row.jobs.color,
    startsAt: new Date(row.starts_at),
    endsAt: new Date(row.ends_at),
    unpaidBreakMinutes: row.unpaid_break_minutes,
    hourlyRateCents: row.hourly_rate_cents,
    taxRateBasisPoints: row.tax_rate_basis_points,
    deductions: Array.isArray(row.deductions_snapshot) ? row.deductions_snapshot as DeductionSnapshot[] : [],
  };
}

/** No shift is longer than a day, so one still running at `at` started after this. It lets the index skip the history. */
function dayBefore(at: Date) {
  return new Date(at.getTime() - 86_400_000).toISOString();
}

/** Every active job's shifts that overlap [from, to), earliest first, with the pay each was worked at. Throws if a page fails: part of a total would read as the whole. */
export async function readPaidShifts(client: Client, userId: string, { from, to, jobId }: { from: Date; to: Date; jobId?: string }): Promise<PaidShift[]> {
  const { data, error } = await readAllPages((first, last) => {
    let query = client.from("shifts").select(PAID_COLUMNS)
      .eq("user_id", userId).is("jobs.archived_at", null)
      .gt("starts_at", dayBefore(from)).lt("starts_at", to.toISOString()).gt("ends_at", from.toISOString());
    if (jobId) query = query.eq("job_id", jobId);
    return query.order("starts_at").order("id").range(first, last);
  });
  if (error) throw error;
  return data.map(paidShift);
}

/** One job's shifts that have not started, earliest first, with the pay each was saved with. */
export async function readPlannedShifts(client: Client, userId: string, jobId: string, now: Date): Promise<PaidShift[]> {
  const { data, error } = await readAllPages((first, last) => client.from("shifts").select(PAID_COLUMNS)
    .eq("user_id", userId).eq("job_id", jobId).is("jobs.archived_at", null).gt("starts_at", now.toISOString())
    .order("starts_at").order("id").range(first, last));
  if (error) throw error;
  return data.map(paidShift);
}

/** Hours and pay per calendar month and job since the first shift, added up in the database (`shift_month_totals`). */
export async function readMonthTotals(client: Client, now: Date, timeZone: string): Promise<MonthTotals[]> {
  const { data, error } = await client.rpc("shift_month_totals", { p_time_zone: timeZone, p_now: now.toISOString() });
  if (error) throw error;
  return monthTotalsFromRows(data as unknown as MonthJobRow[], now, timeZone);
}

/** The last few finished shifts, however long ago. Shifts never overlap, so the last to start is the last to end. */
export async function readRecentShifts(client: Client, userId: string, now: Date, timeZone: string, count: number): Promise<RecentCompletedShift[]> {
  const { data, error } = await client.from("shifts").select(PAID_COLUMNS)
    .eq("user_id", userId).is("jobs.archived_at", null).lte("ends_at", now.toISOString())
    .order("starts_at", { ascending: false }).limit(count);
  if (error) throw error;
  return recentCompletedShifts(data.map(paidShift), now, timeZone, count);
}

/** The shift under way, if any, and the next `count` after it, however far ahead they are. */
export async function readNextShifts(client: Client, userId: string, now: Date, count: number): Promise<{ current: PlannedShift | null; upcoming: PlannedShift[] }> {
  const { data, error } = await client.from("shifts").select("id,job_id,starts_at,ends_at,unpaid_break_minutes,notes,jobs!inner(name,color)")
    .eq("user_id", userId).is("jobs.archived_at", null)
    .gt("starts_at", dayBefore(now)).gt("ends_at", now.toISOString())
    .order("starts_at").limit(count + 1);
  if (error) throw error;
  const shifts = data.map((row) => ({ id: row.id, jobId: row.job_id, jobName: row.jobs.name, jobColor: row.jobs.color, startsAt: row.starts_at, endsAt: row.ends_at, minutes: shiftMinutes(row), notes: row.notes }));
  return {
    current: shifts.find((shift) => new Date(shift.startsAt) <= now) ?? null,
    upcoming: shifts.filter((shift) => new Date(shift.startsAt) > now).slice(0, count),
  };
}

/**
 * How many shifts were finished by `at`, ever. Only the count travels. The
 * database keeps microseconds and a Date does not, so a shift that ended within
 * the same millisecond still counts.
 */
export async function readFinishedCount(client: Client, userId: string, at: Date): Promise<number> {
  const { count, error } = await client.from("shifts").select("id,jobs!inner(id)", { count: "exact", head: true })
    .eq("user_id", userId).is("jobs.archived_at", null).lt("ends_at", new Date(at.getTime() + 1).toISOString());
  if (error) throw error;
  return count ?? 0;
}
