import type { NextConfig } from "next";
import { contentSecurityPolicy } from "./src/lib/content-security-policy";

// The nonce-less fallback, for the paths the proxy does not match. Every page
// goes through `src/proxy.ts`, which replaces this with the per-request policy.
const fallbackContentSecurityPolicy = contentSecurityPolicy({
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  development: process.env.NODE_ENV === "development",
});

// Everything a search engine should crawl but never list: the signed-in app,
// the admin area, the game rooms (their invite links get shared), the auth
// and Google endpoints, and the account-disabled and offline pages. They say
// so themselves with a noindex header rather than being hidden by robots.txt:
// a URL robots.txt blocks can still be indexed from a link, and Google can
// never read the noindex on it (Search Console's "Indexed, though blocked").
// `:path*` matches the bare prefix too.
const NOINDEX_PATHS = [
  "/admin/:path*", "/api/:path*", "/auth/:path*", "/integrations/:path*", "/game/:path*",
  "/shifts/:path*", "/jobs/:path*", "/calendar/:path*", "/pay-periods/:path*", "/settings/:path*",
  "/setup", "/year/:path*", "/account-disabled", "/offline", "/account/:path*", "/accept-terms", "/account-deleted",
];

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // The client keeps a visited page for 30 s (`dynamic`), so going back to a
  // tab you just left is instant, with no request. `static` stays at Next's
  // default, 5 minutes, written out because it also decides how long a
  // prefetched loading skeleton is reused: at 30 s (tried 2026-12-06) a click
  // after half a minute idle waited ~300 ms for its skeleton, and every
  // visible link re-prefetched its shell. It also covers a nav link's full
  // prefetch on hover or focus (`useIntentPrefetch`, app-shell.tsx), so a
  // page hovered earlier can open with data up to 5 minutes old. Every Server
  // Action that revalidates, and every router.refresh() (Google sync calls
  // one when it changes anything), empties this cache, so your own changes
  // never show stale; only a change made elsewhere, such as on another
  // device, can wait for the next visit.
  // Tried once on 2026-11-19 with `dynamic: 30` alone, when every client
  // navigation fell back to a full page reload. Re-tested on
  // 2026-12-06 against a production build of 16.4.6: navigations stayed in
  // one document. After any deploy that touches this, check a click between
  // tabs on the live site does not reload the page.
  experimental: { staleTimes: { dynamic: 30, static: 300 } },
  async headers() {
    const headers = [
      { key: "Content-Security-Policy", value: fallbackContentSecurityPolicy },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(), payment=(), usb=()" },
      { key: "X-DNS-Prefetch-Control", value: "off" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    ];

    if (process.env.NODE_ENV === "production") {
      headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
    }

    return [
      { source: "/:path*", headers },
      ...NOINDEX_PATHS.map((source) => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] })),
      // The landing art changes only with a deploy, but keeps its file name, so a day
      // fresh plus a week of background revalidation rather than `immutable`. Without
      // this the files went out at Cloudflare's 4 hour browser default.
      // `:path+`, not `:path*`: the star also matched the /welcome page itself,
      // whose HTML carries a per-request CSP nonce and must never be stored
      // for a day, least of all by a shared cache.
      { source: "/welcome/:path+", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
};

export default nextConfig;
