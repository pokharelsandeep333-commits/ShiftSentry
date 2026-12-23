import "server-only";
import { logFailure } from "@/lib/log-failure";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { readGoogleCalendarConfig, type GoogleCalendarConfig } from "./config";
import { GoogleAuthError, refreshAccessToken, revokeToken, type exchangeCode } from "./client";
import { replaceConnection } from "./save-connection";
import { TokenDecryptError, decryptToken, encryptToken, readStoredToken } from "./token-crypto";
import { UNLINKED_SHIFT } from "./unlink";
import { createGoogleReadBudget, readableCalendarIds } from "./read-budget";

const admitGoogleRead = createGoogleReadBudget();

/**
 * The one row per user, read and written through the RLS client as that user.
 * `withCalendarAccess` is the only way callers reach Google: it resolves the
 * flag, the row, a fresh access token and the failure states in one place, so
 * every surface shows the same four outcomes.
 */
/** `unread`: whether there is a connection could not be read. That is not "not connected", which is null. */
export type ConnectionSummary = { googleEmail: string; selectedCalendarIds: string[]; status: "active" | "needs_reconnect" } | { status: "unread" };
export type CalendarAccess<T> = { status: "ok"; value: T } | { status: "disabled" | "not_connected" | "needs_reconnect" | "unavailable" };

const COLUMNS = "user_id,google_email,refresh_token_ciphertext,access_token_ciphertext,access_token_expires_at,selected_calendar_ids,status";

export async function getConnectionSummary(userId: string): Promise<ConnectionSummary | null> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.from("google_calendar_connections").select("google_email,selected_calendar_ids,status").eq("user_id", userId).maybeSingle();
  if (error) {
    logFailure("google.connection", error);
    return { status: "unread" };
  }
  return data ? { googleEmail: data.google_email, selectedCalendarIds: data.selected_calendar_ids, status: data.status === "needs_reconnect" ? "needs_reconnect" : "active" } : null;
}

/** Revokes a stored refresh token. An undecryptable one is nothing we could revoke. */
async function revokeStoredToken(config: GoogleCalendarConfig, userId: string, ciphertext: string) {
  try { await revokeToken(decryptToken(ciphertext, userId, config.encryptionKey)); } catch { /* undecryptable: nothing to revoke */ }
}

/**
 * Stops every sync and forgets Google's identifiers: synced shifts stay as
 * ordinary shifts the user can edit, and no event or calendar id is left behind
 * (a shared calendar's id is often someone's address). Shared by Disconnect and
 * by a reconnect that brings another account.
 */
async function unlinkSyncedShifts(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>, userId: string) {
  // Jobs first. A sync run under way looks at them again before it ends and lets
  // go of what it linked; whatever it linked before that is unlinked here.
  const { error: jobError } = await supabase.from("jobs").update({ google_sync: false, google_sync_ignored: [], google_calendar_id: null, google_whole_calendar: false }).eq("user_id", userId);
  const { error: shiftError } = await supabase.from("shifts").update(UNLINKED_SHIFT).eq("user_id", userId).not("google_event_id", "is", null);
  if (shiftError || jobError) throw new Error("Could not unlink synced shifts.");
}

/**
 * Stores what Google sent back from Connect or Reconnect. `switched` means it
 * was another account than before, so the synced shifts became ordinary ones
 * (the order of the steps, and why, is in save-connection.ts).
 */
export async function saveNewConnection(config: GoogleCalendarConfig, userId: string, tokens: Awaited<ReturnType<typeof exchangeCode>>) {
  const supabase = await createServerSupabaseClient();
  const { data: previous, error: readError } = await supabase.from("google_calendar_connections").select("google_email,selected_calendar_ids,status,refresh_token_ciphertext").eq("user_id", userId).maybeSingle();
  // Without the old row there is no telling whether this is another account.
  if (readError) throw new Error("Could not read the Google connection.");
  return replaceConnection({ previous: previous && { googleEmail: previous.google_email, status: previous.status }, email: tokens.email }, {
    unlinkShifts: () => unlinkSyncedShifts(supabase, userId),
    save: async ({ sameAccount }) => {
      const { error } = await supabase.from("google_calendar_connections").upsert({
        user_id: userId,
        google_email: tokens.email ?? "Google account",
        refresh_token_ciphertext: encryptToken(tokens.refreshToken, userId, config.encryptionKey),
        access_token_ciphertext: encryptToken(tokens.accessToken, userId, config.encryptionKey),
        access_token_expires_at: tokens.expiresAt,
        scopes: tokens.scope.split(/\s+/).filter(Boolean),
        // The same account keeps the calendars already chosen. Another account's
        // calendar ids would only 404, so a different one starts over, and so
        // does the list of events its predecessor's sync could not add.
        ...(sameAccount && previous ? { selected_calendar_ids: previous.selected_calendar_ids } : { selected_calendar_ids: ["primary"], sync_issues: [] }),
        status: "active",
      });
      if (error) throw new Error("Could not save the Google connection.");
    },
    revokeOld: async () => { if (previous) await revokeStoredToken(config, userId, previous.refresh_token_ciphertext); },
    revokeNew: () => revokeToken(tokens.refreshToken),
  });
}

async function markNeedsReconnect(userId: string) {
  const supabase = await createServerSupabaseClient();
  await supabase.from("google_calendar_connections").update({ status: "needs_reconnect", access_token_ciphertext: null, access_token_expires_at: null }).eq("user_id", userId);
}

export async function withCalendarAccess<T>(userId: string, run: (accessToken: string, selectedCalendarIds: string[]) => Promise<T>): Promise<CalendarAccess<T>> {
  const config = readGoogleCalendarConfig();
  if (!config) return { status: "disabled" };
  const supabase = await createServerSupabaseClient();
  const { data: row, error: readError } = await supabase.from("google_calendar_connections").select(COLUMNS).eq("user_id", userId).maybeSingle();
  if (readError) {
    logFailure("google.connection", readError);
    return { status: "unavailable" };
  }
  if (!row) return { status: "not_connected" };
  if (row.status === "needs_reconnect") return { status: "needs_reconnect" };

  try {
    const stored = readStoredToken(row, userId, config.encryptionKey);
    // Every trip to Google passes the shared read budget (read-budget.ts). A
    // token that does not decrypt makes no trip, so it is not counted.
    if (!admitGoogleRead(userId)) return { status: "unavailable" };
    let accessToken = stored.token;
    if (stored.kind === "refresh") {
      const refreshed = await refreshAccessToken(config, stored.token);
      accessToken = refreshed.accessToken;
      await supabase.from("google_calendar_connections").update({
        access_token_ciphertext: encryptToken(refreshed.accessToken, userId, config.encryptionKey),
        access_token_expires_at: refreshed.expiresAt,
        ...(refreshed.refreshToken ? { refresh_token_ciphertext: encryptToken(refreshed.refreshToken, userId, config.encryptionKey) } : {}),
      }).eq("user_id", userId);
    }
    return { status: "ok", value: await run(accessToken, readableCalendarIds(row.selected_calendar_ids)) };
  } catch (error) {
    if (error instanceof GoogleAuthError && error.reason === "invalid_grant") {
      await markNeedsReconnect(userId);
      return { status: "needs_reconnect" };
    }
    // Not the user's problem: a wrong or rotated GOOGLE_TOKEN_ENCRYPTION_KEY
    // fails every row at once. Flipping them all to needs_reconnect would make
    // every user reconnect by hand even after the key is restored.
    if (error instanceof TokenDecryptError) {
      console.error("Stored Google token did not decrypt; check GOOGLE_TOKEN_ENCRYPTION_KEY.");
      return { status: "unavailable" };
    }
    if (error instanceof GoogleAuthError && error.reason === "expired") {
      // Drop the cached access token so the next request refreshes; only an
      // invalid_grant from that refresh means the user has to reconnect.
      await supabase.from("google_calendar_connections").update({ access_token_ciphertext: null, access_token_expires_at: null }).eq("user_id", userId);
      return { status: "unavailable" };
    }
    // The name only: a message can quote a response body, and a Calendar
    // response body is event data, which is never logged.
    console.error("Google Calendar request failed:", error instanceof Error ? error.name : "unknown");
    return { status: "unavailable" };
  }
}

export async function deleteConnection(userId: string) {
  const config = readGoogleCalendarConfig();
  const supabase = await createServerSupabaseClient();
  const { data: row, error: readError } = await supabase.from("google_calendar_connections").select("refresh_token_ciphertext").eq("user_id", userId).maybeSingle();
  // Going on without the row would forget the token and leave Google's access in place.
  if (readError) throw new Error("Could not read the Google connection.");
  if (row && config) await revokeStoredToken(config, userId, row.refresh_token_ciphertext);
  await unlinkSyncedShifts(supabase, userId);
  const { data: deleted, error } = await supabase.from("google_calendar_connections").delete().eq("user_id", userId).select("user_id");
  // RLS that filters out every row reports no error, so a delete that removed
  // nothing has to be caught here or Disconnect would claim success.
  if (error || (row && !deleted?.length)) throw new Error("Could not remove the Google connection.");
}
