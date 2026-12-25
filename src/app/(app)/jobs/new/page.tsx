export const metadata = { title: "Add a job | ShiftSentry" };

import { formatInTimeZone } from "date-fns-tz";
import { GuideProvider } from "@/components/guide/guide";
import { nextJobColor } from "@/components/jobs/job-colors";
import { NewJob } from "@/components/jobs/new-job";
import { requireUser } from "@/lib/auth";
import { guideAt } from "@/lib/page-guides";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Creating a job. `createJob` redirects to the new job's settings, where
 * deductions and Google Calendar are set: both need the job to exist first.
 */
export default async function NewJobPage() {
  const profile = await requireUser();
  const supabase = await createServerSupabaseClient();
  // Only to pick a colour no active job has, and for the tips of a first job.
  // If it fails, the palette's first is fine and no tip opens.
  const { data: jobs } = await supabase.from("jobs").select("color,archived_at,pay_schedule").eq("user_id", profile.id);
  const today = formatInTimeZone(new Date(), profile.time_zone, "yyyy-MM-dd");

  const active = (jobs ?? []).filter((job) => !job.archived_at);

  return <GuideProvider start={jobs?.length === 0 ? guideAt("job") : null}>
    <NewJob today={today} color={nextJobColor(active.map((job) => job.color))} payNew={jobs !== null && jobs.every((job) => job.pay_schedule === "none")} />
  </GuideProvider>;
}
