import { notFound, redirect } from "next/navigation";
import { formatInTimeZone } from "date-fns-tz";
import { JobEditor } from "@/components/jobs/job-editor";
import { jobSavedMessage } from "@/components/jobs/saved-messages";
import { ShiftSavedToast } from "@/components/shifts/shift-saved-toast";
import { requireUser } from "@/lib/auth";
import { listCalendars } from "@/lib/google/client";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { getConnectionSummary, withCalendarAccess } from "@/lib/google/connection";
import { JOB_PAY_COLUMNS } from "@/lib/pay-period";
import { must } from "@/lib/must";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { resourceIdSchema } from "@/lib/validation";

export const metadata = { title: "Job settings | ShiftSentry" };

export const dynamic = "force-dynamic";

/** What a job is set to: pay, deductions, Google Calendar and archiving. */
export default async function JobSettingsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [profile, { id }, query] = await Promise.all([requireUser(), params, searchParams]);
  // Not a uuid: no such job, and no reason to send it to Postgres.
  if (!resourceIdSchema.safeParse(id).success) notFound();
  const supabase = await createServerSupabaseClient();
  // Google settings show for any connected account, even when Google is
  // unreachable -- turning sync off must never depend on Google answering.
  const googleOn = isGoogleCalendarEnabled();
  const [jobRead, googleConnection, googleAccess, { data: otherJobs }] = await Promise.all([
    supabase.from("jobs").select(`id,name,color,archived_at,weekly_limit_minutes,hourly_rate_cents,tax_rate_basis_points,usual_unpaid_break_minutes,google_keyword,google_color,google_calendar_id,google_whole_calendar,google_sync,${JOB_PAY_COLUMNS},job_deductions(id,name,rate_basis_points),shifts(count)`).eq("id", id).eq("user_id", profile.id).maybeSingle(),
    googleOn ? getConnectionSummary(profile.id) : Promise.resolve(null),
    googleOn ? withCalendarAccess(profile.id, (token) => listCalendars(token)) : Promise.resolve(null),
    // What the other jobs look for, so the keywords can say when two jobs want the same events.
    googleOn ? supabase.from("jobs").select("name,keyword:google_keyword,calendarId:google_calendar_id").eq("user_id", profile.id).neq("id", id).is("archived_at", null).order("name") : Promise.resolve({ data: [] }),
  ]);
  const job = must(jobRead, "the job");
  if (!job) notFound();
  // Restored first: until then there is nothing here to change.
  if (job.archived_at) redirect(`/jobs/${id}`);

  const googleCalendars = googleConnection ? (googleAccess?.status === "ok" ? googleAccess.value : []) : null;
  const today = formatInTimeZone(new Date(), profile.time_zone, "yyyy-MM-dd");
  return <><ShiftSavedToast params={query} /><JobEditor archivedOn={null} job={job} googleOn={googleOn} googleCalendars={googleCalendars} otherJobs={otherJobs ?? []} today={today} savedMessage={jobSavedMessage(query.saved)} /></>;
}
