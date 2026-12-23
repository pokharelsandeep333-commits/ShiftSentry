import assert from "node:assert/strict";
import test from "node:test";
import { createServerClient } from "@supabase/ssr";
import { SESSION_COOKIE } from "./session-cookie";

test("only a production build limits the session cookies to HTTPS", () => {
  assert.deepEqual(SESSION_COOKIE, { secure: false });
});

test("the option reaches the cookies as they are written and removed, and nothing else changes", async () => {
  const written = async (options?: { secure: boolean }) => {
    const cookies: { name: string; options: object }[] = [];
    const client = createServerClient("https://example.supabase.co", "sb_publishable_test", {
      cookieOptions: options,
      global: { fetch: async () => Response.json({ access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, user: { id: "1" } }) },
      cookies: { getAll: () => [{ name: "sb-example-auth-token.4", value: "left over" }], setAll: (values) => { cookies.push(...values.map(({ name, options: set }) => ({ name, options: set }))); } },
    });
    await client.auth.signInWithPassword({ email: "a@example.com", password: "a password" });
    return cookies;
  };
  const plain = await written();
  const secure = await written({ secure: true });
  assert.ok(plain.length > 1);
  assert.deepEqual(secure, plain.map(({ name, options }) => ({ name, options: { ...options, secure: true } })));
});
