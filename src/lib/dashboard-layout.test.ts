import assert from "node:assert/strict";
import { test } from "node:test";
import { add, arrangedCards, COLUMNS, drop, fit, heightOf, inOrder, LEVELS, levelFor, MIN_WIDTH, nudge, placedCards, resize, savedLayout, settle, startingLayout, staysInView, stepsFor, type Edge, type Placed } from "./dashboard-layout";
import { dashboardOptionsFor } from "./dashboard-options";
import { CARDS, dashboardRows, DESIGNS, type CardId } from "./display-preferences";

const card = (id: CardId, x: number, y: number, w: number, h: number): Placed => ({ id, x, y, w, h });
const at = (items: Placed[], id: CardId) => items.find((item) => item.id === id)!;

/** Every card once, inside the columns, on nobody else, and resting on something. */
function sound(items: Placed[], ids: CardId[], what: string) {
  assert.deepEqual(items.map(({ id }) => id).sort(), [...ids].sort(), `${what}: every card once`);
  for (const a of items) {
    assert.ok(a.x >= 0 && a.w >= 1 && a.x + a.w <= COLUMNS && a.y >= 0 && a.h >= 1, `${what}: ${a.id} is inside`);
    for (const b of items) if (a !== b) assert.ok(a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h, `${what}: ${a.id} is on ${b.id}`);
    assert.ok(a.y === 0 || items.some((b) => b !== a && b.y + b.h === a.y && b.x < a.x + a.w && a.x < b.x + b.w), `${what}: ${a.id} hangs in the air`);
  }
}

const TWO = [card("cap", 0, 0, 6, 10), card("climb", 6, 0, 6, 14), card("recent", 0, 14, 12, 20)];

test("heights and steps turn into each other", () => {
  for (let h = 1; h < 60; h++) assert.equal(stepsFor(heightOf(h)), h);
  assert.equal(stepsFor(heightOf(9) + 1), 10, "content is never cut off");
});

test("cards fall as far up as they can and keep their order", () => {
  assert.deepEqual(settle([card("cap", 0, 9, 6, 4), card("next", 0, 40, 6, 3), card("climb", 6, 70, 6, 5)]).map(({ y }) => y), [0, 4, 0]);
});

test("a dropped card lands where it was let go, and the others make room", () => {
  const above = drop(TWO, { ...at(TWO, "recent"), x: 0, y: -2 });
  assert.equal(at(above, "recent").y, 0);
  assert.equal(at(above, "cap").y, 20);
  assert.equal(at(above, "climb").y, 20);
  const right = drop(TWO, { ...at(TWO, "cap"), x: 8.4, y: 13 });
  assert.equal(at(right, "cap").x, 6, "kept inside the columns");
  assert.equal(at(right, "cap").y, 14);
  const back = drop(TWO, { ...at(TWO, "cap"), x: 0.2, y: 0.4 });
  for (const item of TWO) assert.deepEqual(at(back, item.id), item, "let go where it was, nothing moves");
});

test("arrow keys go a column sideways, or past the next card", () => {
  assert.equal(at(nudge(TWO, "cap", "right"), "cap").x, 1);
  assert.equal(nudge(TWO, "cap", "left"), TWO);
  assert.equal(nudge(TWO, "cap", "up"), TWO);
  assert.ok(at(nudge(TWO, "recent", "up"), "recent").y < 14);
  assert.ok(at(nudge(TWO, "climb", "down"), "climb").y > 0);
});

test("a wider card takes room beside it, then pushes down, and pulling back undoes it", () => {
  const wider = resize(TWO, "cap", "right", 7, 0);
  assert.deepEqual([at(wider, "cap").w, at(wider, "climb").x, at(wider, "climb").w], [7, 7, 5]);
  const pushed = resize(TWO, "cap", "right", 9, 0);
  assert.equal(at(pushed, "climb").y, 10, "no room left at its narrowest, so it moves down");
  assert.equal(at(pushed, "climb").w, 6);
  assert.deepEqual(resize(TWO, "cap", "right", 6, 0), settle(inOrder(TWO)));
  const left = resize(TWO, "climb", "left", 5, 0);
  assert.deepEqual([at(left, "climb").x, at(left, "climb").w, at(left, "cap").w], [5, 7, 5]);
  assert.equal(at(resize(TWO, "climb", "left", 11, 0), "climb").w, MIN_WIDTH.climb);
  assert.equal(at(resize(TWO, "cap", "bottom", 0, 3, 8), "cap").h, 8, "never lower than what is in it");
});

test("a height shows as much as fits in it", () => {
  assert.equal(levelFor([10, 14, 18], 9), 0);
  assert.equal(levelFor([10, 14, 18], 17), 1);
  assert.equal(levelFor([10, 14, 18], 40), 2);
  for (const count of LEVELS.recent) assert.equal(dashboardOptionsFor({ recentCount: count }).recentCount, count);
  for (const count of LEVELS.next) assert.equal(dashboardOptionsFor({ nextCount: count }).nextCount, count);
  for (const detail of LEVELS.cap) assert.equal(dashboardOptionsFor({ capDetail: detail }).capDetail, detail);
});

test("every design starts from a whole layout, whatever is shown", () => {
  for (const design of DESIGNS) for (let mask = 1; mask < 2 ** CARDS.length; mask++) {
    const cards = CARDS.filter((_, index) => mask & (1 << index));
    for (const order of [cards, [...cards].reverse()]) sound(startingLayout(dashboardRows(order, true, true, false, undefined, design), design), order, `${design} ${order}`);
  }
});

test("a saved layout comes back as it was", () => {
  for (const design of DESIGNS) {
    const items = startingLayout(dashboardRows([...CARDS], true, true, false, undefined, design), design);
    const { layout } = dashboardOptionsFor({ layout: JSON.parse(JSON.stringify(savedLayout(items))) });
    assert.deepEqual(inOrder(placedCards(layout!, [...CARDS])), inOrder(items));
  }
  for (const layout of [{ cap: [7, 0, 6, 4] }, { cap: [0, 0, 6] }, { cap: [0, 0, 0, 4] }, { cap: [0.5, 0, 6, 4] }, { other: [0, 0, 6, 4] }]) assert.deepEqual(dashboardOptionsFor({ layout }), {});
});

test("a card that can't show leaves no gap, and a new or running one finds a place", () => {
  const layout = savedLayout(TWO);
  assert.equal(arrangedCards(undefined, [["cap"]]), null);
  assert.equal(arrangedCards({}, [["cap"]]), null);
  assert.equal(at(arrangedCards(layout, [["climb"], ["recent"]])!, "climb").y, 0);
  sound(arrangedCards(layout, [["cap", "climb"], ["recent"], ["payday"]])!, ["cap", "climb", "recent", "payday"], "new card");
  assert.equal(at(arrangedCards(layout, [["cap", "climb"], ["recent"], ["payday"]])!, "payday").y, 34);
  assert.equal(at(arrangedCards(layout, [["clock"], ["cap"], ["recent"]])!, "clock").y, 0, "a hidden clock that runs comes first");
});

test("Up next and Payday stay in view only with nothing under them", () => {
  const side = [card("climb", 0, 0, 8, 30), card("next", 8, 0, 4, 10), card("payday", 8, 10, 4, 8)];
  assert.deepEqual(staysInView(side), ["next", "payday"]);
  assert.deepEqual(staysInView([...side, card("recent", 6, 30, 6, 10)]), []);
  assert.deepEqual(staysInView([side[0], side[1], card("history", 8, 10, 4, 9), card("payday", 8, 19, 4, 8)]), ["payday"]);
  assert.deepEqual(staysInView([card("next", 0, 0, COLUMNS, 10)]), []);
});

test("no way of moving or pulling cards makes them overlap, lose one or leave the page", () => {
  // The same made-up numbers every time, so a failure can be run again.
  let seed = 7;
  const random = (below: number) => { seed = seed * 16807 % 2147483647; return seed % below; };
  const edges: Edge[] = ["left", "right", "bottom", "corner"];
  let items = startingLayout(dashboardRows([...CARDS], true, true, false, undefined, "flow"), "flow");
  let shown: CardId[] = [...CARDS];
  for (let turn = 0; turn < 4_000; turn++) {
    const id = shown[random(shown.length)];
    const kind = random(6);
    if (kind === 0) items = drop(items, { ...at(items, id), x: random(16) - 2, y: random(140) - 5 });
    else if (kind === 1) items = nudge(items, id, (["left", "right", "up", "down"] as const)[random(4)]);
    else if (kind < 4) items = resize(items, id, edges[random(4)], random(15) - 1, random(40), 5);
    else if (kind === 4) items = fit(items, { [id]: random(30) + 1 });
    else if (shown.length > 1 && random(2)) { shown = shown.filter((other) => other !== id); items = settle(inOrder(items.filter((item) => item.id !== id))); }
    else { const hidden = CARDS.find((other) => !shown.includes(other)); if (hidden) { shown = [...shown, hidden]; items = add(items, hidden); } }
    sound(items, shown, `turn ${turn}, ${id}`);
    for (const item of items) assert.ok(item.w >= MIN_WIDTH[item.id], `turn ${turn}: ${item.id} is too narrow`);
  }
});
