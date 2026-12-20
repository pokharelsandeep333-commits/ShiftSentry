import assert from "node:assert/strict";
import test from "node:test";
import { TURNSTILE_ORIGIN, TURNSTILE_SCRIPT, isCaptchaRefusal, turnstileSiteKey } from "./turnstile";

test("a site key is read from the environment, trimmed", () => {
  assert.equal(turnstileSiteKey("0x4AAAAAAABcdEfGhIjKlMn"), "0x4AAAAAAABcdEfGhIjKlMn");
  assert.equal(turnstileSiteKey("  0x4AAAAAAABcdEfGhIjKlMn\n"), "0x4AAAAAAABcdEfGhIjKlMn");
  assert.equal(turnstileSiteKey("1x00000000000000000000AA"), "1x00000000000000000000AA");
});

test("no key, or something that is not a key, turns Turnstile off", () => {
  for (const value of [undefined, "", "   ", "short", "0x4AAA BBBB CCCC", "0x4AAAA\"><script>", "a".repeat(101)]) assert.equal(turnstileSiteKey(value), undefined, String(value));
});

test("reads TURNSTILE_SITE_KEY by default, never a NEXT_PUBLIC_ build value", () => {
  const saved = process.env.TURNSTILE_SITE_KEY;
  try {
    delete process.env.TURNSTILE_SITE_KEY;
    assert.equal(turnstileSiteKey(), undefined);
    process.env.TURNSTILE_SITE_KEY = "0x4AAAAAAABcdEfGhIjKlMn";
    assert.equal(turnstileSiteKey(), "0x4AAAAAAABcdEfGhIjKlMn");
  } finally {
    if (saved === undefined) delete process.env.TURNSTILE_SITE_KEY;
    else process.env.TURNSTILE_SITE_KEY = saved;
  }
});

test("loads only from Cloudflare's challenge host, rendered explicitly", () => {
  assert.equal(TURNSTILE_ORIGIN, "https://challenges.cloudflare.com");
  assert.equal(new URL(TURNSTILE_SCRIPT).origin, TURNSTILE_ORIGIN);
  assert.equal(new URL(TURNSTILE_SCRIPT).searchParams.get("render"), "explicit");
});

test("recognises Supabase's CAPTCHA refusal and nothing else", () => {
  assert.equal(isCaptchaRefusal({ code: "captcha_failed", message: "captcha protection: request disallowed (no-captcha-token)" }), true);
  assert.equal(isCaptchaRefusal({ message: "captcha verification process failed" }), true);
  assert.equal(isCaptchaRefusal({ code: "invalid_credentials", message: "Invalid login credentials" }), false);
  assert.equal(isCaptchaRefusal(null), false);
  assert.equal(isCaptchaRefusal(undefined), false);
});
