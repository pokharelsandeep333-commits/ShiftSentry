import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/database.types";
import { publicRequestOrigin } from "@/lib/request-origin";

/**
 * Where a password reset email lands. It signs the reader in with the link's
 * one-time credential and sends them to `/reset-password` to choose the new
 * password. Two link shapes are accepted:
 *
 * - `?code=` from Supabase's default email template (PKCE). The code verifier
 *   is a cookie set by the browser that asked for the email, so this works
 *   only in that same browser.
 * - `?token_hash=&type=recovery` from the recommended custom template, which
 *   works on any device (`verifyOtp`).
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
  const failed = NextResponse.redirect(new URL("/forgot-password?error=link", origin));
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) return NextResponse.redirect(new URL("/login?error=auth_configuration", origin));
  if (!code && !(tokenHash && type === "recovery")) return failed;

  const cookieStore = await cookies();
  const response = NextResponse.redirect(new URL("/reset-password", origin));
  const supabase = createServerClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (values) => values.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
    },
  });
  const { error } = tokenHash
    ? await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash })
    : await supabase.auth.exchangeCodeForSession(code!);
  if (error) {
    console.error("Password reset link failed.");
    return failed;
  }
  return response;
}
