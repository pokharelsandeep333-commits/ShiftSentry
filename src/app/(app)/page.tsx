export const metadata = { title: "Dashboard | ShiftSentry", robots: { index: false, follow: false } };

import { Suspense } from "react";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { MilestoneSlot } from "@/components/milestones/milestone-slot";
import { requireUser } from "@/lib/auth";
import { getDashboardData } from "@/lib/dashboard";
import { demoDashboardFor } from "@/lib/dashboard-demo";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { getConnectionSummary } from "@/lib/google/connection";
import { hasSyncingJob } from "@/lib/google/shift-sync";
import { GoogleSyncTrigger } from "@/components/google-sync-trigger";
import { SavedToast } from "@/components/saved-toast";
import { SHIFT_SAVED_FLAGS, shiftSavedMessage } from "@/lib/shift-log";
import { getRunningTimer } from "@/lib/shift-timer-server";
import { suggestedClockJob } from "@/lib/shift-timer";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!isSupabaseConfigured()) return <DashboardView data={demoDashboardFor(new Date())} />;
  const profile = await requireUser();
  // The running timer feeds both the cap card (counted as it ticks) and the
  // Clock in card.
  // Whether a job syncs is read beside the connection rather than after it:
  // a cheap head-only count, and one round trip fewer on every visit.
  const google = isGoogleCalendarEnabled();
  const [{ data, milestones, finishedYear }, connection, timer, anySyncing] = await Promise.all([getDashboardData(profile), google ? getConnectionSummary(profile.id) : null, getRunningTimer(profile.id), google ? hasSyncingJob(profile.id) : false]);
  const syncing = connection?.status === "active" && anySyncing;
  // Back from adding or editing a shift that was opened here.
  const saved = shiftSavedMessage(await searchParams);
  // The idle card starts on the job of a shift under way or about to start.
  // This week's shifts are already in hand, so no extra query.
  const weekShifts = data.weekDays.flatMap((day) => day.shifts).map((shift) => ({ id: shift.id, jobId: shift.jobId, startsAt: new Date(shift.startsAt), endsAt: new Date(shift.endsAt) }));
  const clock = { timer, initialJobId: suggestedClockJob(weekShifts, new Date(data.snapshotAt)) };
  return <>{syncing && <GoogleSyncTrigger />}{saved && <SavedToast message={saved} clearParams={SHIFT_SAVED_FLAGS} />}<DashboardView data={data} timer={timer} clock={clock} /><Suspense fallback={null}><MilestoneSlot profile={profile} facts={milestones} finishedYear={finishedYear} /></Suspense></>;
}
