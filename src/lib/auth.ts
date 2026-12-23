import "server-only";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createAdminSupabaseClient, createServerSupabaseClient } from "@/lib/supabase/server";
import { acceptancePath, signInPath } from "./legal";
import { SESSION_HEADER, SIGN_IN_UNREACHABLE_HEADER, decodeSessionProfile, type SessionProfile as Profile } from "./session-context";
import { hasCurrentLegalAcceptance } from "./legal-server";
import { headers } from "next/headers";
import { isAllowlisted, parseAdminAllowlist } from "./admin-allowlist";
import { forgetSession, readCachedSession } from "./session-cache";
import { missingDashboardOptionsColumn } from "./dashboard-options";

const ACCOUNT_UNREADABLE = "We could not load your account. Please try again.";
const LEGACY_PROFILE_COLUMNS = "id,email,display_name,role,time_zone,week_starts_on,date_format,time_format,hours_format,dashboard_cards,global_weekly_limit_minutes,disabled_at,deletion_pending_at";
const PROFILE_COLUMNS = `${LEGACY_PROFILE_COLUMNS},dashboard_options` as const;

function allowlisted(email: string) {
  return isAllowlisted(email, parseAdminAllowlist(process.env.ADMIN_EMAIL_ALLOWLIST));
}

/**
 * Memoised for the request. A layout, its page, and any helper they share all
 * ask for the profile; without `cache` that is one JWT verification and one
 * `profiles` round trip each.
 *
 * `getClaims` rather than `getUser`: with asymmetric JWT signing keys it
 * verifies the token locally against a cached JWKS instead of calling
 * `/auth/v1/user` on every render. On a project still signing with the
 * symmetric secret it falls back to exactly the `getUser` call this replaced,
 * so it is never slower and never less strict. `getSession` would be neither --
 * it trusts the cookie unverified.
 */
export const getSignedInProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createServerSupabaseClient();
  // Not signed in and "couldn't check" are different answers: only the first
  // may send someone to the sign-in page.
  if ((await headers()).has(SIGN_IN_UNREACHABLE_HEADER)) throw new Error(ACCOUNT_UNREADABLE);
  const { data: claimsResult, error: claimsError } = await supabase.auth.getClaims();
  if (isAuthRetryableFetchError(claimsError)) throw claimsError;
  const user = claimsResult?.claims ? { id: claimsResult.claims.sub, email: claimsResult.claims.email } : null;
  if (!user?.email) return null;
  const userId = user.id;

  async function loadProfile() {
    const result = await supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).maybeSingle();
    // Local development can run newer code against the previous database schema.
    if (missingDashboardOptionsColumn(result.error)) {
      return supabase.from("profiles").select(LEGACY_PROFILE_COLUMNS).eq("id", userId).maybeSingle();
    }
    return result;
  }

  // The proxy already read this profile in get_session_context, for this
  // verified user, on workspace paths (session-context.ts). Otherwise read it.
  const requestHeaders = await headers();
  let profile: Profile | null = decodeSessionProfile(requestHeaders.get(SESSION_HEADER), user.id);
  // A Server Action can invalidate the profile before the layout renders again
  // on the very same request. Its forwarded header still predates the save.
  if (!profile || !readCachedSession(user.id)) {
    const { data: initialProfile, error: profileError } = await loadProfile();
    if (profileError) throw new Error(ACCOUNT_UNREADABLE);
    profile = initialProfile as Profile | null;
  }

  if (!profile) {
    // Re-check with Auth before recreating a profile: a deleted account's JWT
    // can still verify cryptographically until its expiry.
    const { data: { user: liveUser }, error: liveUserError } = await supabase.auth.getUser();
    if (isAuthRetryableFetchError(liveUserError)) throw liveUserError;
    if (!liveUser) return null;
    const { error } = await supabase.rpc("restore_own_profile");
    if (error) throw error;
    const result = await loadProfile();
    if (result.error || !result.data) throw new Error(ACCOUNT_UNREADABLE);
    profile = result.data;
  }

  // The allowlist grants the role and takes it back (admin-allowlist.ts): an
  // ADMIN whose email has left the list is demoted here, so the app and the
  // audit-log RLS, which both read the stored role, agree it is gone.
  const listed = allowlisted(user.email);
  const role = listed && !profile.deletion_pending_at ? "ADMIN" : profile.role === "ADMIN" && !listed ? "USER" : profile.role;
  if (role !== profile.role) {
    const admin = createAdminSupabaseClient();
    forgetSession(user.id);
    const updateProfile = admin.from("profiles").update({ role }).eq("id", user.id);
    const { data, error } = profile.dashboard_options === undefined
      ? await updateProfile.select(LEGACY_PROFILE_COLUMNS).single()
      : await updateProfile.select(PROFILE_COLUMNS).single();
    if (error) throw error;
    profile = data;
  }
  return profile as Profile;
});

/** Account rights deliberately do not require Terms acceptance or an enabled workspace. */
export async function requireAccount() {
  const profile = await getSignedInProfile();
  // Back to this page once signed in: a session can end while someone is reading it.
  if (!profile) redirect(signInPath((await headers()).get("x-shiftsentry-path")));
  return profile;
}

export async function requireUser() {
  const profile = await requireAccount();
  if (profile.deletion_pending_at) redirect("/account?deletion=pending");
  if (profile.disabled_at) redirect("/account-disabled");
  const requestHeaders = await headers();
  // The proxy sets SESSION_HEADER only once this user's agreement has passed
  // for this request (session-context.ts); otherwise ask the database.
  const acceptedUpstream = decodeSessionProfile(requestHeaders.get(SESSION_HEADER), profile.id) !== null;
  if (!acceptedUpstream && !await hasCurrentLegalAcceptance()) redirect(acceptancePath(requestHeaders.get("x-shiftsentry-path")));
  return profile;
}

export async function requireAdmin() {
  const profile = await requireUser();
  if (profile.role !== "ADMIN") redirect("/");
  return profile;
}
