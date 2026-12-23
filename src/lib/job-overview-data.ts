import "server-only";
import { JOB_SHIFTS_AHEAD, JOB_SHIFTS_WORKED, buildJobOverview, jobOverviewWindow, jobShiftRow, type JobOverview, type JobShift } from "@/lib/job-overview";
import type { JobCardStatsJob } from "@/lib/job-card-stats";
import { readJobShifts, readPaidShifts } from "@/lib/shifts-read";
import { getRunningTimer } from "@/lib/shift-timer-server";
import type { RunningTimer } from "@/lib/shift-timer";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export type JobOverviewData = JobOverview & {
  underway: JobShift | null;
  ahead: JobShift[];
  worked: JobShift[];
  /** The running clock, when it is running on this job. */
  timer: RunningTimer | null;
  countedAt: string;
};

/** One active job's page through the RLS client: a window of shifts for the figures, and the few nearest to now for the list. */
export async function getJobOverview(profile: { id: string; time_zone: string; week_starts_on: number }, job: JobCardStatsJob): Promise<JobOverviewData> {
  const supabase = await createServerSupabaseClient();
  const now = new Date();
  const timeZone = profile.time_zone;
  const zone = { now, timeZone, weekStartsOn: profile.week_starts_on };
  const window = jobOverviewWindow(job, zone);
  const [shifts, near, timer] = await Promise.all([
    readPaidShifts(supabase, profile.id, { from: window.start, to: window.end, jobId: job.id }),
    readJobShifts(supabase, profile.id, job.id, now, { ahead: JOB_SHIFTS_AHEAD, worked: JOB_SHIFTS_WORKED }),
    getRunningTimer(profile.id),
  ]);
  return {
    ...buildJobOverview(job, shifts, zone),
    underway: near.underway && jobShiftRow(near.underway, timeZone),
    ahead: near.ahead.map((shift) => jobShiftRow(shift, timeZone)),
    worked: near.worked.map((shift) => jobShiftRow(shift, timeZone)),
    timer: timer?.jobId === job.id ? timer : null,
    countedAt: now.toISOString(),
  };
}
