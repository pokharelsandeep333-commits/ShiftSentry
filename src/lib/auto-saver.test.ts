import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { changedFields, createAutoSaver, type AutoSaveView, type PartialSave } from "./auto-saver";
import type { SavedFormState } from "./form-state";

const partial: PartialSave = { always: ["id"], groups: [["payFrequency", "payAnchorDate"]], same: (_name, left, right) => left === right || (Number(left) === Number(right) && left !== undefined && right !== undefined && left !== "" && right !== "") };

/** A form on a page, and a server that remembers what it was sent. */
function setUp({ whole = false, reply }: { whole?: boolean; reply?: (sent: Record<string, string>, call: number) => Promise<SavedFormState> | SavedFormState } = {}) {
  const page: { fields: Record<string, string> | null } = { fields: { id: "job", rate: "15.00", limit: "20", payFrequency: "none" } };
  const sent: Record<string, string>[] = [];
  const views: AutoSaveView[] = [];
  const leftBehind: string[] = [];
  const saver = createAutoSaver({
    action: async (_previous, form) => {
      const fields = Object.fromEntries(form) as Record<string, string>;
      sent.push(fields);
      return reply ? reply(fields, sent.length) : { message: "", savedAt: sent.length };
    },
    read: () => {
      if (!page.fields) return null;
      const form = new FormData();
      for (const [name, value] of Object.entries(page.fields)) form.set(name, value);
      return form;
    },
    onView: (view) => views.push(view),
    onLeftBehind: (message) => leftBehind.push(message),
    explain: (error) => (error === "redirect" ? null : { message: "No connection.", savedAt: null, retry: true }),
    partial: whole ? undefined : partial,
  });
  const edit = async (changes: Record<string, string>) => { Object.assign(page.fields!, changes); saver.schedule(0); await wait(5); };
  return { page, sent, saver, edit, leftBehind, view: () => views.at(-1)! };
}

test("only the changed field is sent, with the row's id", async () => {
  const { sent, edit, view } = setUp();
  await edit({ limit: "10" });
  await edit({ rate: "18" });
  assert.deepEqual(sent, [{ id: "job", limit: "10" }, { id: "job", rate: "18" }]);
  assert.deepEqual([view().unsaved, view().pending, view().queued], [false, false, false]);
});

test("without options the whole form is sent", async () => {
  const { sent, edit, saver } = setUp({ whole: true });
  await edit({ limit: "10" });
  assert.deepEqual(sent, [{ id: "job", rate: "15.00", limit: "10", payFrequency: "none" }]);
  saver.schedule(0);
  await wait(5);
  assert.equal(sent.length, 1, "and nothing while it is as saved");
});

test("another spelling of the saved value, or typing back to it, sends nothing", async () => {
  const { sent, edit, view } = setUp();
  await edit({ rate: "15" });
  assert.deepEqual([sent, view().queued], [[], false]);
});

test("fields that belong together are sent together", () => {
  const saved = { payFrequency: "2w", payAnchorDate: "2026-12-01", rate: "15" };
  assert.deepEqual(changedFields({ ...saved, payAnchorDate: "2026-12-02" }, saved, partial).sort(), ["payAnchorDate", "payFrequency"]);
  assert.deepEqual(changedFields({ payFrequency: "none", rate: "15" }, saved, partial).sort(), ["payAnchorDate", "payFrequency"], "one that is no longer drawn counts as changed");
});

test("a refused field stays unsaved and is sent again, and the ones beside it are saved once", async () => {
  const { sent, edit, view } = setUp({ reply: (fields) => fields.limit === "20-"
    ? { message: "", savedAt: "rate" in fields ? 1 : null, saved: Object.keys(fields).filter((name) => name === "rate"), fieldErrors: { limit: "Enter a number." } }
    : { message: "", savedAt: 2, saved: Object.keys(fields) } });
  await edit({ limit: "20-", rate: "18" });
  assert.deepEqual([view().unsaved, view().state.fieldErrors], [true, { limit: "Enter a number." }]);
  await edit({ limit: "25" });
  assert.deepEqual(sent[1], { id: "job", limit: "25" });
  assert.deepEqual([view().unsaved, view().state.fieldErrors], [false, undefined]);
});

test("typing back to the saved value clears the refusal", async () => {
  const { sent, edit, view } = setUp({ reply: () => ({ message: "", savedAt: null, saved: [], fieldErrors: { limit: "Enter a number." } }) });
  await edit({ limit: "20-" });
  await edit({ limit: "20" });
  assert.deepEqual([sent.length, view().unsaved, view().state.fieldErrors], [1, false, undefined]);
});

test("a lost connection keeps the change, and retry sends it", async () => {
  const { sent, edit, saver, view } = setUp({ reply: (_fields, call) => { if (call === 1) throw new TypeError("Failed to fetch"); return { message: "", savedAt: 1 }; } });
  await edit({ rate: "18" });
  assert.deepEqual([view().state.message, view().state.retry, view().unsaved, view().pending], ["No connection.", true, true, false]);
  saver.retry();
  await wait(5);
  assert.deepEqual([sent[1], view().unsaved, view().state.message], [{ id: "job", rate: "18" }, false, ""]);
});

test("a change made during a save waits for it, and saves never overlap", async () => {
  let open = 0;
  let most = 0;
  const { sent, edit } = setUp({ reply: async () => { most = Math.max(most, ++open); await wait(30); open -= 1; return { message: "", savedAt: 1 }; } });
  await edit({ rate: "18" });
  await edit({ rate: "19" });
  await edit({ limit: "5" });
  await wait(80);
  assert.deepEqual([sent, most], [[{ id: "job", rate: "18" }, { id: "job", rate: "19", limit: "5" }], 1]);
});

test("leaving the page sends a waiting change and says so only when a save fails", async () => {
  const good = setUp();
  good.page.fields!.rate = "18";
  good.saver.schedule(500);
  good.page.fields = null;
  good.saver.close();
  await wait(5);
  assert.deepEqual([good.sent, good.leftBehind], [[{ id: "job", rate: "18" }], []]);

  const lost = setUp({ reply: async () => { await wait(20); throw new TypeError("Failed to fetch"); } });
  await lost.edit({ rate: "18" });
  lost.page.fields = null;
  lost.saver.close();
  await wait(40);
  assert.deepEqual(lost.leftBehind, ["No connection."]);
});

test("a redirect is not a failure", async () => {
  const { edit, view } = setUp({ reply: () => { throw "redirect"; } });
  await edit({ rate: "18" });
  assert.equal(view().state.message, "");
});

test("a value changed elsewhere is taken in, unless the field was touched here", async () => {
  const { sent, edit, saver, page } = setUp({ reply: () => ({ message: "", savedAt: null, saved: [], fieldErrors: { limit: "No." } }) });
  await edit({ limit: "20-" });
  const names = saver.adopt({ rate: "18.00", limit: "30", payFrequency: "2w", payAnchorDate: "2026-12-01", theme: "dark" }, saver.round());
  assert.deepEqual(names.sort(), ["payAnchorDate", "payFrequency", "rate"], "not the touched limit, and not another form's field");
  Object.assign(page.fields!, { rate: "18.00", payFrequency: "2w", payAnchorDate: "2026-12-01" });
  await edit({ limit: "21-" });
  assert.deepEqual(sent.at(-1), { id: "job", limit: "21-" }, "what came in is not sent back");
  assert.deepEqual(saver.adopt({ rate: "18" }, saver.round()), [], "the same value in another spelling");
  assert.deepEqual(saver.adopt({ rate: "19" }, saver.round(), "rate"), [], "someone is in the field");
});

test("values read before a save are out of date afterwards", async () => {
  const { edit, saver } = setUp();
  const since = saver.round();
  await edit({ rate: "18" });
  assert.deepEqual(saver.adopt({ rate: "15.00" }, since), []);
});
