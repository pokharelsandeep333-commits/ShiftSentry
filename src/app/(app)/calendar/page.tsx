export const metadata = { title: "Calendar | ShiftSentry" };

import { CalendarBoard } from "@/components/calendar/calendar-board";
import { CalendarViewMemory } from "@/components/calendar/calendar-view-memory";
import { SavedToast } from "@/components/saved-toast";
import { requireUser } from "@/lib/auth";
import { loadCalendarBase, loadCalendarGoogle } from "@/lib/calendar-page-data";
import { resolveCalendarRange } from "@/lib/calendar-range";
import { hasSyncingJob } from "@/lib/google/shift-sync";
import { SHIFT_SAVED_FLAGS, shiftSavedMessage } from "@/lib/shift-log";

export const dynamic = "force-dynamic";

/**
 * Week or month of the viewer's shifts, with Google events alongside when
 * connected. The view and the date live in the URL, so refresh, back and a
 * shared link all land on the same range; the grid is desktop-only and phones
 * get the same items as a list.
 *
 * The page waits only for the shifts, the jobs and whether a job syncs. Google
 * starts at the same moment but is handed to the board as a promise, so a slow
 * or failing Google read never holds the grid back (`CalendarBoard`).
 *
 * Laid out after Google Calendar: on a desktop the page is exactly one screen
 * tall -- it pulls in most of the shell's bottom padding, leaving the heading
 * row above it and 1rem below, 5.5rem in all -- and the grid takes
 * whatever the toolbar leaves, scrolling its hours inside rather than the page.
 * From `xl` a rail on the left holds Add shift, a month picker and the colour
 * legend; narrower, the grid keeps the width (adding is by tapping a slot or day,
 * or Add shift on the Shifts page).
 * The rail comes after the grid in the DOM, so the keyboard meets the grid first.
 */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [profile, params] = await Promise.all([requireUser(), searchParams]);
  const view = typeof params.view === "string" ? params.view : undefined;
  const date = typeof params.date === "string" ? params.date : undefined;
  const now = new Date();
  const range = resolveCalendarRange({ view, date }, now, profile.time_zone, profile.week_starts_on);
  const saved = shiftSavedMessage(params);
  const syncingRead = hasSyncingJob(profile.id);
  const google = loadCalendarGoogle(profile, range, syncingRead);
  const [base, syncing] = await Promise.all([loadCalendarBase(profile, range), syncingRead]);

  return <>
    {saved && <SavedToast message={saved} clearParams={SHIFT_SAVED_FLAGS} />}
    <CalendarViewMemory view={range.view} explicit={view === "week" || view === "month"} date={date} />
    <CalendarBoard range={range} base={base} google={google} timeZone={profile.time_zone} weekStartsOn={profile.week_starts_on} syncing={syncing} serverNow={now.getTime()} />
  </>;
}
