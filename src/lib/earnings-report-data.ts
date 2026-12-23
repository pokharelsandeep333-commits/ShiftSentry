import { fromZonedTime } from "date-fns-tz";
import { buildEarningsReport, readReportYear, reportYearBounds, reportYears, type EarningsReport } from "@/lib/earnings-report";
import { readPaidShifts } from "@/lib/shifts-read";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export type EarningsReportData = { years: number[]; report: EarningsReport };

/**
 * One year of the earnings report through the RLS client. Two reads: the first
 * shift ever started, which decides the years on offer, and every shift that
 * overlaps the chosen year and has started. Archived jobs are filtered in both
 * queries, as on the dashboard, so the report always agrees with its month
 * totals. Every active job counts, with or without a pay schedule.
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

  const shifts = await readPaidShifts(supabase, profile.id, { from: start, to: startedBefore });

  return { years, report: buildEarningsReport({ year, shifts, now, timeZone: profile.time_zone }) };
}
