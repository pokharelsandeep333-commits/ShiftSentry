"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listCalendars } from "@/lib/google/client";
import { deleteConnection, withCalendarAccess } from "@/lib/google/connection";
import type { FieldErrors, SavedFormState } from "@/lib/form-state";
import { fileIssues } from "@/lib/form-input";
import { logFailure } from "@/lib/log-failure";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { jobGoogleSettingsSchema, WHOLE_PRIMARY_CALENDAR_MESSAGE } from "@/lib/validation";
import { isGoogleCalendarEnabled } from "@/lib/google/config";
import { UNLINKED_SHIFT } from "@/lib/google/unlink";
import { googleEventColorName } from "@/lib/google-event-colors";

function failed(area: string, error: unknown, message: string): SavedFormState {
  logFailure(area, error);
  return { message, savedAt: null };
}

/** Keeps only ids present in the user's live Google calendar list; "primary" stays valid as Google's alias. */
export async function saveCalendarSelection(_previous: SavedFormState, formData: FormData): Promise<SavedFormState> {
  const profile = await requireUser();
  const requested = formData.getAll("calendarId").filter((value): value is string => typeof value === "string");
  const access = await withCalendarAccess(profile.id, (token) => listCalendars(token));
  if (access.status === "needs_reconnect") {
    // Access was revoked or expired: the card has to swap the picker for Reconnect.
    revalidatePath("/settings");
    return { message: "Google Calendar needs reconnecting. Use Reconnect above.", savedAt: null };
  }
  if (access.status !== "ok") return { message: "Couldn't reach Google Calendar. Try again in a moment.", savedAt: null };
  const known = new Set(access.value.map((calendar) => calendar.id));
  const primaryId = access.value.find((calendar) => calendar.primary)?.id;
  const selected = [...new Set(requested.map((id) => (id === primaryId ? "primary" : id)))].filter((id) => id === "primary" || known.has(id)).slice(0, 25);
  if (selected.length === 0) return { message: "Choose at least one calendar.", savedAt: null };
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("google_calendar_connections").update({ selected_calendar_ids: selected }).eq("user_id", profile.id);
  if (error) return failed("calendar.selection", error, "Couldn't save your calendars. Try again.");
  revalidatePath("/");
  revalidatePath("/settings");
  return { message: "", savedAt: Date.now() };
}

export async function disconnectGoogleCalendar() {
  const profile = await requireUser();
  await deleteConnection(profile.id);
  revalidatePath("/");
  revalidatePath("/settings");
  redirect("/settings?saved=google-disconnected");
}

/**
 * A job's Google Calendar settings. A named calendar must be one of the user's
 * live calendars (the primary one is stored as Google's "primary" alias, which
 * is how the calendar picker and the sync fetch it). Turning sync off detaches
 * the job's synced shifts -- they stay, as ordinary shifts -- and forgets the
 * events the user had deleted.
 */
export async function saveJobGoogleSettings(_previous: SavedFormState, formData: FormData): Promise<SavedFormState> {
  const profile = await requireUser();
  if (!isGoogleCalendarEnabled()) return { message: "Google Calendar isn't available right now.", savedAt: null };
  const parsed = jobGoogleSettingsSchema.safeParse({ jobId: formData.get("jobId"), keyword: formData.get("keyword"), googleColor: formData.get("googleColor"), calendarId: formData.get("calendarId"), wholeCalendar: formData.get("wholeCalendar"), sync: formData.get("sync") });
  if (!parsed.success) {
    const fieldErrors: FieldErrors = {};
    const message = fileIssues(parsed.error.issues, { keyword: "keyword", googleColor: "googleColor", calendarId: "calendarId", wholeCalendar: "wholeCalendar" }, fieldErrors);
    return { message: message || (Object.keys(fieldErrors).length ? "" : "Check the Google Calendar settings."), savedAt: null, fieldErrors };
  }
  const { jobId, keyword, googleColor, wholeCalendar, sync } = parsed.data;
  let calendarId = parsed.data.calendarId;
  if (calendarId && calendarId !== "primary") {
    const access = await withCalendarAccess(profile.id, (token) => listCalendars(token));
    if (access.status !== "ok") return { message: "Couldn't reach Google Calendar to check that calendar. Try again.", savedAt: null };
    const match = access.value.find((calendar) => calendar.id === calendarId);
    if (!match) return { message: "", savedAt: null, fieldErrors: { calendarId: "Choose one of your Google calendars." } };
    if (match.primary) calendarId = "primary";
  }
  // The primary calendar can also arrive under its real id; it is "primary" by now.
  if (wholeCalendar && calendarId === "primary") return { message: "", savedAt: null, fieldErrors: { wholeCalendar: WHOLE_PRIMARY_CALENDAR_MESSAGE } };

  const supabase = await createServerSupabaseClient();
  const { data: job, error: jobError } = await supabase.from("jobs").select("id,google_sync").eq("id", jobId).eq("user_id", profile.id).maybeSingle();
  if (jobError) return failed("calendar.job", jobError, "Couldn't save the Google Calendar settings. Try again.");
  if (!job) return { message: "This job could not be found.", savedAt: null };
  if (wholeCalendar) {
    // Two jobs taking every event of one calendar would split it by job name. Archived jobs don't sync, so they don't count.
    const { data: rival, error: rivalError } = await supabase.from("jobs").select("name").eq("user_id", profile.id).eq("google_calendar_id", calendarId ?? "").eq("google_whole_calendar", true).is("archived_at", null).neq("id", jobId).limit(1).maybeSingle();
    if (rivalError) return failed("calendar.job", rivalError, "Couldn't save the Google Calendar settings. Try again.");
    if (rival) return { message: "", savedAt: null, fieldErrors: { wholeCalendar: `${rival.name} already takes every event in this calendar. Turn it off there first, or use a title keyword.` } };
  }
  if (googleColor !== null) {
    // Two jobs claiming one colour would split its events by job name. Archived jobs don't sync, so they don't count.
    const { data: rival, error: rivalError } = await supabase.from("jobs").select("name").eq("user_id", profile.id).eq("google_color", googleColor).is("archived_at", null).neq("id", jobId).limit(1).maybeSingle();
    if (rivalError) return failed("calendar.job", rivalError, "Couldn't save the Google Calendar settings. Try again.");
    if (rival) return { message: "", savedAt: null, fieldErrors: { googleColor: `${rival.name} already uses ${googleEventColorName(googleColor)}. Choose another color, or change it there first.` } };
  }
  const turningOff = job.google_sync && !sync;
  if (turningOff) {
    const { error: detachError } = await supabase.from("shifts").update(UNLINKED_SHIFT).eq("job_id", jobId).eq("user_id", profile.id).not("google_event_id", "is", null);
    if (detachError) return failed("calendar.detach", detachError, "Couldn't turn off sync. Try again.");
  }
  const { error } = await supabase.from("jobs").update({ google_keyword: keyword, google_color: googleColor, google_calendar_id: calendarId, google_whole_calendar: wholeCalendar, google_sync: sync, ...(turningOff ? { google_sync_ignored: [] } : {}) }).eq("id", jobId).eq("user_id", profile.id);
  if (error) return failed("calendar.job", error, "Couldn't save the Google Calendar settings. Try again.");
  // Again now that the job is off: a sync run under way may have linked a shift
  // since the first time. After this it no longer can (shift-sync.ts).
  if (!sync) {
    const { error: lateError } = await supabase.from("shifts").update(UNLINKED_SHIFT).eq("job_id", jobId).eq("user_id", profile.id).not("google_event_id", "is", null);
    if (lateError) return failed("calendar.detach", lateError, "Couldn't turn off sync completely. Try again.");
  }
  revalidatePath("/"); revalidatePath("/jobs"); revalidatePath(`/jobs/${jobId}`); revalidatePath(`/jobs/${jobId}/settings`); revalidatePath("/calendar"); revalidatePath("/shifts");
  return { message: "", savedAt: Date.now() };
}
