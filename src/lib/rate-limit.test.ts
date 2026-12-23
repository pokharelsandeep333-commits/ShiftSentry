import assert from "node:assert/strict";
import test from "node:test";
import { createRateLimiter, createSerialQueue } from "./rate-limit";

test("allows up to the limit per key inside the window, then refuses", () => {
  const allow = createRateLimiter({ limit: 2, windowMs: 1_000 });
  assert.equal(allow("a", 0), true);
  assert.equal(allow("a", 10), true);
  assert.equal(allow("a", 20), false);
  assert.equal(allow("b", 20), true);
});

test("frees a slot once the oldest hit leaves the window", () => {
  const allow = createRateLimiter({ limit: 1, windowMs: 1_000 });
  assert.equal(allow("a", 0), true);
  assert.equal(allow("a", 999), false);
  assert.equal(allow("a", 1_000), true);
});

test("a serial queue runs one job at a time, in order", async () => {
  const run = createSerialQueue({ maxWaiting: 5 });
  const log: string[] = [];
  const job = (name: string) => async () => {
    log.push(`${name} start`);
    await new Promise((resolve) => setTimeout(resolve, 5));
    log.push(`${name} end`);
    return name;
  };
  assert.deepEqual(await Promise.all([run(job("a")), run(job("b")), run(job("c"))]), ["a", "b", "c"]);
  assert.deepEqual(log, ["a start", "a end", "b start", "b end", "c start", "c end"]);
});

test("a full queue refuses at once, and has room again when a job ends", async () => {
  const run = createSerialQueue({ maxWaiting: 1 });
  const running = run(async () => 1);
  const waiting = run(async () => 2);
  assert.equal(run(async () => 3), null);
  assert.deepEqual(await Promise.all([running, waiting]), [1, 2]);
  assert.equal(await run(async () => 4), 4);
});

test("a job that fails tells its own caller and lets the next one run", async () => {
  const run = createSerialQueue({ maxWaiting: 5 });
  const failing = run(async () => { throw new Error("no"); });
  const next = run(async () => "ran");
  await assert.rejects(failing!, /no/);
  assert.equal(await next, "ran");
});
