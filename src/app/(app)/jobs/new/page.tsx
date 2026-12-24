export const metadata = { title: "Add a job | ShiftSentry" };

import { formatInTimeZone } from "date-fns-tz";
import { nextJobColor } from "@/components/jobs/job-colors";
import { NewJob } from "@/components/jobs/new-job";
import { requireUser } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Creating a job. `createJob` redirects to the new job's settings, where
 * deductions and Google Calendar are set: both need the job to exist first.
 */
export default async function NewJobPage() {
  const profile = await requireUser();
  const supabase = await createServerSupabaseClient();
  // Only to pick a colour no active job has; if it fails, the palette's first is fine.
  const { data: jobs } = await supabase.from("jobs").select("color").eq("user_id", profile.id).is("archived_at", null);
  const today = formatInTimeZone(new Date(), profile.time_zone, "yyyy-MM-dd");

  return <NewJob today={today} color={nextJobColor((jobs ?? []).map((job) => job.color))} />;
}
