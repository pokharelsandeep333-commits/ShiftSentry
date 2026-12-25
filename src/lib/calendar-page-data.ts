import type { CalendarEvent } from "@/lib/calendar-clash";
import type { CalendarShiftInput } from "@/lib/calendar-layout";
import { calendarRangeKey, type CalendarRange } from "@/lib/calendar-range";
import type { SyncIssue } from "@/lib/google-sync-plan";
import { calendarColorMap, listCalendars, listEvents } from "@/lib/google/client";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { withCalendarAccess } from "@/lib/google/connection";
import { getSyncIssues } from "@/lib/google/shift-sync";
import { must } from "@/lib/must";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export type CalendarGoogleState = "off" | "not_connected" | "needs_reconnect" | "unavailable" | "ok";
export type CalendarLegendEntry = { id: string; name: string; color: string };
type CalendarJob = CalendarLegendEntry & { keyword: string | null; googleColor: number | null; calendarId: string | null; wholeCalendar: boolean };

/** The fast half of the page: the range's shifts and the active jobs. Everything the grid needs to draw. `started` is false until the account has a shift. */
export type CalendarBase = { shifts: CalendarShiftInput[]; jobs: CalendarJob[]; started: boolean };

/**
 * The slow half, Google, which streams in after the grid is on screen. The
 * browser merges `events` with whatever shifts it is showing for `rangeKey`
 * (`buildCalendarItems`), so a refresh that brings new shifts still folds and
 * rings them against the events already known. `colors` is a plain record
 * because a Map does not cross to the browser. `issues` is filled only when a
 * job syncs and Google answered.
 */
export type CalendarGoogleData = { rangeKey: string; status: CalendarGoogleState; events: CalendarEvent[]; colors: Record<string, string>; calendars: CalendarLegendEntry[]; issues: SyncIssue[] };

type Client = Awaited<ReturnType<typeof createServerSupabaseClient>>;

/**
 * The range's shifts through the RLS client, archived jobs excluded like
 * everywhere else. Shared by the page and `/calendar/shifts` (the arrows'
 * prefetch), so a prefetched week is drawn from exactly the read the page
 * makes. Throws on a failed read: an empty grid would read as "nothing
 * scheduled".
 */
export async function readCalendarShifts(supabase: Client, userId: string, range: Pick<CalendarRange, "timeMin" | "timeMax">): Promise<CalendarShiftInput[]> {
  const { data, error } = await supabase.from("shifts").select("id,job_id,net_cents,starts_at,ends_at,unpaid_break_minutes,google_event_id,jobs!inner(name,color,archived_at,google_keyword,google_color,google_calendar_id,google_whole_calendar)").eq("user_id", userId).is("jobs.archived_at", null).lt("starts_at", range.timeMax).gt("ends_at", range.timeMin).order("starts_at").limit(1000);
  if (error) throw new Error("Could not load your shifts.");
  return data.map((row) => ({ id: row.id, jobId: row.job_id, netCents: row.net_cents, jobName: row.jobs.name, keyword: row.jobs.google_keyword, googleColor: row.jobs.google_color, calendarId: row.jobs.google_calendar_id, wholeCalendar: row.jobs.google_whole_calendar, color: row.jobs.color, startsAt: row.starts_at, endsAt: row.ends_at, unpaidBreakMinutes: row.unpaid_break_minutes, linked: row.google_event_id !== null }));
}

/** Shifts and active jobs, run together. The page awaits only this before it draws. */
export async function loadCalendarBase(profile: { id: string }, range: CalendarRange): Promise<CalendarBase> {
  const supabase = await createServerSupabaseClient();
  const [shifts, jobs, { data: any }] = await Promise.all([
    readCalendarShifts(supabase, profile.id, range),
    supabase.from("jobs").select("id,name,color,keyword:google_keyword,googleColor:google_color,calendarId:google_calendar_id,wholeCalendar:google_whole_calendar").eq("user_id", profile.id).is("archived_at", null).order("name"),
    supabase.from("shifts").select("id").eq("user_id", profile.id).limit(1),
  ]);
  return { shifts, jobs: must(jobs, "your jobs"), started: any?.length !== 0 };
}

/**
 * The range's Google events through `withCalendarAccess`: fetched live, held
 * only in this response and the open page, never stored. A month view can hold
 * far more than the clash check's 50 per calendar, so it asks for up to 1,000 at
 * once and reads on when Google says there are more.
 * The calendar list only supplies colours and the rail's legend, so losing it
 * must not lose the events. Declined events are dropped here, since nothing
 * draws them.
 *
 * Never rejects. The page hands this promise to the browser unawaited, and a
 * failure has to arrive as the "unavailable" note every surface already
 * draws, not as an error.
 */
export async function loadCalendarGoogle(profile: { id: string; time_zone: string }, range: CalendarRange, syncing: Promise<boolean>): Promise<CalendarGoogleData> {
  const rangeKey = calendarRangeKey(range);
  const none = (status: CalendarGoogleState): CalendarGoogleData => ({ rangeKey, status, events: [], colors: {}, calendars: [], issues: [] });
  try {
    if (!isGoogleCalendarEnabled()) return none("off");
    const access = await withCalendarAccess(profile.id, async (token, calendarIds) => {
      const [events, calendars] = await Promise.all([listEvents(token, calendarIds, { timeMin: range.timeMin, timeMax: range.timeMax }, profile.time_zone, { pageSize: 1_000, morePages: 5 }), listCalendars(token).catch(() => [])]);
      const selected = new Set(calendarIds);
      const shown = calendars.filter((calendar) => selected.has(calendar.id) || (calendar.primary && selected.has("primary"))).map((calendar) => ({ id: calendar.id, name: calendar.summary, color: calendar.color }));
      return { events: events.filter((event) => !event.declined), colors: Object.fromEntries(calendarColorMap(calendars)), calendars: shown };
    });
    if (access.status !== "ok") return none(access.status === "disabled" ? "off" : access.status);
    const issues = await syncing.catch(() => false) ? await getSyncIssues(profile.id).catch(() => []) : [];
    return { rangeKey, status: "ok", ...access.value, issues };
  } catch {
    return none("unavailable");
  }
}
