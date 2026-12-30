import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { SESSION_COOKIE } from "@/lib/supabase/session-cookie";
import { contentSecurityPolicy, createNonce } from "@/lib/content-security-policy";
import { turnstileSiteKey } from "@/lib/turnstile";
import { safeInternalRedirect } from "@/lib/request-origin";
import { limitedFetch } from "@/lib/limited-fetch";
import { acceptancePath } from "@/lib/legal";
import { cacheSession, readCachedSession, sessionMark } from "@/lib/session-cache";
import { SESSION_HEADER, SIGN_IN_UNREACHABLE_HEADER, decodeSessionProfile, encodeSessionProfile, type SessionProfile } from "@/lib/session-context";

export async function proxy(request: NextRequest) {
  // Set on the request so Next.js can find the nonce while it renders, and on
  // the response so the browser enforces it. `set`, not `append`: a client that
  // sends its own `x-nonce` must not get to choose the value.
  const nonce = createNonce();
  const csp = contentSecurityPolicy({ nonce, supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL, development: process.env.NODE_ENV === "development", turnstile: Boolean(turnstileSiteKey()) });
  request.headers.set("x-nonce", nonce);
  request.headers.set("Content-Security-Policy", csp);
  // Overwrite any caller-supplied value; guards use this only for a safe return path.
  request.headers.set("x-shiftsentry-path", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  // Set below only once this request's agreement check has passed, so a
  // client-sent value never survives (see SESSION_HEADER).
  request.headers.delete(SESSION_HEADER);
  request.headers.delete(SIGN_IN_UNREACHABLE_HEADER);

  const response = await route(request);
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

async function route(request: NextRequest) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) return NextResponse.next({ request });
  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { global: { fetch: limitedFetch() }, cookieOptions: SESSION_COOKIE, cookies: { getAll: () => request.cookies.getAll(), setAll: (values) => { values.forEach(({ name, value }) => request.cookies.set(name, value)); response = NextResponse.next({ request }); values.forEach(({ name, value, options }) => response.cookies.set(name, value, options)); } } });
  // getClaims, not getUser: this project signs with ES256, so the JWT is
  // verified locally against the cached JWKS instead of a round trip to
  // /auth/v1/user on every request; it still refreshes an expired session
  // through setAll above. The pages have verified this way since 3169d83, and
  // disabled, deleted and pending-deletion accounts are still refused by the
  // profile checks in requireUser() and by the database.
  const { data: claimsResult, error: claimsError } = await supabase.auth.getClaims();
  // An expired session that couldn't be renewed because the sign-in service
  // didn't answer: this may well be someone signed in, so no redirect below
  // applies. The page asks who it is and shows its error page (auth.ts).
  if (isAuthRetryableFetchError(claimsError)) {
    request.headers.set(SIGN_IN_UNREACHABLE_HEADER, "1");
    const forwarded = NextResponse.next({ request });
    response.cookies.getAll().forEach((cookie) => forwarded.cookies.set(cookie));
    return forwarded;
  }
  const userId = typeof claimsResult?.claims?.sub === "string" ? claimsResult.claims.sub : null;
  const user = userId ? { id: userId } : null;
  let sessionProfile: SessionProfile | null = null;
  if (user && (request.nextUrl.pathname === "/" || /^\/(?:admin|game|shifts|jobs|calendar|pay-periods|settings|setup|year|how-to|integrations)(?:\/|$)/.test(request.nextUrl.pathname))) {
    // Profile and agreement in one call (get_session_context), not two, and
    // not even that when this server let the same user in under a minute ago
    // (session-cache.ts: only a passing answer is kept, and the app's own
    // changes to it clear it).
    const cached = readCachedSession(user.id);
    let session: { accepted?: unknown; profile?: unknown } | null = cached ? { accepted: true, profile: cached } : null;
    const asked = sessionMark();
    if (!cached) {
      const { data: context, error } = await supabase.rpc("get_session_context");
      session = !error && context && typeof context === "object" && !Array.isArray(context) ? context as { accepted?: unknown; profile?: unknown } : null;
    }
    const accepted = session?.accepted === true;
    sessionProfile = session?.profile && typeof session.profile === "object" ? session.profile as SessionProfile : null;
    if (session && !accepted) {
      const destination = acceptancePath(`${request.nextUrl.pathname}${request.nextUrl.search}`);
      const redirect = NextResponse.redirect(new URL(destination, request.nextUrl.origin));
      response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
      return redirect;
    }
    if (accepted && sessionProfile?.id === user.id) {
      // Kept only in the exact shape the page would accept from the header.
      const checked = cached ?? decodeSessionProfile(encodeSessionProfile(sessionProfile), user.id);
      if (!cached && checked) cacheSession(checked, Date.now(), asked);
      // Hand the profile to the page so getSignedInProfile() and
      // requireUser() skip their own reads (session-context.ts). The
      // response is rebuilt so the forwarded request headers include it,
      // keeping any refreshed cookies.
      request.headers.set(SESSION_HEADER, encodeSessionProfile(sessionProfile));
      const forwarded = NextResponse.next({ request });
      response.cookies.getAll().forEach((cookie) => forwarded.cookies.set(cookie));
      response = forwarded;
    }
  }
  // An invite link or a QR scan is the one deep link people follow signed out.
  // `requireUser()` on the page would bounce to /login and forget the code, so
  // the redirect is issued here with `next` set, the way /admin already does.
  if (!user && request.nextUrl.pathname.startsWith("/game/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  // Someone already signed in has no use for the sign-in page, so /login sends
  // them where they were headed (`next`, same-origin paths only) or to the
  // dashboard. Session cookies `getUser` refreshed ride along, as on the
  // rewrite below.
  if (user && request.nextUrl.pathname === "/login") {
    const url = new URL(safeInternalRedirect(request.nextUrl.searchParams.get("next")), request.nextUrl.origin);
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }
  // The site's root is its public home page for anyone signed out: Google's
  // OAuth review rejects a home page that is only a login wall. A rewrite, not
  // a redirect, so the address stays `/`; signed-in visitors fall through to
  // the dashboard at the same URL.
  if (!user && request.nextUrl.pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/welcome";
    return rewriteWithCookies(url, request, response);
  }
  if (request.nextUrl.pathname.startsWith("/admin")) {
    if (!user) { const url = request.nextUrl.clone(); url.pathname = "/login"; url.searchParams.set("next", request.nextUrl.pathname); return NextResponse.redirect(url); }
    // /admin is a workspace path, so the session context above already holds
    // this profile; read it only if that call failed. If this fails too, the
    // page's own requireAdmin() decides, and shows the error page.
    const read = sessionProfile?.id === user.id ? { data: sessionProfile, error: null } : await supabase.from("profiles").select("role,disabled_at").eq("id", user.id).maybeSingle();
    if (read.error) return response;
    const profile = read.data;
    if (profile?.disabled_at) { const url = request.nextUrl.clone(); url.pathname = "/account-disabled"; return NextResponse.redirect(url); }
    if (profile?.role !== "ADMIN") { const url = request.nextUrl.clone(); url.pathname = "/"; return NextResponse.redirect(url); }
  }
  return response;
}

/**
 * A rewrite has to carry what the ordinary response would have: the request
 * headers (the nonce rides on them) and any session cookies `getUser` just
 * refreshed or cleared, or a stale session would be set again on every visit.
 */
function rewriteWithCookies(url: URL, request: NextRequest, from: NextResponse) {
  const rewritten = NextResponse.rewrite(url, { request });
  from.cookies.getAll().forEach((cookie) => rewritten.cookies.set(cookie));
  return rewritten;
}

/**
 * Everything goes through the proxy but build output, the two health addresses
 * and the image files the app ships: its icons and the landing's pictures. They
 * are named one by one, so no other address skips it.
 */
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|api/health|api/ready|welcome/|icon-(?:192|512|maskable-512)\\.png$).*)"] };
