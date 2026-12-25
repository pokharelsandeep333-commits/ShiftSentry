import "server-only";
import { formatInTimeZone } from "date-fns-tz";
import { buildPayOverview, olderPayWeeks, partlyListedMonth, payOverviewPeriods, type PayJob, type PayRow, type ScheduledJob } from "@/lib/pay-overview";
import { JOB_PAY_COLUMNS, payScheduleFromColumns } from "@/lib/pay-period";
import { readPaidShifts } from "@/lib/shifts-read";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { startOfLocalDay } from "@/lib/time";

export type PayOverview = {
  /** Active jobs with a pay schedule, the only ones that have pay periods. */
  jobs: PayJob[];
  /** Without any of those: the job to give one to, or null when there is no job at all. */
  unscheduled: PayJob | null;
  /** The job the list is narrowed to, when the address names one of them. */
  jobId: string | null;
  next: PayRow[];
  /** Every listed paycheck, whatever the list is narrowed to. */
  all: PayRow[];
  rows: PayRow[];
  /** The last month that can still miss older paychecks, or null when nothing is older. */
  partlyListed: string | null;
  /** What "Load older" asks for, or null when there is nothing older. */
  olderWeeks: number | null;
  today: string;
};

/**
 * The Periods page through the RLS client: every scheduled job's shifts in one
 * read, and one more for the newest shift before them, so "Load older" never
 * appears when it would do nothing.
 */
export async function getPayOverview(profile: { id: string; time_zone: string }, requestedJobId: string | undefined, weeks: number): Promise<PayOverview> {
  const supabase = await createServerSupabaseClient();
  const { data: jobRows, error: jobsError } = await supabase.from("jobs").select(`id,name,color,${JOB_PAY_COLUMNS}`).eq("user_id", profile.id).is("archived_at", null).order("created_at");
  if (jobsError) throw jobsError;

  const now = new Date();
  const timeZone = profile.time_zone;
  const today = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  const scheduled = jobRows.flatMap((row): ScheduledJob[] => {
    const schedule = payScheduleFromColumns(row);
    return schedule ? [{ id: row.id, name: row.name, color: row.color, schedule }] : [];
  });
  const jobs = scheduled.map(({ id, name, color }) => ({ id, name, color }));
  if (!scheduled.length) return { jobs, unscheduled: jobRows[0] ? { id: jobRows[0].id, name: jobRows[0].name, color: jobRows[0].color } : null, jobId: null, next: [], all: [], rows: [], partlyListed: null, olderWeeks: null, today };
  const jobId = jobs.find((job) => job.id === requestedJobId)?.id ?? null;

  const periods = payOverviewPeriods(scheduled, today, weeks);
  const firstDay = (id: string) => periods.get(id)!.at(-1)!.start;
  const from = [...periods.keys()].map(firstDay).reduce((first, day) => day < first ? day : first);
  const to = [...periods.values()].map(([current]) => current.end).reduce((last, day) => day > last ? day : last);
  const windowStart = startOfLocalDay(from, timeZone);
  const listed = jobId ? [jobId] : jobs.map((job) => job.id);
  const [shifts, { data: before, error: beforeError }] = await Promise.all([
    readPaidShifts(supabase, profile.id, { from: windowStart, to: startOfLocalDay(to, timeZone) }),
    supabase.from("shifts").select("starts_at").eq("user_id", profile.id).in("job_id", listed).lt("starts_at", windowStart.toISOString()).order("starts_at", { ascending: false }).limit(1),
  ]);
  if (beforeError) throw beforeError;

  const { next, rows: all } = buildPayOverview({ jobs: scheduled, shifts, now, timeZone, weeks });
  // One job's list can start later than another's; what was read before it is older too.
  const day = (date: Date | string) => formatInTimeZone(date, timeZone, "yyyy-MM-dd");
  const older = [...before.map((shift) => day(shift.starts_at)), ...shifts.filter((shift) => listed.includes(shift.jobId) && day(shift.startsAt) < firstDay(shift.jobId)).map((shift) => day(shift.startsAt))].sort();
  const olderWeeks = olderPayWeeks(weeks, older.at(-1) ?? null, today);
  return {
    jobs, unscheduled: null, jobId, next, all, rows: all.filter((row) => !jobId || row.job.id === jobId), olderWeeks, today,
    partlyListed: olderWeeks === null ? null : partlyListedMonth(scheduled.filter((job) => listed.includes(job.id)), today, weeks),
  };
}
