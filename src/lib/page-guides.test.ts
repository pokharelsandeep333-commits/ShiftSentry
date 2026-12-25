import assert from "node:assert/strict";
import test from "node:test";
import { GUIDES, HOW_TO, guideAt, guideFrom, guideHref, howToHref, nextStep, resumeAfter } from "./page-guides";

test("a guide goes tip by tip and then ends", () => {
  assert.deepEqual(nextStep(guideAt("job")), { guide: "job", step: "rate" });
  assert.equal(nextStep(guideAt("job", "save")), null);
  for (const nothing of [undefined, null, "", "constructor", "tax", ["job"]]) assert.equal(guideFrom(nothing), null);
  assert.equal(guideFrom("pay-period"), "pay-period");
});

test("a new job's guide comes back at its button, once its name and rate are behind it", () => {
  assert.equal(resumeAfter(null), null);
  assert.equal(resumeAfter(guideAt("job", "rate")), null);
  assert.deepEqual(resumeAfter(guideAt("job", "tax")), { guide: "job", step: "save" });
  assert.equal(resumeAfter(guideAt("google", "shifts")), null);
});

test("a guide's address keeps the query and the place on the page", () => {
  assert.equal(guideHref("/jobs/new", "job"), "/jobs/new?guide=job");
  assert.equal(guideHref("/jobs/a/settings?from=x#pay-period", "pay-period"), "/jobs/a/settings?from=x&guide=pay-period#pay-period");
});

test("How to opens the page its guide runs on, or the step that has to come first", () => {
  assert.deepEqual(HOW_TO.map(({ topic }) => topic).sort(), Object.keys(GUIDES).sort());
  const none = { jobs: [], google: "not-connected" as const };
  for (const topic of ["job", "shift", "pay-period", "job-google"] as const) assert.equal(howToHref(topic, none), "/jobs/new?guide=job", topic);
  assert.equal(howToHref("google", none), "/settings?guide=google#google-calendar");

  const jobs = [{ id: "a", scheduled: true, synced: true }, { id: "b", scheduled: false, synced: false }];
  assert.equal(howToHref("shift", { jobs, google: "off" }), "/shifts/new?guide=shift");
  assert.equal(howToHref("pay-period", { jobs, google: "off" }), "/jobs/b/settings?guide=pay-period#pay-period");
  assert.equal(howToHref("pay-period", { jobs: jobs.slice(0, 1), google: "off" }), "/jobs/a/settings?guide=pay-period#pay-period");
  assert.equal(howToHref("google", { jobs, google: "off" }), "/");
  assert.equal(howToHref("job-google", { jobs, google: "not-connected" }), "/settings?guide=google#google-calendar");
  assert.equal(howToHref("job-google", { jobs, google: "connected" }), "/jobs/b/settings?guide=job-google#google-calendar");
});
