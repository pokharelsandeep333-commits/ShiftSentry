import { test } from "node:test";
import assert from "node:assert/strict";
import { PASSWORD_CHECKS, RECOVERY_WINDOW_MS, hasFreshRecovery, hasPasswordSignIn, newPasswordProblem, passwordUpdateMessage, resetRequestMessage, signInProblem } from "./password";

const now = Date.UTC(2026, 11, 20, 12, 0, 0);
const seconds = (ms: number) => Math.floor(ms / 1000);

test("a new password follows the sign-up rule and must be typed twice", () => {
  assert.equal(newPasswordProblem("Shift2026", "Shift2026"), null);
  assert.match(newPasswordProblem("short1A", "short1A") ?? "", /At least 8/);
  assert.match(newPasswordProblem("alllowercase1", "alllowercase1") ?? "", /uppercase/);
  assert.match(newPasswordProblem("NoNumbersHere", "NoNumbersHere") ?? "", /number/);
  assert.equal(newPasswordProblem("Shift2026", "Shift2027"), "The two passwords don't match.");
  assert.equal(newPasswordProblem(`Aa1${"x".repeat(70)}`, `Aa1${"x".repeat(70)}`), "Use 72 characters or fewer.");
});

test("only a recent reset link counts as a recovery session", () => {
  const recent = { amr: [{ method: "recovery", timestamp: seconds(now - 60_000) }] };
  assert.equal(hasFreshRecovery(recent, now), true);
  assert.equal(hasFreshRecovery({ amr: [{ method: "otp", timestamp: seconds(now - 60_000) }] }, now), true);
  assert.equal(hasFreshRecovery({ amr: [{ method: "recovery", timestamp: seconds(now - RECOVERY_WINDOW_MS - 1000) }] }, now), false);
  assert.equal(hasFreshRecovery({ amr: [{ method: "password", timestamp: seconds(now - 1000) }] }, now), false);
  assert.equal(hasFreshRecovery({ amr: [{ method: "oauth", timestamp: seconds(now - 1000) }] }, now), false);
  assert.equal(hasFreshRecovery({ amr: [{ method: "recovery", timestamp: seconds(now + 10 * 60_000) }] }, now), false);
  assert.equal(hasFreshRecovery({ amr: ["recovery"] }, now), false);
  assert.equal(hasFreshRecovery({ amr: "recovery" }, now), false);
  assert.equal(hasFreshRecovery(null, now), false);
});

test("password accounts are read from app_metadata, never user metadata", () => {
  assert.equal(hasPasswordSignIn({ app_metadata: { provider: "email", providers: ["email"] } }), true);
  assert.equal(hasPasswordSignIn({ app_metadata: { provider: "google", providers: ["google", "email"] } }), true);
  assert.equal(hasPasswordSignIn({ app_metadata: { provider: "google", providers: ["google"] } }), false);
  assert.equal(hasPasswordSignIn({ app_metadata: { provider: "email" } }), true);
  assert.equal(hasPasswordSignIn({ app_metadata: {}, user_metadata: { providers: ["email"] } } as never), false);
  assert.equal(hasPasswordSignIn(null), false);
});

test("auth errors become plain messages without the server's text", () => {
  assert.equal(passwordUpdateMessage(null), null);
  assert.match(passwordUpdateMessage({ code: "same_password", message: "x" }) ?? "", /haven't used/);
  assert.match(passwordUpdateMessage({ code: "reauthentication_needed" }) ?? "", /Sign in again/);
  assert.equal(passwordUpdateMessage({ code: "unexpected", message: "internal detail" }), "Couldn't change your password. Try again in a moment.");
  assert.equal(resetRequestMessage(null), null);
  assert.match(resetRequestMessage({ code: "over_email_send_rate_limit" }) ?? "", /Too many/);
  assert.doesNotMatch(resetRequestMessage({ code: "user_not_found", message: "User not found" }) ?? "", /not found/i);
});

test("the ticked-off parts of the rule are met together exactly when the rule is", () => {
  for (const password of ["", "Abcdefg1", "abcdefg1", "ABCDEFG1", "Abcdefgh", "Abcde1", "  Ab 1\n  ", "Ünïcode1x"]) {
    assert.equal(PASSWORD_CHECKS.every(({ test: check }) => check.test(password)), newPasswordProblem(password, password) === null, JSON.stringify(password));
  }
});

test("a refused sign-in is told in plain words, without the server's text or which half was wrong", () => {
  const wrong = signInProblem({ code: "invalid_credentials", message: "Invalid login credentials" });
  assert.equal(wrong.title, "Wrong email or password");
  assert.match(wrong.foot ?? "", /Google or GitHub/);
  assert.equal(signInProblem({ code: "email_not_confirmed" }).title, "Confirm your email first");
  assert.deepEqual(signInProblem({ code: "email_exists" }), signInProblem({ code: "user_already_exists" }));
  for (const code of ["unexpected_failure", "constructor", undefined]) {
    const { title, text } = signInProblem({ code, message: "Database error querying schema" });
    assert.equal(title, "We couldn't sign you in");
    assert.doesNotMatch(text, /database/i);
  }
  assert.equal(signInProblem(null, { mode: "signup" }).title, "We couldn't create your account");
  assert.match(signInProblem(null, { offline: true }).text, /connection/);
});
