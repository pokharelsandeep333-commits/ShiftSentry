"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { emailLinkFailurePath, readEmailLink } from "@/lib/email-link";
import { NEXT_COOKIE, safeInternalRedirect } from "@/lib/request-origin";
import { acceptancePath } from "@/lib/legal";

/**
 * Ends the session. It does not redirect: the caller (`SignOutButton`, the
 * account menu) leaves with a full page load to `/`, which drops the client
 * router's memory of the signed-in pages; a soft redirect would keep them a
 * Back press away (the router's back/forward cache).
 * `/` is the public landing when signed out (src/proxy.ts rewrites it to
 * /welcome), which is where sign-in now lives.
 */
export async function signOut() {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

/**
 * The button on `/auth/confirm`: spends an emailed link's one-time token with
 * `verifyOtp` and signs the reader in on this device, whichever device asked
 * for the email. A Server Action, so it runs only on that press (a POST, with
 * Next.js's same-origin check), never when a mail scanner opens the link.
 *
 * - A reset (`recovery`) goes to `/reset-password` to choose the password.
 * - A sign-up confirmation goes where the login form was headed (the `next`
 *   cookie, when this is the browser that signed up), through the agreement
 *   if it is not accepted yet, as `/auth/callback` does.
 *
 * Failures (expired, already used, malformed) go back with a generic reason;
 * no Auth error text reaches the page. Supabase only needs to accept the
 * token: no redirect URL is involved, so nothing here reads one from the form.
 */
export async function confirmEmailLink(formData: FormData) {
  const link = readEmailLink({ token_hash: formData.get("token_hash"), type: formData.get("type") });
  if (!link) redirect(emailLinkFailurePath(null));
  if (!isSupabaseConfigured()) redirect("/login?error=auth_configuration");
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.verifyOtp({ type: link.type, token_hash: link.tokenHash });
  if (error) {
    console.error("Email link verification failed.");
    redirect(emailLinkFailurePath(link.type));
  }
  if (link.type === "recovery") redirect("/reset-password");

  const cookieStore = await cookies();
  const remembered = cookieStore.get(NEXT_COOKIE)?.value;
  let decoded: string | null = null;
  try { decoded = remembered ? decodeURIComponent(remembered) : null; } catch { /* A malformed cookie is not a destination. */ }
  if (remembered) cookieStore.set(NEXT_COOKIE, "", { path: "/", maxAge: 0 });
  const next = safeInternalRedirect(decoded);
  const { data: accepted, error: agreementError } = await supabase.rpc("has_current_legal_acceptance");
  // Both pages say which account this is: a link can come from someone else.
  redirect(agreementError || accepted !== true ? acceptancePath(next) : `/auth/signed-in?next=${encodeURIComponent(next)}`);
}
