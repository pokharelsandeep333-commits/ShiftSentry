import { notFound } from "next/navigation";
import { JobEditor } from "@/components/jobs/job-editor";
import { JobOverviewView } from "@/components/jobs/job-overview";
import { SavedToast } from "@/components/saved-toast";
import { requireUser } from "@/lib/auth";
import { displayFor } from "@/lib/display-preferences";
import { getJobOverview } from "@/lib/job-overview-data";
import { must } from "@/lib/must";
import { JOB_PAY_COLUMNS, payScheduleFromColumns } from "@/lib/pay-period";
import { SHIFT_SAVED_FLAGS, shiftSavedMessage } from "@/lib/shift-log";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { resourceIdSchema } from "@/lib/validation";

export const metadata = { title: "Job | ShiftSentry" };

export const dynamic = "force-dynamic";

/** A job's own page: its pay, week and shifts. What it is set to is a tab away, at `settings`, and only that one asks Google anything. */
export default async function JobPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [profile, { id }, query] = await Promise.all([requireUser(), params, searchParams]);
  // Not a uuid: no such job, and no reason to send it to Postgres.
  if (!resourceIdSchema.safeParse(id).success) notFound();
  const supabase = await createServerSupabaseClient();
  const job = must(await supabase.from("jobs").select(`id,name,color,archived_at,weekly_limit_minutes,hourly_rate_cents,tax_rate_basis_points,usual_unpaid_break_minutes,google_keyword,google_color,google_calendar_id,google_whole_calendar,google_sync,${JOB_PAY_COLUMNS},job_deductions(id,name,rate_basis_points),shifts(count)`).eq("id", id).eq("user_id", profile.id).maybeSingle(), "the job");
  if (!job) notFound();

  const display = displayFor(profile);
  const saved = shiftSavedMessage(query);
  // An archived job has one page: when it was archived, and the way to bring it back.
  if (job.archived_at) return <>
    {saved && <SavedToast message={saved} clearParams={SHIFT_SAVED_FLAGS} />}
    <JobEditor archivedOn={display.stamp(job.archived_at, profile.time_zone, "MMM d, yyyy")} job={job} googleOn={false} googleCalendars={null} otherJobs={[]} today="" />
  </>;

  const data = await getJobOverview(profile, { id: job.id, name: job.name, color: job.color, weeklyLimitMinutes: job.weekly_limit_minutes, schedule: payScheduleFromColumns(job) });
  return <>
    {saved && <SavedToast message={saved} clearParams={SHIFT_SAVED_FLAGS} />}
    <JobOverviewView display={display} job={job} data={data} timeZone={profile.time_zone} weekStartsOn={profile.week_starts_on} />
  </>;
}
