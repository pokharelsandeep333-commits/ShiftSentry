import { CARDS, type CardId, type DashboardDesign } from "./display-preferences";
import type { CardWidths, DashboardLayout } from "./dashboard-options";

/**
 * The Overview the viewer arranged themselves: every card on a grid of twelve
 * columns, with a size of its own. Pure, so the canvas, the Overview, its
 * loading view and the sketch in Settings all place cards the same way.
 *
 * Cards never overlap and never float: each one rests on the lowest card above
 * it that shares a column. So the reading order, the column and the size say
 * everything, and `y` is only what puts them in that order.
 */
export const COLUMNS = 12;
/** One step of height, in pixels. A card of `h` steps is `h * ROW` less the gap under it. */
export const ROW = 20;
export const GAP = 20;
export const MAX_HEIGHT = 200;
const MAX_Y = 4_000;

export type Placed = { id: CardId; x: number; y: number; w: number; h: number };

/** The narrowest each card still reads well at, on the narrowest computer layout. */
export const MIN_WIDTH: Record<CardId, number> = { cap: 5, climb: 5, next: 4, payday: 4, earnings: 5, history: 4, periods: 4, recent: 5, clock: 4 };

/** Rough heights, until a card has been drawn and measured. */
const USUAL_HEIGHT: Record<CardId, number> = { cap: 13, climb: 26, next: 22, payday: 13, earnings: 25, history: 21, periods: 13, recent: 23, clock: 7 };

/** Pixels a card of this height takes, without the gap under it. */
export const heightOf = (h: number) => h * ROW - GAP;
/** The height a card needs for content of this many pixels. */
export const stepsFor = (pixels: number) => clamp(Math.ceil((pixels + GAP - 0.5) / ROW), 1, MAX_HEIGHT);

function clamp(value: number, low: number, high: number) {
  return Math.max(low, Math.min(high, value));
}

const beside = (a: Placed, b: Placed) => a.x < b.x + b.w && b.x < a.x + a.w;
const bottom = (items: Placed[]) => items.reduce((most, item) => Math.max(most, item.y + item.h), 0);

/** Lets every card down onto the ones before it, in the order given. */
export function settle(items: Placed[]): Placed[] {
  const placed: Placed[] = [];
  for (const item of items) placed.push({ ...item, y: bottom(placed.filter((other) => beside(other, item))) });
  return placed;
}

/** Top to bottom, then left to right: the order the cards are read in, and settled in. */
export function inOrder(items: Placed[]): Placed[] {
  return [...items].sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Every place `card` could land at its own column and size, each with the layout it makes. */
function landings(others: Placed[], card: Placed) {
  const order = inOrder(others);
  return Array.from({ length: order.length + 1 }, (_, index) => {
    const items = settle([...order.slice(0, index), card, ...order.slice(index)]);
    return { items, y: items[index].y };
  });
}

/** `card` dropped at its `x` and as near to `y` as it can rest; the others make room. */
export function drop(items: Placed[], card: Placed): Placed[] {
  const x = clamp(Math.round(card.x), 0, COLUMNS - card.w);
  const choices = landings(items.filter(({ id }) => id !== card.id), { ...card, x });
  // On a tie the first keeps the cards beside it where they are.
  return choices.reduce((best, choice) => Math.abs(choice.y - card.y) < Math.abs(best.y - card.y) ? choice : best).items;
}

export type Direction = "left" | "right" | "up" | "down";

/** One step with an arrow key: a column sideways, or past the next card up or down. */
export function nudge(items: Placed[], id: CardId, direction: Direction): Placed[] {
  const card = items.find((item) => item.id === id);
  if (!card) return items;
  if (direction === "left" || direction === "right") {
    const x = clamp(card.x + (direction === "left" ? -1 : 1), 0, COLUMNS - card.w);
    return x === card.x ? items : drop(items, { ...card, x });
  }
  const up = direction === "up";
  const next = landings(items.filter((item) => item.id !== id), card)
    .filter(({ y }) => up ? y < card.y : y > card.y)
    .sort((a, b) => up ? b.y - a.y : a.y - b.y)[0];
  return next?.items ?? items;
}

export type Edge = "left" | "right" | "bottom" | "corner";

/**
 * `id` pulled by one edge to a new column or height. A card growing sideways
 * first takes the room from the cards right beside it, down to the narrowest
 * they go; whatever still doesn't fit moves down. `from` is the layout when the
 * pull began, so pulling back undoes it.
 */
export function resize(from: Placed[], id: CardId, edge: Edge, column: number, h: number, least = 1): Placed[] {
  const card = from.find((item) => item.id === id);
  if (!card) return from;
  const narrow = MIN_WIDTH[id];
  let { x, w } = card;
  if (edge === "left") {
    x = clamp(Math.round(column), 0, card.x + card.w - narrow);
    w = card.x + card.w - x;
  } else if (edge !== "bottom") {
    w = clamp(Math.round(column) - card.x, narrow, COLUMNS - card.x);
  }
  const sized = { ...card, x, w, h: edge === "bottom" || edge === "corner" ? clamp(Math.round(h), least, MAX_HEIGHT) : card.h };
  const level = (other: Placed) => other.y < card.y + card.h && card.y < other.y + other.h;
  const items = from.map((other) => {
    if (other.id === id) return sized;
    if (!level(other)) return other;
    const min = MIN_WIDTH[other.id];
    const pushedRight = x + w - other.x;
    if (other.x >= card.x + card.w && pushedRight > 0) {
      const width = Math.max(min, other.w - pushedRight);
      return other.x + other.w - width >= x + w ? { ...other, x: other.x + other.w - width, w: width } : other;
    }
    const pushedLeft = other.x + other.w - x;
    if (other.x + other.w <= card.x && pushedLeft > 0 && other.w - pushedLeft >= min) return { ...other, w: other.w - pushedLeft };
    return other;
  });
  return settle(inOrder(items));
}

/** Raises every card that is lower than what is in it, and lets the rest down onto them. */
export function fit(items: Placed[], needs: Partial<Record<CardId, number>>): Placed[] {
  return settle(inOrder(items).map((item) => ({ ...item, h: Math.max(item.h, needs[item.id] ?? 1) })));
}

/** A card coming back from the hidden ones: at the foot, as wide as it usually is. */
export function add(items: Placed[], id: CardId, h = USUAL_HEIGHT[id]): Placed[] {
  return settle([...inOrder(items), { id, x: 0, y: bottom(items), w: id === "next" || id === "payday" ? 4 : id === "cap" || id === "clock" ? COLUMNS : 6, h }]);
}

/**
 * Where the rows of a design (`dashboardRows`) sit on the grid: what the canvas
 * opens on before anything was arranged, and what the sketch in Settings shows.
 */
export function startingLayout(rows: CardId[][], design: DashboardDesign, widths: CardWidths = {}, heights: Partial<Record<CardId, number>> = {}): Placed[] {
  const size = (id: CardId) => heights[id] ?? USUAL_HEIGHT[id];
  const items: Placed[] = [];
  const put = (id: CardId, x: number, w: number, h = size(id)) => { items.push({ id, x, y: bottom(items.filter((other) => beside(other, { id, x, y: 0, w, h }))), w, h }); };
  const upcoming = (row: CardId[]) => row.every((id) => id === "next" || id === "payday");

  if (design === "flow") {
    const lead = rows.findIndex((row) => !row.every((id) => id === "cap" || id === "clock"));
    const side = rows.findIndex((row) => row.every((id) => (id === "next" || id === "payday") && widths[id] !== "full"));
    const besideColumn = side !== -1 && rows.length - (lead === -1 ? rows.length : lead) - 1 > 0;
    rows.forEach((row, index) => {
      if (index === side && besideColumn) row.forEach((id) => put(id, 8, 4));
      else if (index < lead) put(row[0], 0, COLUMNS);
      else {
        const column = besideColumn ? 8 : COLUMNS;
        const each = Math.floor(column / row.length);
        const tallest = Math.max(...row.map(size));
        row.forEach((id, place) => put(id, place * each, each, tallest));
      }
    });
    return settle(inOrder(items));
  }

  for (const row of rows) {
    const [first, second, third] = row;
    if (row.length === 1) { put(first, 0, COLUMNS); continue; }
    const paired = widths[first] === "pair";
    if (design === "classic" && upcoming(row) && !paired) { row.forEach((id) => put(id, 0, COLUMNS)); continue; }
    const left = paired ? 6 : upcoming(row) ? 8 : design === "classic" ? (first === "climb" ? 7 : 6) : 5;
    const right = size(second) + (third ? size(third) : 0);
    const tallest = Math.max(size(first), right);
    put(first, 0, left, tallest);
    put(second, left, COLUMNS - left, third ? size(second) : tallest);
    if (third) put(third, left, COLUMNS - left, tallest - size(second));
  }
  return settle(inOrder(items));
}

export function savedLayout(items: Placed[]): DashboardLayout {
  return Object.fromEntries(items.map(({ id, x, y, w, h }) => [id, [x, Math.min(y, MAX_Y), w, h]]));
}

/**
 * The saved layout with the cards there are now: one that is shown but was never
 * placed goes to the foot, and one that can't show leaves no gap. A running
 * shift clock that is hidden comes first, as in every design.
 */
export function placedCards(layout: DashboardLayout, shown: CardId[]): Placed[] {
  const known = shown.flatMap((id): Placed[] => {
    const place = layout[id];
    if (!place) return [];
    const [x, y, w, h] = place;
    return [{ id, x, y, w, h }];
  });
  let items = settle(inOrder(known));
  for (const id of shown) {
    if (layout[id]) continue;
    items = id === "clock" && shown[0] === "clock" ? settle([{ id, x: 0, y: 0, w: COLUMNS, h: USUAL_HEIGHT.clock }, ...items]) : add(items, id);
  }
  return items;
}

/** What to draw of the viewer's own layout, given the design's `rows`, or null when they never made one. */
export function arrangedCards(layout: DashboardLayout | undefined, rows: CardId[][]): Placed[] | null {
  return layout && Object.keys(layout).length > 0 && rows.length > 0 ? placedCards(layout, rows.flat()) : null;
}

/**
 * Flow keeps Up next and Payday in view while the page scrolls. In a layout of
 * the viewer's own that still works for those with nothing under them: both,
 * when they stand one on the other, or else the one that comes last.
 */
export function staysInView(items: Placed[]): CardId[] {
  const free = (item: Placed, but?: CardId) => !items.some((other) => other.id !== but && other.y >= item.y + item.h && beside(other, item));
  const side = inOrder(items.filter(({ id, w }) => (id === "next" || id === "payday") && w < COLUMNS));
  const last = side.at(-1);
  if (!last || !free(last)) return [];
  const above = side.length > 1 ? side[0] : null;
  return above && above.x === last.x && above.w === last.w && above.y + above.h === last.y ? [above.id, last.id] : [last.id];
}

/** How much a card with a choice of detail shows, from least to most. */
export const LEVELS = {
  cap: ["compact", "standard", "detailed"],
  next: [1, 2, 3, 4],
  recent: [3, 4, 5, 6, 7, 8, 9, 10],
} as const;
export type LevelCard = keyof typeof LEVELS;
export const hasLevels = (id: CardId): id is LevelCard => id in LEVELS;

/**
 * The detail that fits a height: the most whose content is no taller, or the
 * least there is. `heights` are the ones measured or worked out so far.
 */
export function levelFor(heights: number[], h: number) {
  let best = 0;
  heights.forEach((height, index) => { if (height <= h) best = index; });
  return best;
}

/** Cards that are on neither the canvas nor hidden for a reason of their own. */
export const hiddenCards = (shown: CardId[]) => CARDS.filter((id) => !shown.includes(id));
