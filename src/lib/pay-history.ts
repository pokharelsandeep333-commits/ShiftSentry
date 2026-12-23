import { formatInTimeZone } from "date-fns-tz";
import { JOB_PAY_COLUMNS, describePaySchedule, payPeriodsBack, payScheduleFromColumns, summarizePayHistory, type JobPayColumns, type PayPeriodHistoryEntry } from "@/lib/pay-period";
import { readPaidShifts } from "@/lib/shifts-read";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { startOfLocalDay } from "@/lib/time";

/** Periods load six at a time; the cap keeps a hand-edited address from asking for decades. */
export const PAY_HISTORY_STEP = 6;
const PAY_HISTORY_MAX = 312;

export function clampPeriodCount(value: string | undefined) {
  const parsed = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed) || parsed < PAY_HISTORY_STEP) return PAY_HISTORY_STEP;
  return Math.min(PAY_HISTORY_MAX, Math.ceil(parsed / PAY_HISTORY_STEP) * PAY_HISTORY_STEP);
}

export type PayHistoryJob = { id: string; name: string; color: string };
export type PayHistory = {
  jobs: PayHistoryJob[];
  job: PayHistoryJob & { scheduleLabel: string } | null;
  periods: PayPeriodHistoryEntry[];
  hasOlder: boolean;
};

type JobRow = JobPayColumns & { id: string; name: string; color: string };

/**
 * One job's pay periods, newest first, through the RLS client. Only active
 * jobs with a schedule are offered, as on the dashboard. Shifts are read for
 * the span the requested periods cover; a second, head-only query asks whether
 * anything older exists, so "Load older" never appears when it would do nothing.
 */
export async function getPayHistory(profile: { id: string; time_zone: string }, requestedJobId: string | undefined, count: number): Promise<PayHistory> {
  const supabase = await createServerSupabaseClient();
  const { data: jobRows, error: jobsError } = await supabase.from("jobs").select(`id,name,color,${JOB_PAY_COLUMNS}`).eq("user_id", profile.id).is("archived_at", null).order("created_at");
  if (jobsError) throw jobsError;

  const scheduled = (jobRows as JobRow[]).flatMap((row) => {
    const schedule = payScheduleFromColumns(row);
    return schedule ? [{ row, schedule }] : [];
  });
  const jobs = scheduled.map(({ row }) => ({ id: row.id, name: row.name, color: row.color }));
  const selected = scheduled.find(({ row }) => row.id === requestedJobId) ?? scheduled[0];
  if (!selected) return { jobs, job: null, periods: [], hasOlder: false };

  const now = new Date();
  const today = formatInTimeZone(now, profile.time_zone, "yyyy-MM-dd");
  const periods = payPeriodsBack(today, selected.schedule, count);
  const windowStart = startOfLocalDay(periods[periods.length - 1].start, profile.time_zone);
  const windowEnd = startOfLocalDay(periods[0].end, profile.time_zone);

  const shifts = await readPaidShifts(supabase, profile.id, { from: windowStart, to: windowEnd, jobId: selected.row.id });
  const { count: olderCount, error: olderError } = await supabase.from("shifts").select("id", { count: "exact", head: true })
    .eq("user_id", profile.id).eq("job_id", selected.row.id).lte("ends_at", windowStart.toISOString());
  if (olderError) throw olderError;

  const job = { id: selected.row.id, name: selected.row.name, color: selected.row.color };
  return {
    jobs,
    job: { ...job, scheduleLabel: describePaySchedule(selected.schedule) },
    periods: summarizePayHistory({
      periods,
      schedule: selected.schedule,
      now,
      timeZone: profile.time_zone,
      shifts,
    }),
    hasOlder: (olderCount ?? 0) > 0 && count < PAY_HISTORY_MAX,
  };
}
