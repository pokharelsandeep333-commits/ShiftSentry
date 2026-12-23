import "server-only";
import { cache } from "react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { RunningTimer } from "@/lib/shift-timer";

/**
 * The viewer's running timer, read through RLS, with its job's name and colour
 * for the card and the span of the shift it adopted, if any. An adopted shift
 * moved to another job since takes the timer with it, because Stop saves that
 * shift under its own job. The shell and dashboard share this read per request. A failed read shows the idle card: Start then meets
 * the one-timer key and answers "already on the clock", which reloads the real
 * one.
 */
export const getRunningTimer = cache(async (userId: string): Promise<RunningTimer | null> => {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.from("shift_timers").select("job_id,started_at,shift_id,jobs(name,color,archived_at,usual_unpaid_break_minutes),shifts(job_id,starts_at,ends_at,unpaid_break_minutes,jobs(name,color,archived_at))").eq("user_id", userId).maybeSingle();
  if (error || !data) return null;
  const adopted = data.shift_id ? data.shifts : null;
  // The adopted shift's own break, none included: it was there before the clock was.
  const job = adopted ? adopted.jobs : data.jobs;
  return {
    jobId: adopted?.job_id ?? data.job_id,
    jobName: job?.name ?? "Job",
    jobColor: job?.color ?? "#98a2b3",
    jobArchived: Boolean(job?.archived_at),
    startedAt: data.started_at,
    unpaidBreakMinutes: adopted ? adopted.unpaid_break_minutes : data.jobs?.usual_unpaid_break_minutes ?? 0,
    adopted: data.shift_id && adopted ? { shiftId: data.shift_id, startsAt: adopted.starts_at, endsAt: adopted.ends_at } : null,
  };
});
