import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { forgetPublicDesign, KEEP_MS, keepPublicDesign, rememberedPublicDesign, RETRY_MS, type PublicDesign } from "./public-design-memory";

beforeEach(forgetPublicDesign);

/** A database that gives `answers` in turn and counts how often it was asked. An Error is a read that failed. */
function database(...answers: (PublicDesign | Error)[]) {
  const asked = { times: 0 };
  return { asked, ask: async () => { const answer = answers[asked.times++]; if (answer instanceof Error || !answer) throw answer ?? new Error("asked too often"); return answer; } };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("the database is asked once, however many pages open", async () => {
  const { ask, asked } = database("new");
  assert.deepEqual(await Promise.all([1, 2, 3].map(() => rememberedPublicDesign(ask, () => 0))), ["new", "new", "new"]);
  assert.equal(await rememberedPublicDesign(ask, () => KEEP_MS - 1), "new");
  assert.equal(asked.times, 1);
});

test("an old answer is served at once and asked again behind it", async () => {
  const { ask, asked } = database("current", "new");
  await rememberedPublicDesign(ask, () => 0);
  assert.equal(await rememberedPublicDesign(ask, () => KEEP_MS), "current");
  await settle();
  assert.equal(await rememberedPublicDesign(ask, () => KEEP_MS), "new");
  assert.equal(asked.times, 2);
});

test("a page opens on the new design when the database can't be asked, and picks up the real one later", async () => {
  const { ask, asked } = database(new Error("down"), "current");
  assert.equal(await rememberedPublicDesign(ask, () => 0), "new");
  assert.equal(await rememberedPublicDesign(ask, () => RETRY_MS - 1), "new");
  assert.equal(asked.times, 1, "a database in trouble is left alone for a while");
  await rememberedPublicDesign(ask, () => RETRY_MS);
  await settle();
  assert.equal(await rememberedPublicDesign(ask, () => RETRY_MS), "current");
});

test("a failed read never switches the site back", async () => {
  const { ask } = database("current", new Error("down"));
  await rememberedPublicDesign(ask, () => 0);
  await rememberedPublicDesign(ask, () => KEEP_MS);
  await settle();
  assert.equal(await rememberedPublicDesign(ask, () => KEEP_MS + 1), "current");
});

test("an admin's choice counts at once, and an older answer still on its way never undoes it", async () => {
  let answer: (design: PublicDesign) => void = () => {};
  const slow = () => new Promise<PublicDesign>((resolve) => { answer = resolve; });
  const first = rememberedPublicDesign(slow, () => 0);
  keepPublicDesign("new", 0);
  assert.equal(await rememberedPublicDesign(slow, () => 1), "new");
  answer("current");
  assert.equal(await first, "new", "the page that was waiting gets the choice too");
  assert.equal(await rememberedPublicDesign(slow, () => 1), "new");
});
