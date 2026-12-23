import assert from "node:assert/strict";
import { test } from "node:test";
import { createReadiness } from "./readiness";

test("the answer is kept for 15 seconds, good or bad, then asked again", async () => {
  let clock = 0;
  let asked = 0;
  let up = true;
  const isReady = createReadiness({ check: async () => { asked += 1; return up; }, now: () => clock });
  assert.equal(await isReady(), true);
  up = false;
  clock = 14_999;
  assert.equal(await isReady(), true);
  assert.equal(asked, 1);
  clock = 15_000;
  assert.equal(await isReady(), false);
  up = true;
  clock = 29_999;
  assert.equal(await isReady(), false);
  clock = 30_000;
  assert.equal(await isReady(), true);
  assert.equal(asked, 3);
});

test("callers that arrive together share one check, and a throw counts as down", async () => {
  let asked = 0;
  const isReady = createReadiness({ check: async () => { asked += 1; await Promise.resolve(); throw new Error("down"); } });
  assert.deepEqual(await Promise.all([isReady(), isReady(), isReady()]), [false, false, false]);
  assert.equal(asked, 1);
});
