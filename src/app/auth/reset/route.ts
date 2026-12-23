import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/database.types";
import { SESSION_COOKIE } from "@/lib/supabase/session-cookie";
import { publicRequestOrigin } from "@/lib/request-origin";
import { limitedFetch } from "@/lib/limited-fetch";
import { confirmPagePath, emailLinkFailurePath, isRecovery, readEmailLink } from "@/lib/email-link";

/**
 * The older landing for password reset emails. New emails link to
 * `/auth/confirm` (`src/lib/email-link.ts`); this stays for links already sent
 * and for a template that has not been changed yet.
 *
 * - `?token_hash=&type=recovery` (the first custom template) is never verified
 *   here. Mail scanners open links before the reader does, and verifying on
 *   that GET spent the one-time token. It is passed to `/auth/confirm`, which
 *   waits for the reader's press. A redirect does not touch the token.
 * - `?code=` from Supabase's default template (PKCE) is exchanged here, as
 *   before. The code verifier is a cookie in the browser that asked for the
 *   email, so a scanner's visit fails without using the code, and the link
 *   works only in that same browser.
 *
 * The destination is fixed, so nothing here reads a redirect from the URL. Like
 * `/auth/callback`, the origin comes from `publicRequestOrigin` because Nginx
 * terminates TLS in production. Any failure goes back to `/forgot-password`
 * with a generic reason; no Auth error text reaches the page.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = publicRequestOrigin(request);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const failed = NextResponse.redirect(new URL(emailLinkFailurePath("recovery"), origin));
  if (tokenHash || type) {
    const link = readEmailLink({ token_hash: tokenHash, type });
    return link && isRecovery(link) ? NextResponse.redirect(new URL(confirmPagePath(link), origin), 303) : failed;
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) return NextResponse.redirect(new URL("/login?error=auth_configuration", origin));
  if (!code) return failed;

  const cookieStore = await cookies();
  const response = NextResponse.redirect(new URL("/reset-password", origin));
  const supabase = createServerClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    global: { fetch: limitedFetch() },
    cookieOptions: SESSION_COOKIE,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (values) => values.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
    },
  });
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("Password reset link failed.");
    return failed;
  }
  return response;
}
