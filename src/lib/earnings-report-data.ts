import { fromZonedTime } from "date-fns-tz";
import type { DeductionSnapshot } from "@/lib/earnings";
import { buildEarningsReport, readReportYear, reportYearBounds, reportYears, type EarningsReport } from "@/lib/earnings-report";
import type { WorkedShift } from "@/lib/period-totals";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const PAGE = 1_000;
const COLUMNS = "id,job_id,starts_at,ends_at,hourly_rate_cents,tax_rate_basis_points,deductions_snapshot,jobs!inner(name,color)";

type ShiftRow = {
  id: string;
  job_id: string;
  starts_at: string;
  ends_at: string;
  hourly_rate_cents: number;
  tax_rate_basis_points: number;
  deductions_snapshot: DeductionSnapshot[];
  jobs: { name: string; color: string };
};

export type EarningsReportData = { years: number[]; report: EarningsReport };

/**
 * One year of the earnings report through the RLS client. Two reads: the first
 * shift ever started, which decides the years on offer, and every shift that
 * overlaps the chosen year and has started, paged past PostgREST's 1,000-row
 * cap. Archived jobs are filtered in both queries, as on the dashboard, so the
 * report always agrees with its month totals. Every active job counts, with or
 * without a pay schedule.
 */
export async function getEarningsReport(profile: { id: string; time_zone: string }, requestedYear: string | undefined, now: Date): Promise<EarningsReportData> {
  const supabase = await createServerSupabaseClient();
  const { data: firstRows, error: firstError } = await supabase.from("shifts").select("starts_at,jobs!inner(name)")
    .eq("user_id", profile.id).is("jobs.archived_at", null).lt("starts_at", now.toISOString())
    .order("starts_at").limit(1);
  if (firstError) throw firstError;
  const first = (firstRows as { starts_at: string }[] | null)?.[0];

  const years = reportYears(first ? new Date(first.starts_at) : null, now, profile.time_zone);
  const year = readReportYear(requestedYear, years);
  const bounds = reportYearBounds(year);
  const start = fromZonedTime(bounds.start, profile.time_zone);
  const end = fromZonedTime(bounds.end, profile.time_zone);
  const startedBefore = end < now ? end : now;

  const shifts: WorkedShift[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("shifts").select(COLUMNS)
      .eq("user_id", profile.id).is("jobs.archived_at", null)
      .lt("starts_at", startedBefore.toISOString()).gt("ends_at", start.toISOString())
      .order("starts_at").order("id").range(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as unknown as ShiftRow[];
    for (const row of rows) shifts.push({
      jobId: row.job_id,
      jobName: row.jobs.name,
      jobColor: row.jobs.color,
      startsAt: new Date(row.starts_at),
      endsAt: new Date(row.ends_at),
      hourlyRateCents: row.hourly_rate_cents,
      taxRateBasisPoints: row.tax_rate_basis_points,
      deductions: Array.isArray(row.deductions_snapshot) ? row.deductions_snapshot : [],
    });
    if (rows.length < PAGE) break;
  }

  return { years, report: buildEarningsReport({ year, shifts, now, timeZone: profile.time_zone }) };
}
