import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "./route";

// Low-entropy stand-ins, so the secret scanner does not read them as keys.
const HASH = `pkce_${"ab".repeat(28)}`;

async function withSupabaseEnv<T>(run: () => Promise<T>) {
  const saved = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://abcdefghijklmnop.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  try { return await run(); } finally {
    if (saved.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = saved.url;
    if (saved.key === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY; else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = saved.key;
  }
}

test("a token_hash reset link is handed to the confirm page, never verified on GET", async () => {
  await withSupabaseEnv(async () => {
    // No fetch may happen: verifying here is what let mail scanners spend the token.
    const realFetch = globalThis.fetch;
    globalThis.fetch = (() => { throw new Error("the reset route called Supabase on GET"); }) as typeof fetch;
    try {
      const response = await GET(new Request(`https://sentry.example.com/auth/reset?token_hash=${HASH}&type=recovery`));
      assert.equal(response.status, 303);
      assert.equal(response.headers.get("location"), `https://sentry.example.com/auth/confirm?token_hash=${HASH}&type=recovery`);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

test("the hand-off keeps the public origin behind the TLS proxy", async () => {
  await withSupabaseEnv(async () => {
    const response = await GET(new Request(`http://127.0.0.1:3000/auth/reset?token_hash=${HASH}&type=recovery`, { headers: { "x-forwarded-host": "sentry.example.com", "x-forwarded-proto": "https" } }));
    assert.equal(response.headers.get("location"), `https://sentry.example.com/auth/confirm?token_hash=${HASH}&type=recovery`);
  });
});

test("a malformed or non-reset token_hash link goes back to ask for a new one", async () => {
  await withSupabaseEnv(async () => {
    for (const query of [`token_hash=${HASH}&type=email`, `token_hash=${HASH}`, "type=recovery", "token_hash=bad%20hash&type=recovery"]) {
      const response = await GET(new Request(`https://sentry.example.com/auth/reset?${query}`));
      assert.equal(response.headers.get("location"), "https://sentry.example.com/forgot-password?error=link", query);
    }
  });
});

test("no link at all asks for a new one", async () => {
  await withSupabaseEnv(async () => {
    const response = await GET(new Request("https://sentry.example.com/auth/reset"));
    assert.equal(response.headers.get("location"), "https://sentry.example.com/forgot-password?error=link");
  });
});
