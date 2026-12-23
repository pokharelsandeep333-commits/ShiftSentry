import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { cacheSession, forgetSession, readCachedSession, sessionMark, SESSION_CACHE_TTL_MS } from "./session-cache";
import type { SessionProfile } from "./session-context";

const profile = (id: string, extra: Partial<SessionProfile> = {}): SessionProfile => ({
  id, email: `${id}@example.com`, display_name: null, role: "USER", time_zone: "America/Chicago", week_starts_on: 0,
  global_weekly_limit_minutes: 1200, disabled_at: null, deletion_pending_at: null, ...extra,
});
const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";

beforeEach(() => forgetSession(A, B));

test("a cached profile is served until it expires, then asked for again", () => {
  const now = 1_000_000;
  cacheSession(profile(A), now);
  assert.equal(readCachedSession(A, now + SESSION_CACHE_TTL_MS - 1)?.id, A);
  assert.equal(readCachedSession(A, now + SESSION_CACHE_TTL_MS), null, "an entry is gone exactly at its expiry");
  assert.equal(readCachedSession(A, now), null, "and an expired read removes it");
});

test("each user only ever gets their own entry", () => {
  cacheSession(profile(A));
  assert.equal(readCachedSession(B), null);
  assert.equal(readCachedSession(A)?.email, `${A}@example.com`);
});

test("a disabled account or one pending deletion is never kept", () => {
  cacheSession(profile(A, { disabled_at: "2026-12-06T00:00:00Z" }));
  cacheSession(profile(B, { deletion_pending_at: "2026-12-06T00:00:00Z" }));
  assert.equal(readCachedSession(A), null);
  assert.equal(readCachedSession(B), null);
});

test("forgetSession drops an entry at once, for every user named", () => {
  cacheSession(profile(A));
  cacheSession(profile(B));
  forgetSession(A, B);
  assert.equal(readCachedSession(A), null);
  assert.equal(readCachedSession(B), null);
});

test("caching again replaces the profile and restarts the minute", () => {
  const now = 2_000_000;
  cacheSession(profile(A, { time_zone: "UTC" }), now);
  cacheSession(profile(A, { time_zone: "Asia/Kathmandu" }), now + 30_000);
  assert.equal(readCachedSession(A, now + SESSION_CACHE_TTL_MS + 1_000)?.time_zone, "Asia/Kathmandu");
});

test("the store is shared through globalThis, so the proxy and the app see one cache", async () => {
  cacheSession(profile(A));
  const again = await import(`./session-cache.ts?copy=${Date.now()}`) as typeof import("./session-cache");
  assert.equal(again.readCachedSession(A)?.id, A, "a second copy of the module reads the same entry");
  again.forgetSession(A);
  assert.equal(readCachedSession(A), null, "and clearing it there clears it here");
});

test("the store never grows past its cap", () => {
  const now = 3_000_000;
  const ids = Array.from({ length: 5_010 }, (_, index) => `00000000-0000-0000-0000-${String(index).padStart(12, "0")}`);
  ids.forEach((id) => cacheSession(profile(id), now));
  assert.equal(readCachedSession(ids[0], now), null, "the oldest entries are dropped first");
  assert.equal(readCachedSession(ids.at(-1)!, now)?.id, ids.at(-1));
  forgetSession(...ids);
});

test("an answer asked for before the account was forgotten is not kept", () => {
  const mark = sessionMark();
  forgetSession(A);
  cacheSession(profile(A), Date.now(), mark);
  cacheSession(profile(B), Date.now(), mark);
  assert.equal(readCachedSession(A), null, "disabled while the answer was on its way");
  assert.equal(readCachedSession(B)?.id, B, "another account is not affected");
  cacheSession(profile(A), Date.now(), sessionMark());
  assert.equal(readCachedSession(A)?.id, A, "a fresh answer is");
});
