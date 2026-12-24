import assert from "node:assert/strict";
import test from "node:test";
import { ANNOUNCEMENT_BOOTSTRAP, dismissedAnnouncementCss } from "./dismissed-announcement";

const ID = "3f2b8c1e-5a47-4d0b-9c1a-7e6f5d4c3b2a";

function runBootstrap(stored: string | null) {
  const dataset: Record<string, string> = {};
  const localStorage = { getItem: (key: string) => (key === "shiftsentry:dismissed-announcement" ? stored : null) };
  new Function("localStorage", "document", ANNOUNCEMENT_BOOTSTRAP)(localStorage, { documentElement: { dataset } });
  return dataset.dismissedAnnouncement;
}

test("a dismissed announcement is known before the page is painted", () => {
  assert.equal(runBootstrap(JSON.stringify(ID)), ID);
  assert.equal(runBootstrap(null), undefined);
  assert.equal(runBootstrap("7"), undefined);
});

test("its style names that announcement only, and takes nothing but an id", () => {
  assert.equal(dismissedAnnouncementCss(ID), `[data-dismissed-announcement="${ID}"] [data-announcement]{display:none}`);
  assert.equal(dismissedAnnouncementCss(`"]{}</style><b>`), "");
});
