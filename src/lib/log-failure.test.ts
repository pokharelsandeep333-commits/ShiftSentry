import assert from "node:assert/strict";
import { test } from "node:test";
import { onRequestError } from "../instrumentation";
import { failureCode, logFailure } from "./log-failure";

function captured(run: () => void) {
  const lines: string[] = [];
  const original = console.error;
  console.error = (...parts: unknown[]) => { lines.push(parts.join(" ")); };
  try { run(); } finally { console.error = original; }
  return lines;
}

test("a code is used as it is", () => {
  assert.equal(failureCode({ code: "23505", message: "Key (email)=(sam@example.com) already exists." }), "23505");
  assert.equal(failureCode({ code: "PGRST116" }), "PGRST116");
  assert.equal(failureCode({ code: "user_not_found", name: "AuthApiError" }), "user_not_found");
  assert.equal(failureCode("http-503"), "http-503");
});

test("a request that got no answer says which kind", () => {
  assert.equal(failureCode({ code: "", message: "AbortError: The request took too long." }), "timeout");
  assert.equal(failureCode({ code: "", message: "TypeError: fetch failed" }), "no-connection");
});

test("nothing a person typed can reach the log", () => {
  assert.equal(failureCode({ code: "sam@example.com", message: "sam@example.com" }), "unknown");
  assert.equal(failureCode({ code: "two words" }), "unknown");
  assert.equal(failureCode({ code: "a\nforged line" }), "unknown");
  assert.equal(failureCode(new RangeError("sam@example.com")), "RangeError");
  assert.equal(failureCode(null), "unknown");
  assert.deepEqual(captured(() => logFailure("shift.save", { code: "23514", message: "note: call Sam" })), ["[failure] shift.save 23514"]);
});

test("a failed request is logged by route pattern and support reference only", () => {
  const error = Object.assign(new Error("sam@example.com"), { digest: "1234567890" });
  const lines = captured(() => { void onRequestError(error, { path: "/jobs/3f?name=Sam", method: "GET", headers: { cookie: "secret" } }, { routerKind: "App Router", routePath: "/(app)/jobs/[id]", routeType: "render", revalidateReason: undefined }); });
  assert.deepEqual(lines, ["[request failed] render /(app)/jobs/[id] Error reference=1234567890"]);
});
