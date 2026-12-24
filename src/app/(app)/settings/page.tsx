import { Suspense, type ReactNode } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { SavedToast } from "@/components/saved-toast";
import { AccountLinks } from "@/components/settings/account-links";
import { BreakPeriodsForm } from "@/components/settings/break-periods-form";
import { GoogleCalendarCard, GoogleCalendarCardSkeleton } from "@/components/settings/google-calendar-card";
import { SETTINGS_SECTIONS, type SettingsSectionId } from "@/components/settings/sections";
import { ProfileForm, WeekForm } from "@/components/settings/settings-form";
import { getProfilePhotoVersion } from "@/lib/profile-photo-server";
import { SettingsDialog } from "@/components/settings/settings-dialog";
import { SettingsSection } from "@/components/settings/settings-section";
import { AccentChoice } from "@/components/settings/accent-choice";
import { DateTimeSettings, DashboardSettings } from "@/components/settings/display-settings";
import { formatsFor, cardsFor } from "@/lib/display-preferences";
import { dashboardOptionsFor } from "@/lib/dashboard-options";
import type { PreviewJob } from "@/lib/dashboard-preview";
import { InstallNote } from "@/components/settings/install-note";
import { ThemeChoice } from "@/components/settings/theme-choice";
import { PasswordSettings } from "@/components/settings/password-settings";
import { hasPasswordSignIn } from "@/lib/password";
import { turnstileSiteKey } from "@/lib/turnstile";
import { requireUser } from "@/lib/auth";
import type { BreakPeriod } from "@/lib/break-periods";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { timeZoneOptions } from "@/lib/time-zones";

export const metadata = { title: "Settings | ShiftSentry" };

export const dynamic = "force-dynamic";

const SAVED_MESSAGES: Record<string, string> = { "1": "Settings saved", "google-connected": "Google Calendar connected", "google-switched": "Google account changed", "google-disconnected": "Google Calendar disconnected" };
const GOOGLE_PROBLEMS: Record<string, string> = {
  denied: "Google Calendar was not connected: access was not allowed.",
  scopes: "Google Calendar was not connected: both calendar permissions are needed. Try again and leave both ticked.",
  expired: "That Google sign-in expired. Try connecting again.",
  failed: "Couldn't connect Google Calendar. Try again in a moment.",
  busy: "Too many connection attempts. Wait a few minutes and try again.",
};

async function loadBreakPeriods(userId: string): Promise<BreakPeriod[] | null> {
  const supabase = await createServerSupabaseClient();
  const periods: BreakPeriod[] = [];
  const pageSize = 1_000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("break_periods").select("id,start_date,end_date,weekly_limit_minutes,label")
      .eq("user_id", userId).order("start_date").range(offset, offset + pageSize - 1);
    if (error) return null;
    periods.push(...data);
    if (data.length < pageSize) return periods;
  }
}

/** Read from the verified JWT (local check, no Auth round trip); app_metadata is server-set. */
async function signsInWithPassword() {
  const { data, error } = await (await createServerSupabaseClient()).auth.getClaims();
  return !error && hasPasswordSignIn(data?.claims);
}

async function loadDashboardJobs(userId: string): Promise<PreviewJob[] | null> {
  const supabase = await createServerSupabaseClient();
  const jobs: PreviewJob[] = [];
  const pageSize = 1_000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("jobs").select("id,name,color")
      .eq("user_id", userId).is("archived_at", null).order("name").order("id").range(offset, offset + pageSize - 1);
    if (error) return null;
    jobs.push(...data);
    if (data.length < pageSize) return jobs;
  }
}

/** Whether a new time zone would change how saved shifts read. When in doubt, it says so. */
async function hasAnyShift(userId: string) {
  const { data, error } = await (await createServerSupabaseClient()).from("shifts").select("id").eq("user_id", userId).limit(1);
  return Boolean(error) || data!.length > 0;
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string | string[]; google?: string | string[] }> }) {
  const [profile, { saved, google }] = await Promise.all([requireUser(), searchParams]);
  const savedMessage = typeof saved === "string" ? SAVED_MESSAGES[saved] : undefined;
  const googleProblem = typeof google === "string" ? GOOGLE_PROBLEMS[google] : undefined;
  const googleOn = isGoogleCalendarEnabled();
  const [periods, photoVersion, dashboardJobs, hasPassword, hasShifts] = await Promise.all([loadBreakPeriods(profile.id), getProfilePhotoVersion(), loadDashboardJobs(profile.id), signsInWithPassword(), hasAnyShift(profile.id)]);
  /* Return to the relevant pane after saving or coming back from Google. */
  const initial: SettingsSectionId | null = googleOn && (googleProblem || (typeof saved === "string" && saved.startsWith("google")))
    ? "google-calendar"
    : null;

  const content: Record<SettingsSectionId, ReactNode> = {
    profile: <SettingsSection plain id="profile" title="Profile" description="Your photo and name. The email is the account you sign in with.">
      <ProfileForm email={profile.email} displayName={profile.display_name ?? ""} photoVersion={photoVersion} />
    </SettingsSection>,
    week: <SettingsSection plain id="week" title="Week and limit" description="How your week is counted, and the most hours you want in it.">
      <WeekForm timeZone={profile.time_zone} timeZones={timeZoneOptions(profile.time_zone)} weekStartsOn={profile.week_starts_on} globalWeeklyLimitMinutes={profile.global_weekly_limit_minutes} hasShifts={hasShifts} />
    </SettingsSection>,
    "break-periods": <SettingsSection plain id="break-periods" title="Break periods" description="Dates with their own weekly limit. It applies to a whole week when that week starts inside the dates. Both dates count, and limits on single jobs still apply.">
      {periods ? <BreakPeriodsForm periods={periods} today={formatInTimeZone(new Date(), profile.time_zone, "yyyy-MM-dd")} bare /> : <p role="alert" className="text-sm text-[var(--danger)]">Couldn&apos;t load break periods. Refresh to try again.</p>}
    </SettingsSection>,
    "google-calendar": <Suspense fallback={<GoogleCalendarCardSkeleton plain />}><GoogleCalendarCard userId={profile.id} plain switched={saved === "google-switched"} /></Suspense>,
    "date-time": <SettingsSection plain id="date-time" title="Date and time" description="How dates, times and hours read on all your devices. Your time zone stays the same.">
      <DateTimeSettings initial={formatsFor(profile)} />
    </SettingsSection>,
    dashboard: <SettingsSection plain id="dashboard" title="Dashboard" description="Move or hide cards on Overview. A running shift clock stays visible.">
      <DashboardSettings initial={{ cards: cardsFor(profile.dashboard_cards), options: dashboardOptionsFor(profile.dashboard_options) }}
        optionsAvailable={profile.dashboard_options !== undefined} jobs={dashboardJobs} />
    </SettingsSection>,
    appearance: <SettingsSection plain id="appearance" title="Appearance" description="How ShiftSentry looks on this device. The moon and sun in the header switch light and dark too.">
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-6 sm:grid-cols-2">
        <ThemeChoice />
        <AccentChoice />
        <InstallNote />
      </div>
    </SettingsSection>,
    password: <SettingsSection plain id="password" title="Password" description={hasPassword ? "Changing it signs out your other devices." : "How you sign in to ShiftSentry."}>
      <PasswordSettings email={profile.email} hasPassword={hasPassword} captchaSiteKey={turnstileSiteKey()} />
    </SettingsSection>,
    account: <SettingsSection plain id="account" title="Account and privacy" description="These open on their own page and work even when the workspace is locked.">
      <AccountLinks />
    </SettingsSection>,
  };
  const panes = SETTINGS_SECTIONS.filter((section) => googleOn || section.id !== "google-calendar").map((section) => ({ ...section, content: content[section.id] }));

  return <>
    {savedMessage && <SavedToast message={savedMessage} />}
    {googleProblem && <SavedToast message={googleProblem} clearParams={["google"]} />}
    <SettingsDialog panes={panes} initial={initial} />
  </>;
}
