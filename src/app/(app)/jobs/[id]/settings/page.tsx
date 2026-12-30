import { notFound, redirect } from "next/navigation";
import { formatInTimeZone } from "date-fns-tz";
import { GuideProvider } from "@/components/guide/guide";
import { JobEditor } from "@/components/jobs/job-editor";
import { jobSavedMessage } from "@/components/jobs/saved-messages";
import { ShiftSavedToast } from "@/components/shifts/shift-saved-toast";
import { requireUser } from "@/lib/auth";
import { listCalendars } from "@/lib/google/client";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { getConnectionSummary, withCalendarAccess } from "@/lib/google/connection";
import { JOB_PAY_COLUMNS } from "@/lib/pay-period";
import { payOfJob } from "@/lib/earnings";
import { logFailure } from "@/lib/log-failure";
import { must } from "@/lib/must";
import { olderPay } from "@/lib/planned-pay";
import { readPlannedShifts } from "@/lib/shifts-read";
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
  const [jobRead, googleConnection, googleAccess, { data: others }, { data: anyShift }, planned] = await Promise.all([
    supabase.from("jobs").select(`id,name,color,archived_at,weekly_limit_minutes,hourly_rate_cents,tax_rate_basis_points,usual_unpaid_break_minutes,google_keyword,google_color,google_calendar_id,google_whole_calendar,google_sync,${JOB_PAY_COLUMNS},job_deductions(id,name,rate_basis_points),shifts(count)`).eq("id", id).eq("user_id", profile.id).maybeSingle(),
    googleOn ? getConnectionSummary(profile.id) : Promise.resolve(null),
    googleOn ? withCalendarAccess(profile.id, (token) => listCalendars(token)) : Promise.resolve(null),
    // What the other jobs look for, so the keywords can say when two jobs want the same events, and whether any has a pay schedule.
    supabase.from("jobs").select("name,keyword:google_keyword,calendarId:google_calendar_id,archived_at,pay_schedule").eq("user_id", profile.id).neq("id", id).order("name"),
    // Right after a job is created: with no shift at all, the page offers the first one.
    query.saved === "job-created" ? supabase.from("shifts").select("id").eq("user_id", profile.id).limit(1) : Promise.resolve({ data: null }),
    // The page works without the question about planned shifts.
    readPlannedShifts(supabase, profile.id, id, new Date()).catch((error) => { logFailure("planned-pay.read", error); return []; }),
  ]);
  const job = must(jobRead, "the job");
  if (!job) notFound();
  // Restored first: until then there is nothing here to change.
  if (job.archived_at) redirect(`/jobs/${id}`);

  const googleCalendars = googleConnection ? (googleAccess?.status === "ok" ? googleAccess.value : []) : null;
  const today = formatInTimeZone(new Date(), profile.time_zone, "yyyy-MM-dd");
  const otherJobs = (others ?? []).filter((other) => !other.archived_at).map(({ name, keyword, calendarId }) => ({ name, keyword, calendarId }));
  const payNew = job.pay_schedule === "none" && others !== null && others.every((other) => other.pay_schedule === "none");
  const justAdded = anyShift?.length === 0;
  return <GuideProvider>
    <ShiftSavedToast params={query} stay />
    <JobEditor archivedOn={null} job={job} googleOn={googleOn} googleCalendars={googleCalendars} otherJobs={otherJobs} today={today} payNew={payNew} justAdded={justAdded} olderPay={olderPay(planned, payOfJob(job), profile.time_zone)} savedMessage={justAdded ? undefined : jobSavedMessage(query.saved)} />
  </GuideProvider>;
}
