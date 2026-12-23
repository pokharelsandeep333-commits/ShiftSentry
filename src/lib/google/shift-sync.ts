import "server-only";
import { workForUnchangedJobs, type LinkedShift, type SyncIssue, type SyncJob } from "@/lib/google-sync-plan";
import { logFailure } from "@/lib/log-failure";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { applyPlan } from "./apply-plan";
import { supabaseShiftWrites } from "./shift-writes";
import { readSyncWork, type FindLinked } from "./sync-work";
import { SYNC_LIMITS, SyncBudget } from "./sync-budget";
import { isGoogleCalendarEnabled } from "./config";
import { withCalendarAccess, type CalendarAccess } from "./connection";
import { UNLINKED_SHIFT } from "./unlink";

/**
 * One sync run for one user: load the jobs that sync and their shifts in the
 * window, read Google, plan (google-sync-plan.ts), confirm with Google each
 * upcoming synced shift whose event went missing, then apply everything one
 * shift at a time (apply-plan.ts). A write the database refuses becomes an
 * issue for the Calendar page.
 *
 * A run does what fits its budget (sync-budget.ts) and leaves the rest to the
 * next one, which starts from the shifts as they are then. So a run may stop
 * anywhere: nothing it leaves behind has to be put right by hand.
 *
 * The run is claimed through `claim_google_shift_sync`, which admits one run
 * per five minutes (thirty seconds for "Sync now") from a table the user cannot
 * write, so two tabs cannot both run it and nobody can reset the clock.
 */
const WINDOW_BACK_MS = 14 * 24 * 60 * 60_000;
const WINDOW_AHEAD_MS = 56 * 24 * 60 * 60_000;

/**
 * `changed`: shifts added, moved, linked, unlinked or removed. `issuesChanged`:
 * the list of events that could not be added is not what it was, so a page that
 * shows it is out of date. `unread`: calendars Google did not give in full.
 * `more`: some work is left for the next run.
 */
export type SyncResult = { status: "ok" | "skipped" | Exclude<CalendarAccess<unknown>["status"], "ok">; changed: number; issuesChanged: boolean; unread: number; more: boolean };

const nothing = (status: SyncResult["status"]): SyncResult => ({ status, changed: 0, issuesChanged: false, unread: 0, more: false });

const SHIFT_COLUMNS = "id,job_id,starts_at,ends_at,google_calendar_id,google_event_id,google_adopted,google_former_event_id,google_made";
type ShiftRow = { id: string; job_id: string; starts_at: string; ends_at: string; google_calendar_id: string | null; google_event_id: string | null; google_adopted: boolean; google_former_event_id: string | null; google_made: boolean };
const linkedShift = (row: ShiftRow): LinkedShift => ({ id: row.id, jobId: row.job_id, startsAt: row.starts_at, endsAt: row.ends_at, calendarId: row.google_calendar_id, eventId: row.google_event_id, adopted: row.google_adopted, formerEventId: row.google_former_event_id, made: row.google_made });

type Client = Awaited<ReturnType<typeof createServerSupabaseClient>>;

/** The active jobs by name, so a run is the same whatever order the database keeps them in. Null when they could not be read. */
async function readJobs(supabase: Client, userId: string): Promise<SyncJob[] | null> {
  const { data, error } = await supabase.from("jobs").select("id,name,google_keyword,google_color,google_calendar_id,google_whole_calendar,google_sync,google_sync_ignored,usual_unpaid_break_minutes").eq("user_id", userId).is("archived_at", null).order("name").order("id").abortSignal(AbortSignal.timeout(3_000));
  if (error) return null;
  return data.map((job) => ({ id: job.id, name: job.name, keyword: job.google_keyword, googleColor: job.google_color, calendarId: job.google_calendar_id, wholeCalendar: job.google_whole_calendar, sync: job.google_sync, ignored: job.google_sync_ignored, usualUnpaidBreakMinutes: job.usual_unpaid_break_minutes }));
}

/**
 * Lets go of shifts linked for a job that no longer syncs. Turning sync off
 * unlinks them itself, but a run under way at that moment can still add one,
 * and it would say it follows Google for good. Every run ends with this, so it
 * also clears what a run that was cut off left behind.
 */
async function unlinkJobsNotSyncing(supabase: Client, userId: string) {
  const off = (await readJobs(supabase, userId))?.filter((job) => !job.sync).map((job) => job.id) ?? [];
  if (off.length === 0) return 0;
  const { data } = await supabase.from("shifts").update(UNLINKED_SHIFT).eq("user_id", userId).in("job_id", off).not("google_event_id", "is", null).select("id").abortSignal(AbortSignal.timeout(3_000));
  return data?.length ?? 0;
}

const issueList = (value: unknown): SyncIssue[] => (Array.isArray(value) ? value : []).filter((issue): issue is SyncIssue => typeof issue === "object" && issue !== null && typeof (issue as SyncIssue).reason === "string" && typeof (issue as SyncIssue).startsAt === "string");
/** Field by field, because the database gives the fields back in its own order. */
const issuesKey = (issues: SyncIssue[]) => JSON.stringify(issues.map((issue) => [issue.jobName, issue.startsAt, issue.endsAt, issue.reason]));

export async function syncGoogleShifts(profile: { id: string; time_zone: string }, { force = false } = {}): Promise<SyncResult> {
  if (!isGoogleCalendarEnabled()) return nothing("disabled");
  const supabase = await createServerSupabaseClient();
  const { data: connection, error: readError } = await supabase.from("google_calendar_connections").select("status,selected_calendar_ids,sync_issues").eq("user_id", profile.id).maybeSingle();
  if (readError) {
    logFailure("google.sync", readError);
    return nothing("unavailable");
  }
  if (!connection) return nothing("not_connected");
  if (connection.status === "needs_reconnect") return nothing("needs_reconnect");

  const { data: claimed } = await supabase.rpc("claim_google_shift_sync", { p_force: force });
  if (!claimed) return nothing("skipped");
  const now = new Date();
  const selected = connection.selected_calendar_ids;
  const shownIssues = issueList(connection.sync_issues);
  const saveIssues = async (issues: SyncIssue[]) => {
    await supabase.from("google_calendar_connections").update({ sync_issues: issues }).eq("user_id", profile.id).abortSignal(AbortSignal.timeout(3_000));
    return issuesKey(issues) !== issuesKey(shownIssues);
  };

  const allJobs = await readJobs(supabase, profile.id);
  if (!allJobs) return nothing("unavailable");
  const jobs = allJobs.filter((job) => job.sync).slice(0, SYNC_LIMITS.jobs);
  if (jobs.length === 0) return { ...nothing("ok"), issuesChanged: await saveIssues([]) };

  const range = { timeMin: new Date(now.getTime() - WINDOW_BACK_MS).toISOString(), timeMax: new Date(now.getTime() + WINDOW_AHEAD_MS).toISOString() };
  const jobIds = jobs.map((job) => job.id);
  const { data: shiftRows, error: shiftError } = await supabase.from("shifts").select(SHIFT_COLUMNS).eq("user_id", profile.id).in("job_id", jobIds).gt("ends_at", range.timeMin).lt("starts_at", range.timeMax).order("starts_at");
  if (shiftError) return nothing("unavailable");
  const shifts = shiftRows.map(linkedShift);
  // Best effort: without an answer, such an event is reported as already logged.
  const findLinked: FindLinked = async (eventIds) => {
    const groups = Array.from({ length: Math.ceil(Math.min(eventIds.length, SYNC_LIMITS.writes) / 50) }, (_, group) => eventIds.slice(group * 50, group * 50 + 50));
    const found = await Promise.all(groups.map((ids) => supabase.from("shifts").select(SHIFT_COLUMNS).eq("user_id", profile.id).in("job_id", jobIds).in("google_event_id", ids).abortSignal(AbortSignal.timeout(3_000))));
    return found.flatMap(({ data }) => data ?? []).map(linkedShift);
  };

  const budget = new SyncBudget();
  const access = await withCalendarAccess(profile.id, (token) => readSyncWork(token, selected, jobs, shifts, range, profile.time_zone, now, budget, findLinked));
  if (access.status !== "ok") return nothing(access.status);

  // Google took its time. Whatever changed here meanwhile wins.
  const current = await readJobs(supabase, profile.id);
  if (!current) return nothing("unavailable");
  const work = workForUnchangedJobs(access.value, jobs, current);
  const applied = await applyPlan(supabaseShiftWrites(supabase, profile.id, new Date()), budget, jobs, work, now);
  const unlinked = await unlinkJobsNotSyncing(supabase, profile.id);
  return {
    status: "ok",
    changed: applied.changed + unlinked,
    issuesChanged: await saveIssues(applied.issues.slice(0, 20)),
    unread: access.value.unread,
    more: applied.more || access.value.more || work.dropped,
  };
}

/** The last sync's refused shifts, for the Calendar page. */
export async function getSyncIssues(userId: string): Promise<SyncIssue[]> {
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.from("google_calendar_connections").select("sync_issues").eq("user_id", userId).maybeSingle();
  return issueList(data?.sync_issues);
}

/** Whether any active job syncs, so pages only start a sync that can do something. */
export async function hasSyncingJob(userId: string) {
  const supabase = await createServerSupabaseClient();
  const { count } = await supabase.from("jobs").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("google_sync", true).is("archived_at", null);
  return (count ?? 0) > 0;
}
