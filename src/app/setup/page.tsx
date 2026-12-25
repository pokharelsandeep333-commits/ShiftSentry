import { redirect } from "next/navigation";
import { DisplayProvider } from "@/components/display-provider";
import { SetupFlow } from "@/components/setup/setup-flow";
import { requireUser } from "@/lib/auth";
import { dashboardOptionsFor } from "@/lib/dashboard-options";
import { cardsFor, formatsFor } from "@/lib/display-preferences";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { getConnectionSummary } from "@/lib/google/connection";
import { must } from "@/lib/must";
import { setupProgress, setupStepFor } from "@/lib/setup";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { timeZoneOptions } from "@/lib/time-zones";

export const metadata = { title: "Set up your account | ShiftSentry", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * The first setup, which a new account comes to from the agreement. It stores
 * nothing about itself: what is done is read from the account, and with a shift
 * there is nothing left to set up.
 */
export default async function SetupPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  if (!isSupabaseConfigured()) redirect("/");
  const { step: asked } = await searchParams;
  const profile = await requireUser();
  const supabase = await createServerSupabaseClient();
  const [jobs, shifts, google] = await Promise.all([
    supabase.from("jobs").select("id,name,color,hourly_rate_cents,tax_rate_basis_points,job_deductions(name,rate_basis_points)").eq("user_id", profile.id).is("archived_at", null).order("created_at").limit(1),
    supabase.from("shifts").select("id").eq("user_id", profile.id).limit(1),
    isGoogleCalendarEnabled() ? getConnectionSummary(profile.id).then((connection) => ({ connected: connection !== null })) : null,
  ]);
  if (must(shifts, "your shifts").length) redirect("/");
  const job = must(jobs, "your job")[0];
  const progress = setupProgress({ name: profile.display_name, limitMinutes: profile.global_weekly_limit_minutes });

  return <DisplayProvider formats={formatsFor(profile)} weekStartsOn={profile.week_starts_on} cards={cardsFor(profile.dashboard_cards)} dashboardOptions={dashboardOptionsFor(profile.dashboard_options)}>
    <SetupFlow
      account={{ name: profile.display_name ?? "", timeZone: profile.time_zone, weekStartsOn: profile.week_starts_on, limitMinutes: profile.global_weekly_limit_minutes }}
      job={job ? { id: job.id, name: job.name, color: job.color, pay: { hourlyRateCents: job.hourly_rate_cents, taxRateBasisPoints: job.tax_rate_basis_points, deductions: job.job_deductions.map((item) => ({ name: item.name, rateBasisPoints: item.rate_basis_points })) } } : null}
      progress={progress}
      step={setupStepFor(asked, progress)}
      now={new Date().toISOString()}
      timeZones={timeZoneOptions(profile.time_zone)}
      google={google}
    />
  </DisplayProvider>;
}
