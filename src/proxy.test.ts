import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config, proxy } from "./proxy";
import { SESSION_HEADER, SIGN_IN_UNREACHABLE_HEADER } from "./lib/session-context";

/** The request headers the proxy forwards to the page, as Next encodes them on the response. */
function forwardedHeaders(response: Response) {
  const names = (response.headers.get("x-middleware-override-headers") ?? "").split(",").filter(Boolean);
  return new Map(names.map((name) => [name, response.headers.get(`x-middleware-request-${name}`)]));
}

test("a client-sent agreement header never reaches the page", async () => {
  // Without Supabase env the proxy skips the session work entirely, which is
  // exactly the path where nothing would set the header legitimately.
  const saved = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY };
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  try {
    const request = new NextRequest("http://localhost:3000/shifts", { headers: { [SESSION_HEADER]: encodeURIComponent(JSON.stringify({ id: "11111111-1111-1111-1111-111111111111", role: "ADMIN" })), "x-shiftsentry-path": "/evil", [SIGN_IN_UNREACHABLE_HEADER]: "1" } });
    const forwarded = forwardedHeaders(await proxy(request));
    assert.equal(forwarded.has(SESSION_HEADER), false, "the forged agreement header was forwarded");
    assert.equal(forwarded.has(SIGN_IN_UNREACHABLE_HEADER), false, "only the proxy says the sign-in service is down");
    assert.equal(forwarded.get("x-shiftsentry-path"), "/shifts", "the path header is the proxy's own");
    assert.ok(forwarded.get("x-nonce"), "the nonce is still forwarded");
  } finally {
    if (saved.url) process.env.NEXT_PUBLIC_SUPABASE_URL = saved.url;
    if (saved.key) process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = saved.key;
  }
});

test("the proxy skips the app's own files and nothing a visitor makes up", () => {
  const runs = (url: string) => unstable_doesMiddlewareMatch({ config, nextConfig: {}, url });
  for (const url of ["/", "/welcome", "/login", "/shifts", "/jobs/x.png", "/shifts/11111111-1111-1111-1111-111111111111.webp", "/calendar.svg", "/settings/values.jpeg", "/admin/users.gif", "/icon-1.png", "/sw.js", "/account/export"]) assert.equal(runs(url), true, `${url} goes through the proxy`);
  for (const url of ["/_next/static/chunks/main.js", "/_next/image?url=x", "/favicon.ico", "/api/health", "/api/ready", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png", "/welcome/dashboard-desktop-blue-light.avif", "/welcome/dashboard-desktop-blue-light.webp"]) assert.equal(runs(url), false, `${url} is served as it is`);
});
