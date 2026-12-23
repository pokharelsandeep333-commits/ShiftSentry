import assert from "node:assert/strict";
import { test } from "node:test";
import { LatePart } from "@/components/ui/late-part";

/** A part on a page, without a browser: its state changes land at once. */
function part(load: () => Promise<string>, reload = () => {}) {
  const view = new LatePart<string>({ load, reload, failed: "The chart didn't load.", children: (text) => text });
  view.setState = ((next: object) => { view.state = { ...view.state, ...next }; }) as typeof view.setState;
  return view;
}

const settled = () => new Promise((resolve) => setImmediate(resolve));

function setOnline(t: { after: (fn: () => void) => void }, online: boolean) {
  const own = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: online } });
  t.after(() => { if (own) Object.defineProperty(globalThis, "navigator", own); });
}

test("a part that loads is drawn", async () => {
  const view = part(async () => "chart");
  view.componentDidMount();
  await settled();
  assert.equal(view.render(), "chart");
});

test("a part that can't load fails on its own, and Try again fetches it anew", async (t) => {
  setOnline(t, true);
  let fetches = 0, reloads = 0;
  const view = part(async () => { if (++fetches === 1) throw new Error("ChunkLoadError"); return "chart"; }, () => { reloads++; });
  view.componentDidMount();
  await settled();
  assert.equal(view.state.failed, true);
  await view.retry();
  assert.equal(view.render(), "chart");
  assert.deepEqual([fetches, reloads], [2, 0]);
});

test("a file that is gone for good loads the page afresh, but never offline", async (t) => {
  let reloads = 0;
  const view = part(async () => { throw new Error("404"); }, () => { reloads++; });
  view.componentDidMount();
  await settled();
  setOnline(t, false);
  await view.retry();
  assert.deepEqual([reloads, view.state.failed, view.state.trying], [0, true, false]);
  setOnline(t, true);
  await view.retry();
  assert.equal(reloads, 1);
});

test("a part that breaks while drawing is caught, and an answer after leaving is dropped", async () => {
  assert.deepEqual(LatePart.getDerivedStateFromError(), { part: null, failed: true, trying: false });
  const view = part(async () => "chart");
  view.componentDidMount();
  view.componentWillUnmount();
  await settled();
  assert.equal(view.state.part, null);
});
