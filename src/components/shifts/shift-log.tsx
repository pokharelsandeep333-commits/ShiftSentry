import { formatInTimeZone } from "date-fns-tz";
import { EmptyPage, FirstJobOrShift } from "@/components/first-step";
import { GoogleSyncTrigger } from "@/components/google-sync-trigger";
import { LoadError } from "@/components/load-error";
import { PageIntro } from "@/components/page-header";
import { SavedToast } from "@/components/saved-toast";
import { ShiftDeck } from "@/components/shifts/deck/shift-deck";
import { SyncIssuesNotice } from "@/components/shifts/deck/sync-issues";
import { requireUser } from "@/lib/auth";
import { displayFor } from "@/lib/display-preferences";
import { seriesIdOf, type SyncIssue } from "@/lib/google-sync-plan";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { getSyncIssues, hasSyncingJob } from "@/lib/google/shift-sync";
import type { DeckShift } from "@/lib/shift-deck";
import { LOG_WEEKS, SHIFT_SAVED_FLAGS, isFiltered, logWindow, readAllPages, readLogPlace, readShiftFilters, shiftMinutes, shiftSavedMessage, weekLabel } from "@/lib/shift-log";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { earliestNoteDate, type WeekNote } from "@/lib/week-notes";

type ShiftRow = {
  id: string;
  job_id: string;
  google_event_id: string | null;
  starts_at: string;
  ends_at: string;
  unpaid_break_minutes: number;
  notes: string | null;
  net_cents: number | null;
};

/**
 * The shift log's data: five years of shifts and everything planned, the week
 * notes, the jobs and Google sync's refusals. All of it is read at once and
 * drawn by the browser a few cards at a time, so a month, a year or a filter
 * answers on the press. The address's filters (`?show=`, `?job=`) and place
 * (`?view=`, `?at=`, `?open=`) are only where it opens.
 */
export async function ShiftLog({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const profile = await requireUser();
  const params = await searchParams;
  const saved = shiftSavedMessage(params);
  const filters = readShiftFilters((name) => params[name]);
  const syncing = isGoogleCalendarEnabled() && await hasSyncingJob(profile.id);

  const now = new Date();
  const { currentWeek, firstWeek, startsAt } = logWindow(now, profile.time_zone, profile.week_starts_on, LOG_WEEKS);
  const windowStart = startsAt.toISOString();

  const supabase = await createServerSupabaseClient();
  // No upper bound: scheduled future shifts always belong on this page.
  const [{ data: rows, error: shiftsError }, { count: olderCount, error: olderError }, { data: noteRows, error: notesError }, { data: jobs, error: jobsError }, issues] = await Promise.all([
    readAllPages<ShiftRow, unknown>((from, to) => supabase.from("shifts").select("id,job_id,starts_at,ends_at,unpaid_break_minutes,notes,net_cents,google_event_id").eq("user_id", profile.id).gte("starts_at", windowStart).order("starts_at").order("id").range(from, to)),
    supabase.from("shifts").select("id", { count: "exact", head: true }).eq("user_id", profile.id).lt("starts_at", windowStart),
    supabase.from("week_notes").select("id,week_start,body").eq("user_id", profile.id).gte("week_start", earliestNoteDate(firstWeek)),
    supabase.from("jobs").select("id,name,color,archived_at").eq("user_id", profile.id).order("name"),
    syncing ? getSyncIssues(profile.id) : Promise.resolve([] as SyncIssue[]),
  ]);

  if (shiftsError || olderError || jobsError) return <><PageIntro description="Everything you have worked or scheduled, by week, month or year." /><LoadError what="shifts" /></>;

  // Notes are an addition to the log, not part of it: if they cannot be read
  // the log still renders, without them.
  const notes: WeekNote[] | null = notesError ? null : noteRows ?? [];
  const extras = <>
    {syncing && <GoogleSyncTrigger />}
    {saved && <SavedToast message={saved} clearParams={SHIFT_SAVED_FLAGS} stay />}
  </>;

  if (!rows.length && !olderCount && !isFiltered(filters) && !notes?.length) return <div className="shift-workspace relative">
    {extras}
    <SyncIssuesNotice issues={issues} timeZone={profile.time_zone} />
    <div className="hidden sm:block"><PageIntro description="Everything you have worked or scheduled, by week, month or year." /></div>
    <EmptyPage kind="shift" title="This week" note={`${weekLabel(displayFor(profile), currentWeek)} · your shifts show up here, with their hours and pay`}><FirstJobOrShift job={jobs.find((job) => !job.archived_at)} from="/shifts" /></EmptyPage>
  </div>;

  const localDay = (instant: string | Date) => formatInTimeZone(instant, profile.time_zone, "yyyy-MM-dd");
  const shifts = rows.map((row): DeckShift => ({
    id: row.id, jobId: row.job_id, startsAt: row.starts_at, endsAt: row.ends_at, day: localDay(row.starts_at),
    minutes: shiftMinutes(row), netCents: row.net_cents, unpaidBreakMinutes: row.unpaid_break_minutes, note: row.notes,
    ...(row.google_event_id && { google: seriesIdOf({ id: row.google_event_id }) ? "series" as const : "once" as const }),
  }));

  return <div className="shift-workspace deck-page">
    {extras}
    <ShiftDeck
      shifts={shifts}
      jobs={jobs.map(({ archived_at, ...job }) => ({ ...job, archived: Boolean(archived_at) }))}
      notes={notes}
      clock={{ now: now.toISOString(), today: localDay(now), week: currentWeek, weekStartsOn: profile.week_starts_on }}
      timeZone={profile.time_zone}
      filters={filters}
      place={readLogPlace((name) => params[name])}
      issues={issues}
      olderCount={olderCount ?? 0}
    />
  </div>;
}
