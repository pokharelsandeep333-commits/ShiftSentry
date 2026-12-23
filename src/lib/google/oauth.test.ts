import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { REQUIRED_CALENDAR_SCOPES, buildAuthorizationUrl, createPkcePair, decodeOAuthCookie, encodeOAuthCookie, googleRedirectUri, hasRequiredScopes, readIdTokenEmail, statesMatch } from "./oauth";
import { classifyTokenError } from "./client";
import { isSameGoogleAccount, replaceConnection, type ConnectionSteps } from "./save-connection";

test("PKCE challenge is the S256 of the verifier, base64url", () => {
  const { verifier, challenge } = createPkcePair();
  assert.match(verifier, /^[A-Za-z0-9_-]{43,128}$/);
  assert.equal(challenge, createHash("sha256").update(verifier).digest("base64url"));
});

test("authorization URL asks for offline, read-only access with PKCE", () => {
  const url = new URL(buildAuthorizationUrl({ clientId: "cid", redirectUri: googleRedirectUri("https://sentry.example"), state: "st", challenge: "ch" }));
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("client_id"), "cid");
  assert.equal(url.searchParams.get("redirect_uri"), "https://sentry.example/integrations/google/callback");
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(url.searchParams.get("prompt"), "consent");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("code_challenge"), "ch");
  assert.equal(url.searchParams.get("state"), "st");
  const scopes = url.searchParams.get("scope")?.split(" ") ?? [];
  for (const scope of REQUIRED_CALENDAR_SCOPES) assert.ok(scopes.includes(scope));
  assert.ok(scopes.every((scope) => !/auth\/calendar(\.events)?$/.test(scope)), "never a read-write calendar scope");
});

test("a reconnect suggests the account it had; a first connection and a missing address suggest none", () => {
  const hintFor = (loginHint?: string | null) => new URL(buildAuthorizationUrl({ clientId: "cid", redirectUri: "https://sentry.example/cb", state: "st", challenge: "ch", loginHint })).searchParams.get("login_hint");
  assert.equal(hintFor("me+work@school.example"), "me+work@school.example");
  assert.equal(hintFor(), null);
  assert.equal(hintFor(null), null);
  assert.equal(hintFor("Google account"), null);
});

test("requires both calendar scopes to have been granted", () => {
  assert.equal(hasRequiredScopes(REQUIRED_CALENDAR_SCOPES.join(" ")), true);
  assert.equal(hasRequiredScopes(`openid email ${REQUIRED_CALENDAR_SCOPES[0]}`), false);
  assert.equal(hasRequiredScopes(undefined), false);
});

test("reads the email from an ID token payload, or null", () => {
  const payload = Buffer.from(JSON.stringify({ email: "a@gmail.com", email_verified: true })).toString("base64url");
  assert.equal(readIdTokenEmail(`h.${payload}.s`), "a@gmail.com");
  assert.equal(readIdTokenEmail("garbage"), null);
  assert.equal(readIdTokenEmail(undefined), null);
});

test("cookie round-trips and rejects junk", () => {
  const value = { state: "s", verifier: "v", userId: "u" };
  assert.deepEqual(decodeOAuthCookie(encodeOAuthCookie(value)), value);
  assert.equal(decodeOAuthCookie("not-base64-json"), null);
  assert.equal(decodeOAuthCookie(undefined), null);
});

test("state comparison", () => {
  assert.equal(statesMatch("abc", "abc"), true);
  assert.equal(statesMatch("abc", "abd"), false);
  assert.equal(statesMatch("abc", "abcd"), false);
});

test("an invalid_grant from the token endpoint means reconnect; anything else is transient", () => {
  assert.equal(classifyTokenError(400, { error: "invalid_grant" }), "invalid_grant");
  assert.equal(classifyTokenError(400, { error: "invalid_request" }), "other");
  assert.equal(classifyTokenError(503, null), "other");
});

/* ---- storing what came back (save-connection.ts) ---- */

const active = { googleEmail: "me@school.example", status: "active" };
const lapsed = { ...active, status: "needs_reconnect" };

/** Records the order of the steps; `failing` makes one of them throw. */
function steps(calls: string[], failing?: keyof ConnectionSteps): ConnectionSteps {
  const step = (name: keyof ConnectionSteps, note = "") => async () => { calls.push(name + note); if (name === failing) throw new Error(`${name} failed`); };
  return { unlinkShifts: step("unlinkShifts"), save: ({ sameAccount }) => step("save", sameAccount ? ":same" : ":other")(), revokeOld: step("revokeOld"), revokeNew: step("revokeNew") };
}

test("another account: the shifts stop following Google before the new account is stored, then the old access ends", async () => {
  for (const previous of [active, lapsed]) {
    const calls: string[] = [];
    assert.equal(await replaceConnection({ previous, email: "me@home.example" }, steps(calls)), "switched");
    assert.deepEqual(calls, ["unlinkShifts", "save:other", "revokeOld"]);
  }
});

test("the same account again: synced shifts keep following it, and its access is never revoked", async () => {
  for (const previous of [active, lapsed]) {
    const calls: string[] = [];
    assert.equal(await replaceConnection({ previous, email: "Me@School.example" }, steps(calls)), "connected");
    assert.deepEqual(calls, ["save:same"]);
  }
});

test("a first connection only stores the account", async () => {
  const calls: string[] = [];
  assert.equal(await replaceConnection({ previous: null, email: "me@school.example" }, steps(calls)), "connected");
  assert.deepEqual(calls, ["save:other"]);
});

test("shifts that could not be unlinked stop the switch: the old connection stays as it was", async () => {
  const calls: string[] = [];
  await assert.rejects(replaceConnection({ previous: active, email: "me@home.example" }, steps(calls, "unlinkShifts")), /unlinkShifts failed/);
  assert.deepEqual(calls, ["unlinkShifts", "revokeNew"]);
});

test("a save that fails gives the new access back and leaves the old one alone", async () => {
  const calls: string[] = [];
  await assert.rejects(replaceConnection({ previous: active, email: "me@home.example" }, steps(calls, "save")), /save failed/);
  assert.deepEqual(calls, ["unlinkShifts", "save:other", "revokeNew"]);

  const first: string[] = [];
  await assert.rejects(replaceConnection({ previous: null, email: "me@home.example" }, steps(first, "save")));
  assert.deepEqual(first, ["save:other", "revokeNew"]);
});

test("a save that fails on the same account revokes nothing while the stored connection still works", async () => {
  const working: string[] = [];
  await assert.rejects(replaceConnection({ previous: active, email: active.googleEmail }, steps(working, "save")));
  assert.deepEqual(working, ["save:same"]);

  const dead: string[] = [];
  await assert.rejects(replaceConnection({ previous: lapsed, email: lapsed.googleEmail }, steps(dead, "save")));
  assert.deepEqual(dead, ["save:same", "revokeNew"]);
});

test("Google being down for the revoke does not undo a switch that worked", async () => {
  assert.equal(await replaceConnection({ previous: active, email: "me@home.example" }, steps([], "revokeOld")), "switched");
});

test("accounts compare by address, and an address Google did not send matches nothing", () => {
  assert.equal(isSameGoogleAccount("Me@Gmail.com ", "me@gmail.com"), true);
  assert.equal(isSameGoogleAccount("me@gmail.com", "you@gmail.com"), false);
  assert.equal(isSameGoogleAccount("me@gmail.com", null), false);
  assert.equal(isSameGoogleAccount("Google account", null), false);
});
