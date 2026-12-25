import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { getConnectionSummary } from "@/lib/google/connection";
import { must } from "@/lib/must";
import { guideFrom, howToHref } from "@/lib/page-guides";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Where Help's "How to" links go: on to the page the guide runs on for this account, with its first tip open. */
export default async function HowToPage({ params }: { params: Promise<{ topic: string }> }) {
  const [profile, { topic }] = await Promise.all([requireUser(), params]);
  const guide = guideFrom(topic);
  if (!guide) notFound();
  const supabase = await createServerSupabaseClient();
  const [jobs, connection] = await Promise.all([
    supabase.from("jobs").select("id,pay_schedule,google_sync").eq("user_id", profile.id).is("archived_at", null).order("created_at"),
    isGoogleCalendarEnabled() ? getConnectionSummary(profile.id) : null,
  ]);
  redirect(howToHref(guide, {
    jobs: must(jobs, "your jobs").map((job) => ({ id: job.id, scheduled: job.pay_schedule !== "none", synced: job.google_sync })),
    google: !isGoogleCalendarEnabled() ? "off" : connection ? "connected" : "not-connected",
  }));
}
