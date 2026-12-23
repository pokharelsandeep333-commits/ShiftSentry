import assert from "node:assert/strict";
import test from "node:test";
import { redirect } from "next/navigation";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { NO_CONNECTION, OLD_PAGE, SERVER_TROUBLE, keepForm, saveFailure } from "./save-failure";

test("each kind of failure gets its own sentence", () => {
  assert.deepEqual(saveFailure(new TypeError("Failed to fetch")), { message: NO_CONNECTION, retry: true });
  assert.deepEqual(saveFailure(Object.assign(new Error("hidden in production"), { digest: "123" })), { message: SERVER_TROUBLE, retry: true });
  assert.deepEqual(saveFailure(new UnrecognizedActionError("gone")), { message: OLD_PAGE, retry: false });
});

test("a form keeps its state's shape when the action never answers", async () => {
  const save = keepForm<{ message: string; field: string | null }>(async () => { throw new TypeError("Load failed"); }, ({ message }) => ({ message, field: null }));
  assert.deepEqual(await save({ message: "", field: "startsAt" }, new FormData()), { message: NO_CONNECTION, field: null });
});

test("a redirect goes through to the router", async () => {
  const save = keepForm(async (): Promise<{ message: string }> => redirect("/shifts"), ({ message }) => ({ message }));
  await assert.rejects(save({ message: "" }, new FormData()), /NEXT_REDIRECT/);
});
