import { redirect } from "next/navigation";
import { DisplayProvider } from "@/components/display-provider";
import { nextJobColor } from "@/components/jobs/job-colors";
import { SetupFlow } from "@/components/setup/setup-flow";
import { requireUser } from "@/lib/auth";
import { dashboardOptionsFor } from "@/lib/dashboard-options";
import { cardsFor, formatsFor } from "@/lib/display-preferences";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { must } from "@/lib/must";
import { setupProgress, setupStepFor } from "@/lib/setup";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { timeZoneOptions } from "@/lib/time-zones";

export const metadata = { title: "Set up your account | ShiftSentry", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The first setup, which a new account comes to from the agreement and, until
 * its first shift, from the Overview. It stores nothing about itself: what is
 * done is read from the account.
 */
export default async function SetupPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  if (!isSupabaseConfigured()) redirect("/");
  const { step: asked } = await searchParams;
  const profile = await requireUser();
  const supabase = await createServerSupabaseClient();
  const [jobs, shifts] = await Promise.all([
    supabase.from("jobs").select("id,name,color,hourly_rate_cents,tax_rate_basis_points,usual_unpaid_break_minutes,job_deductions(name,rate_basis_points)").eq("user_id", profile.id).is("archived_at", null).order("created_at").limit(1),
    supabase.from("shifts").select("id").eq("user_id", profile.id).limit(1),
  ]);
  const job = must(jobs, "your job")[0];
  const hasShift = must(shifts, "your shifts").length > 0;
  // With a shift there is nothing left to set up, except that saving the shifts
  // draws this page again, on that step or the one after it.
  if (hasShift && asked !== "shifts" && asked !== "done") redirect("/");
  const progress = setupProgress({ name: profile.display_name, hasJob: Boolean(job), limitMinutes: profile.global_weekly_limit_minutes, hasShift });

  return <DisplayProvider formats={formatsFor(profile)} weekStartsOn={profile.week_starts_on} cards={cardsFor(profile.dashboard_cards)} dashboardOptions={dashboardOptionsFor(profile.dashboard_options)}>
    <SetupFlow
      account={{ name: profile.display_name ?? "", timeZone: profile.time_zone, weekStartsOn: profile.week_starts_on, limitMinutes: profile.global_weekly_limit_minutes }}
      job={job ? { id: job.id, name: job.name, color: job.color, unpaidBreakMinutes: job.usual_unpaid_break_minutes, pay: { hourlyRateCents: job.hourly_rate_cents, taxRateBasisPoints: job.tax_rate_basis_points, deductions: job.job_deductions.map((item) => ({ name: item.name, rateBasisPoints: item.rate_basis_points })) } } : null}
      color={nextJobColor([])}
      progress={progress}
      step={setupStepFor(asked, progress)}
      now={new Date().toISOString()}
      timeZones={timeZoneOptions(profile.time_zone)}
      calendarEnabled={isGoogleCalendarEnabled()}
    />
  </DisplayProvider>;
}
