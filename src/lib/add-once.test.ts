import assert from "node:assert/strict";
import { test } from "node:test";
import { redirect } from "next/navigation";
import { NEW_ID, newRowId, sendOnce, storeOnce } from "./add-once";

type Row = { id: string; name: string; rate: string };

/** An add as the app does it: a table with a primary key, and an answer that can get lost after the row is stored. */
function adding({ moves = false } = {}) {
  const table: Row[] = [];
  const line = { cut: false };
  const send = sendOnce<string>(async (_previous, form) => {
    const id = String(form.get(NEW_ID)), values = { name: String(form.get("name")), rate: String(form.get("rate")) };
    const stored = await storeOnce(
      async () => {
        if (table.some((row) => row.id === id)) return { data: null, error: { code: "23505" } };
        table.push({ id, ...values });
        return { data: { id }, error: null };
      },
      async () => {
        const row = table.find((candidate) => candidate.id === id);
        if (row) Object.assign(row, values);
        return { data: row ? { id } : null, error: null };
      },
    );
    if (line.cut) throw new TypeError("Failed to fetch");
    if (stored.error) return "refused";
    if (moves) redirect("/jobs/1");
    return "added";
  }, (state) => state === "added");
  const press = (name: string, rate: string) => {
    const form = new FormData();
    form.set("name", name); form.set("rate", rate);
    return send("", form);
  };
  return { table, line, press };
}

test("sending again after a lost answer stores one row", async () => {
  const { table, line, press } = adding();
  line.cut = true;
  await assert.rejects(press("Union", "1"));
  await assert.rejects(press("Union", "1"));
  line.cut = false;
  assert.equal(await press("Union", "1"), "added");
  assert.equal(table.length, 1);
});

test("a value corrected before sending again is the one kept", async () => {
  const { table, line, press } = adding();
  line.cut = true;
  await assert.rejects(press("Union", "10"));
  line.cut = false;
  await press("Union", "1");
  assert.deepEqual(table.map(({ name, rate }) => [name, rate]), [["Union", "1"]]);
});

test("the same thing added twice on purpose is two rows", async () => {
  const { table, press } = adding();
  await press("Union", "1");
  await press("Union", "1");
  assert.equal(table.length, 2);
});

test("an add that moves to another page counts as done, also from a form that stays open", async () => {
  const { table, line, press } = adding({ moves: true });
  line.cut = true;
  await assert.rejects(press("Union", "1"), TypeError);
  line.cut = false;
  await assert.rejects(press("Union", "1"), /NEXT_REDIRECT/);
  await assert.rejects(press("Union", "1"), /NEXT_REDIRECT/);
  assert.equal(table.length, 2);
});

test("a refusal that isn't a repeat is passed on, and a form without an id only inserts", async () => {
  const refused = { data: null, error: { code: "23514" } };
  assert.equal(await storeOnce(async () => refused, async () => ({ data: null, error: null })), refused);
  assert.equal(await storeOnce(async () => refused, async () => ({ data: null, error: { code: "57014" } })), refused);
  assert.equal(await storeOnce(async () => refused, null), refused);
});

test("the id is a UUID, with and without the browser's own function", () => {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  assert.match(newRowId(), uuid);
  const own = Object.getOwnPropertyDescriptor(crypto, "randomUUID");
  Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
  try { assert.match(newRowId(), uuid); } finally {
    if (own) Object.defineProperty(crypto, "randomUUID", own); else delete (crypto as { randomUUID?: unknown }).randomUUID;
  }
});
