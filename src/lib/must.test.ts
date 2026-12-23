import assert from "node:assert/strict";
import { test } from "node:test";
import { must, ReadError } from "./must";

test("a row that isn't there is an answer, and so is an empty list", () => {
  assert.equal(must({ data: null, error: null }, "the shift"), null);
  assert.deepEqual(must({ data: [], error: null }, "your jobs"), []);
});

test("a read that failed is never an answer", () => {
  assert.throws(() => must({ data: null, error: { code: "57014", message: "canceling statement: sam@example.com" } }, "the shift"), (error: unknown) => {
    assert.ok(error instanceof ReadError);
    assert.equal(error.code, "57014");
    assert.equal(error.message, "Couldn't read the shift (57014).");
    return true;
  });
  // A failed count has no body, so PostgREST gives it an empty message.
  assert.throws(() => must({ data: null, error: { message: "" } }, "your shifts"), ReadError);
});
