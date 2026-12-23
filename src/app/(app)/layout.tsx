import { Suspense, type ReactNode } from "react";
import { AnnouncementSlot } from "@/components/announcement-slot";
import { DisplayProvider } from "@/components/display-provider";
import { dashboardOptionsFor } from "@/lib/dashboard-options";
import { cardsFor, formatsFor } from "@/lib/display-preferences";
import { AppShell } from "@/components/app-shell";
import { ShiftDeletionProvider } from "@/components/shifts/shift-deletion";
import { requireUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getWeekMeter } from "@/lib/dashboard";
import { getProfilePhotoVersion } from "@/lib/profile-photo-server";
import { demoDashboardFor } from "@/lib/dashboard-demo";

/**
 * The chrome for every signed-in route. It lives here rather than inside each
 * page for two reasons: a shared layout is not re-rendered when you navigate
 * between its children, so the sidebar and bottom bar stay mounted and only the
 * page body swaps -- and `requireUser()` runs once per full load instead of once
 * per navigation.
 *
 * `/login`, `/account-disabled` and `/offline` sit outside this group because
 * they must render without a session.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!isSupabaseConfigured()) {
    const demo = demoDashboardFor(new Date());
    return <AppShell isDemo weekMeter={Promise.resolve({ jobs: demo.jobs, limitMinutes: demo.globalLimitMinutes, countedAt: demo.snapshotAt, timer: null, timeZone: demo.viewer.timeZone, weekStartsOn: demo.viewer.weekStartsOn, clockJobs: [], openShifts: [] })}>{children}</AppShell>;
  }
  const profile = await requireUser();

  // Not awaited: the header meter streams in behind its own Suspense boundary,
  // so no page waits on it. A revalidating Server Action refreshes every
  // dynamic segment, this layout included, so the meter follows each save;
  // `useLatestWeek` in the shell follows what other tabs and devices change.
  // The avatar's photo version streams the same way (initials until it lands).
  // The admin announcement streams the same way, above the page body and
  // outside the page template, so it does not slide with page changes.
  return <DisplayProvider formats={formatsFor(profile)} weekStartsOn={profile.week_starts_on} cards={cardsFor(profile.dashboard_cards)} dashboardOptions={dashboardOptionsFor(profile.dashboard_options)}>
    <AppShell isAdmin={profile.role === "ADMIN"} userEmail={profile.email} userName={profile.display_name} userPhoto={getProfilePhotoVersion()} weekMeter={getWeekMeter(profile)}>
      <Suspense fallback={null}><AnnouncementSlot /></Suspense>
      <ShiftDeletionProvider>{children}</ShiftDeletionProvider>
    </AppShell>
  </DisplayProvider>;
}
