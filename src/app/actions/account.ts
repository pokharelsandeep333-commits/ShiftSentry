"use server";

import { redirect } from "next/navigation";
import { requireAccount } from "@/lib/auth";
import { accountDeletionSchema, hasRecentAuthentication, legalAcceptanceSchema, legalDestination } from "@/lib/legal";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/lib/supabase/server";
import { createRateLimiter } from "@/lib/rate-limit";
import { logFailure } from "@/lib/log-failure";
import { deleteAccountSafely } from "@/lib/account-deletion";
import { revokeStoredCalendarToken } from "@/lib/google/revoke-stored";
import type { FormActionState } from "@/lib/form-state";
import { profileSettingsSchema } from "@/lib/validation";
import { forgetSession } from "@/lib/session-cache";

const allowAccept = createRateLimiter({ limit: 10, windowMs: 60_000 });
const allowDelete = createRateLimiter({ limit: 3, windowMs: 15 * 60_000 });

/** The zone the database gives every new account (202608200001). */
const STARTING_TIME_ZONE = "America/Chicago";

type Supabase = Awaited<ReturnType<typeof createServerSupabaseClient>>;

/** An account with no job has not been set up. A read that fails counts as one that has. */
async function isNewAccount(supabase: Supabase, userId: string) {
  const { count, error } = await supabase.from("jobs").select("id", { count: "exact", head: true }).eq("user_id", userId);
  return !error && count === 0;
}

/**
 * A new account starts in its device's time zone. Every new account passes
 * through the agreement, so this is where the browser says which one that is.
 * Only while there is nothing yet that a different zone would move: an account
 * with a job, or with a zone of its own, keeps what it has. Best effort, since
 * the setup and Settings have the same choice.
 */
async function startInDeviceZone(supabase: Supabase, profile: { id: string; time_zone: string }, value: FormDataEntryValue | null) {
  const zone = profileSettingsSchema.shape.timeZone.safeParse(value);
  if (!zone.success || zone.data === profile.time_zone || profile.time_zone !== STARTING_TIME_ZONE) return;
  const { error } = await supabase.from("profiles").update({ time_zone: zone.data }).eq("id", profile.id).eq("time_zone", STARTING_TIME_ZONE);
  if (error) logFailure("account.time-zone", error);
}

export async function acceptLegalTerms(_previous: FormActionState, form: FormData): Promise<FormActionState> {
  const profile = await requireAccount();
  const parsed = legalAcceptanceSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: parsed.error.issues[0].message };
  if (!allowAccept(profile.id)) return { message: "Too many attempts. Wait a minute and try again." };
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc("accept_legal_terms", { p_version: parsed.data.version, p_agreed: true, p_eligible: true });
  if (error) {
    logFailure("legal.accept", error);
    return { message: "We could not record acceptance. Reload to check for updated Terms, or contact support." };
  }
  const isNew = await isNewAccount(supabase, profile.id);
  if (isNew) await startInDeviceZone(supabase, profile, form.get("timeZone"));
  forgetSession(profile.id);
  const next = legalDestination(typeof form.get("next") === "string" ? String(form.get("next")) : null);
  // Someone who came for a page of their own, such as a game invite, goes there. The Overview offers the setup too.
  redirect(isNew && next === "/" ? "/setup" : next);
}

export async function deleteOwnAccount(_previous: FormActionState, form: FormData): Promise<FormActionState> {
  const parsed = accountDeletionSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: parsed.error.issues[0].message };
  const supabase = await createServerSupabaseClient();
  // Auth confirms that this user still exists. getClaims verifies AMR; never
  // trust user-editable metadata, request IDs, or a token's refreshed iat.
  const [{ data: { user }, error: userError }, { data: verified, error: claimsError }] = await Promise.all([supabase.auth.getUser(), supabase.auth.getClaims()]);
  if (userError || !user || claimsError || verified?.claims.sub !== user.id) return { message: "Sign in again before deleting your account." };
  if (!hasRecentAuthentication(verified.claims)) return { message: "For your safety, sign out and sign in again, then return here within 10 minutes." };
  if (!allowDelete(user.id)) return { message: "Too many deletion attempts. Wait 15 minutes or contact support." };
  const { data: session } = await supabase.auth.getSession();
  if (!session.session?.access_token) return { message: "Sign in again before deleting your account." };
  const token = session.session.access_token;
  const admin = createAdminSupabaseClient();
  const result = await deleteAccountSafely({
    lock: async () => {
      const { error } = await admin.rpc("prepare_account_deletion", { p_user_id: user.id });
      forgetSession(user.id);
      if (error) throw error;
    },
    revokeSessions: async () => {
      const { error } = await admin.auth.admin.signOut(token, "global");
      if (error) throw error;
    },
    revokeCalendar: () => revokeStoredCalendarToken(admin, user.id),
    deleteAccount: async () => {
      const { error } = await admin.auth.admin.deleteUser(user.id, false);
      if (error) throw error;
    },
  });
  if (result.status !== "deleted") return { message: result.message };
  // Local cookie removal cannot undo a successful server-side deletion.
  try { await supabase.auth.signOut({ scope: "local" }); } catch { /* The Auth user no longer exists. */ }
  redirect("/account-deleted");
}
