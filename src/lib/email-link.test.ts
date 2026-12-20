import assert from "node:assert/strict";
import test from "node:test";
import { confirmPagePath, emailLinkCopy, emailLinkFailurePath, isRecovery, readEmailLink } from "./email-link";

// Low-entropy stand-ins, so the secret scanner does not read them as keys.
const HASH = `pkce_${"ab".repeat(28)}`;
const PLAIN = "0".repeat(16);

test("reads a reset link and a sign-up confirmation link", () => {
  assert.deepEqual(readEmailLink({ token_hash: HASH, type: "recovery" }), { tokenHash: HASH, type: "recovery" });
  assert.deepEqual(readEmailLink({ token_hash: PLAIN, type: "email" }), { tokenHash: PLAIN, type: "email" });
  assert.deepEqual(readEmailLink({ token_hash: HASH, type: "signup" }), { tokenHash: HASH, type: "signup" });
});

test("takes a single-value array as Next.js search params give it", () => {
  assert.deepEqual(readEmailLink({ token_hash: [HASH], type: ["recovery"] }), { tokenHash: HASH, type: "recovery" });
  assert.equal(readEmailLink({ token_hash: [HASH, HASH], type: "recovery" }), null);
});

test("refuses missing, malformed or unsupported values before they reach Auth", () => {
  for (const input of [
    {},
    { token_hash: HASH },
    { type: "recovery" },
    { token_hash: "", type: "recovery" },
    { token_hash: "short", type: "recovery" },
    { token_hash: `${HASH}&type=email`, type: "recovery" },
    { token_hash: "<script>alert(1)</script>", type: "recovery" },
    { token_hash: "a".repeat(257), type: "recovery" },
    { token_hash: HASH, type: "magiclink" },
    { token_hash: HASH, type: "invite" },
    { token_hash: HASH, type: "email_change" },
    { token_hash: HASH, type: "RECOVERY" },
    { token_hash: 42, type: "recovery" },
    { token_hash: null, type: null },
  ]) assert.equal(readEmailLink(input), null, JSON.stringify(input));
});

test("the confirm page path carries the link over unchanged and encoded", () => {
  const link = { tokenHash: HASH, type: "recovery" as const };
  assert.equal(confirmPagePath(link), `/auth/confirm?token_hash=${HASH}&type=recovery`);
  const back = new URL(confirmPagePath(link), "https://example.com");
  assert.deepEqual(readEmailLink({ token_hash: back.searchParams.get("token_hash"), type: back.searchParams.get("type") }), link);
});

test("a failed reset asks for a new link; a failed confirmation goes to sign in", () => {
  assert.equal(emailLinkFailurePath("recovery"), "/forgot-password?error=link");
  assert.equal(emailLinkFailurePath("email"), "/login?error=confirm");
  assert.equal(emailLinkFailurePath("signup"), "/login?error=confirm");
  assert.equal(emailLinkFailurePath(null), "/login?error=confirm");
});

test("each kind of link gets its own button", () => {
  assert.equal(isRecovery({ type: "recovery" }), true);
  assert.equal(isRecovery({ type: "email" }), false);
  assert.equal(emailLinkCopy("recovery").button, "Continue");
  assert.equal(emailLinkCopy("email").button, "Confirm my email");
  assert.equal(emailLinkCopy("signup").button, "Confirm my email");
});
