import { notFound, redirect } from "next/navigation";
import { JobEditor } from "@/components/jobs/job-editor";
import { requireUser } from "@/lib/auth";
import { displayFor } from "@/lib/display-preferences";
import { must } from "@/lib/must";
import { JOB_PAY_COLUMNS } from "@/lib/pay-period";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { resourceIdSchema } from "@/lib/validation";

export const metadata = { title: "Job | ShiftSentry" };

export const dynamic = "force-dynamic";

/** An archived job's page: when it was archived, and the way to bring it back. An active job opens on its Pay and settings, so an old link here still works. */
export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const [profile, { id }] = await Promise.all([requireUser(), params]);
  // Not a uuid: no such job, and no reason to send it to Postgres.
  if (!resourceIdSchema.safeParse(id).success) notFound();
  const supabase = await createServerSupabaseClient();
  const job = must(await supabase.from("jobs").select(`id,name,color,archived_at,weekly_limit_minutes,hourly_rate_cents,tax_rate_basis_points,usual_unpaid_break_minutes,google_keyword,google_color,google_calendar_id,google_whole_calendar,google_sync,${JOB_PAY_COLUMNS},job_deductions(id,name,rate_basis_points),shifts(count)`).eq("id", id).eq("user_id", profile.id).maybeSingle(), "the job");
  if (!job) notFound();
  if (!job.archived_at) redirect(`/jobs/${id}/settings`);

  return <JobEditor archivedOn={displayFor(profile).stamp(job.archived_at, profile.time_zone, "MMM d, yyyy")} job={job} googleOn={false} googleCalendars={null} otherJobs={[]} today="" />;
}
