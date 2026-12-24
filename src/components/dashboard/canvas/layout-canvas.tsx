"use client";

import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { EyeOff } from "lucide-react";
import { CARD_LOOK } from "@/components/dashboard/card-look";
import { ClassicCard } from "@/components/dashboard/classic/dashboard-grid";
import { CurrentCard } from "@/components/dashboard/dashboard-grid";
import { FlowCard } from "@/components/dashboard/flow/dashboard-grid";
import grid from "@/components/dashboard/layout-grid.module.css";
import { DESIGN_NAMES, designFor, layoutWidths } from "@/lib/dashboard-design";
import { add, COLUMNS, drop, fit, GAP, hasLevels, heightOf, hiddenCards, inOrder, LEVELS, levelFor, MIN_WIDTH, nudge, resize, ROW, settle, startingLayout, staysInView, stepsFor, type Direction, type Edge, type LevelCard, type Placed } from "@/lib/dashboard-layout";
import type { DashboardOptions } from "@/lib/dashboard-options";
import { dashboardRows, hideCard, placeCard, type CardId } from "@/lib/display-preferences";
import { cn } from "@/lib/utils";
import type { Draft } from "./arrange-overview";
import { CanvasDock, CanvasHeader, LeaveDialog } from "./canvas-chrome";
import styles from "./canvas.module.css";

export type CanvasView = "computer" | "phone";
type Needs = Partial<Record<CardId, number>>;
type Point = { x: number; y: number };
type Box = { left: number; top: number; width: number; height: number };
type Gesture = {
  id: CardId;
  edge: Edge | null;
  /** Taken from the hidden cards rather than from the canvas. */
  fromDock: boolean;
  pointerId: number;
  start: Point;
  now: Point;
  /** Where on the card it was taken hold of, in the canvas's own pixels. */
  hold: Point;
  box: Box;
  from: Placed[];
  options: DashboardOptions;
  active: boolean;
  wait?: number;
  items: Placed[] | null;
};
/** What a gesture draws: the card under the pointer, and the places everything else has made for it. */
type Live = { id: CardId; card: Placed; edge: Edge | null; items: Placed[]; box: Box; over: "canvas" | "dock" };

const STANDALONE = { classic: ClassicCard, clean: CurrentCard, bold: CurrentCard, flow: FlowCard };
/** How long a finger rests on a card before it lifts, so a swipe still scrolls. */
const HOLD_MS = 280;
const MOUSE_SLOP = 4;
const TOUCH_SLOP = 10;
const PHONE_WIDTH = 358;
/** The narrowest page that lays cards out in columns (`overview` in layout-grid.module.css). */
const COMPUTER_WIDTH = 784;
const EDGES: Edge[] = ["left", "right", "bottom", "corner"];

/** The width the Overview really has on this screen, so a card wraps here as it will there. */
function pageWidth() {
  const main = document.getElementById("main-content");
  if (!main) return 0;
  const { paddingLeft, paddingRight } = getComputedStyle(main);
  return main.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
}

const within = (rect: DOMRect | undefined, { x, y }: Point) => !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

const DETAIL = { cap: "capDetail", next: "nextCount", recent: "recentCount" } as const;
const USUAL_LEVEL = { cap: 1, next: 3, recent: 2 };
function levelOf(options: DashboardOptions, id: LevelCard) {
  const at = (LEVELS[id] as readonly unknown[]).indexOf(options[DETAIL[id]]);
  return at === -1 ? USUAL_LEVEL[id] : at;
}
/** The card at another level of detail. Its usual one is stored as nothing at all. */
function withLevel(options: DashboardOptions, id: LevelCard, level: number): DashboardOptions {
  if (level === levelOf(options, id)) return options;
  return { ...options, [DETAIL[id]]: level === USUAL_LEVEL[id] ? undefined : LEVELS[id][level] };
}
function levelWords(options: DashboardOptions, id: CardId) {
  if (!hasLevels(id)) return "";
  if (id === "cap") return ["compact", "standard", "every job"][levelOf(options, id)];
  const count = LEVELS[id][levelOf(options, id)];
  return `${count} shift${count === 1 ? "" : "s"}`;
}

export type LayoutCanvasProps = {
  content: Record<CardId, ReactNode>;
  draft: Draft;
  options: DashboardOptions;
  sampled: boolean;
  samplePeriods: boolean;
  jobCount: number;
  recentCount: number;
  nextCount: number;
  onChange: (next: Draft) => void;
  onTrial: (options: DashboardOptions | null) => void;
  changed: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReset?: () => void;
  saving: boolean;
  problem: string;
  onSave: () => void;
  onLeave: () => void;
};

/**
 * The canvas over the whole window. A card is moved by dragging it from
 * anywhere on it and sized by pulling an edge; the others make room at once,
 * and never overlap (dashboard-layout.ts). Cards that list things show more of
 * them the taller they are. Everything also works from the keyboard.
 */
export function LayoutCanvas(props: LayoutCanvasProps) {
  const { content, draft, options, sampled, samplePeriods, jobCount, recentCount, nextCount, onChange, onTrial, changed, saving, onLeave } = props;
  const { cards } = draft;
  const design = designFor(options);
  const Card = STANDALONE[design];
  const widths = layoutWidths(options);
  const instructions = useId();

  // Only ever drawn in the browser, after a click, so the window can be asked.
  const [page] = useState(pageWidth);
  const [windowSize, setWindowSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  const roomy = windowSize.width >= 640;
  const [chosenView, setView] = useState<CanvasView>(page >= COMPUTER_WIDTH ? "computer" : "phone");
  const view = roomy ? chosenView : "phone";
  const surfaceWidth = view === "phone" ? PHONE_WIDTH : page >= COMPUTER_WIDTH ? page : 1040;
  const widest = (windowSize.width - (roomy ? 64 : 32)) / surfaceWidth;
  const [chosenZoom, setZoom] = useState(() => window.innerHeight < 760 || window.innerWidth < 640 ? 0.75 : 1);
  const zoom = Math.min(chosenZoom, widest, 1);

  const [needs, setNeeds] = useState<Needs>({});
  const [live, setLive] = useState<Live | null>(null);
  const [selected, setSelected] = useState<CardId | null>(null);
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);

  const dialog = useRef<HTMLDialogElement>(null);
  const leaving = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const contents = useRef(new Map<CardId, HTMLElement>());
  const controls = useRef(new Map<CardId, HTMLElement>());
  const learned = useRef(new Map<string, number>());
  const gesture = useRef<Gesture | null>(null);
  const latest = useRef<{ lift: () => void; scrollAlong: () => void }>(null);
  const suppressClick = useRef(false);
  const focusNext = useRef<CardId | null>(null);

  const step = (surfaceWidth + GAP) / COLUMNS;
  const widthOf = (w: number) => w * step - GAP;

  const base = useMemo(() => {
    if (view === "phone") return settle(cards.map((id) => ({ id, x: 0, y: 0, w: COLUMNS, h: needs[id] ?? 14 })));
    if (draft.items) return draft.items;
    // The charts open at the height the design gives them, a little over the least they go to.
    const heights = design === "flow" ? { ...needs, climb: (needs.climb ?? 23) + 3, history: (needs.history ?? 18) + 3 } : needs;
    return startingLayout(dashboardRows(cards, true, true, false, widths, design), design, widths, heights);
  }, [view, cards, draft.items, design, widths, needs]);
  const items = fit(live?.items ?? base, needs);
  const hidden = hiddenCards(cards);
  const pinned = view === "computer" && design === "flow" ? staysInView(items) : [];

  // ---- Measuring --------------------------------------------------------

  // What a card needs depends on its width, its detail and what is in it.
  const drawn = view + design + items.map(({ id, w }) => id + w).sort().join() + JSON.stringify([options.capDetail, options.recentCount, options.nextCount, cards]);
  const measured = useRef("");
  // Open before anything is measured: a closed dialog has no size.
  // It takes the focus itself, or its first button would open with a ring on it.
  useLayoutEffect(() => {
    if (dialog.current?.open) return;
    dialog.current?.showModal();
    dialog.current?.focus();
    dialog.current?.toggleAttribute("data-touch", window.matchMedia("(hover: none)").matches);
  }, []);
  const noteInput = ({ pointerType }: ReactPointerEvent) => { dialog.current?.toggleAttribute("data-touch", pointerType === "touch"); };
  useLayoutEffect(() => {
    const element = surface.current;
    if (!element || measured.current === drawn) return;
    measured.current = drawn;
    const scale = element.getBoundingClientRect().width / surfaceWidth;
    element.dataset.measuring = "";
    const found: Needs = {};
    contents.current.forEach((card, id) => { found[id] = stepsFor(card.getBoundingClientRect().height / scale); });
    delete element.dataset.measuring;
    for (const { id, w } of items) if (hasLevels(id) && found[id]) learned.current.set(`${view} ${id} ${w} ${levelOf(options, id)}`, found[id]);
    if (Object.entries(found).some(([id, h]) => needs[id as CardId] !== h)) setNeeds({ ...needs, ...found });
  }, [drawn, items, needs, options, surfaceWidth, view]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  /** The height of each level of detail at this width: measured where it was drawn, worked out from there otherwise. */
  function levelHeights(id: LevelCard, w: number) {
    const now = levelOf(options, id);
    const known = (level: number) => learned.current.get(`${view} ${id} ${w} ${level}`);
    const there = known(now) ?? needs[id] ?? 1;
    const extra = (level: number) => id === "cap" ? [-9, 0, 2 * jobCount][level]
      : id === "next" ? Math.min(LEVELS.next[level], nextCount) * 3 : Math.min(LEVELS.recent[level], recentCount) * 3.4;
    return LEVELS[id].map((_, level) => known(level) ?? Math.max(1, Math.round(there + extra(level) - extra(now))));
  }

  /** The layout and the detail with `id` pulled by `edge` to a column or a height. */
  function pull(from: Placed[], id: CardId, edge: Edge, column: number, h: number) {
    let least = needs[id] ?? 1;
    let detail = options;
    if (hasLevels(id) && (edge === "bottom" || edge === "corner")) {
      const heights = levelHeights(id, items.find((item) => item.id === id)?.w ?? COLUMNS);
      const level = levelFor(heights, h);
      detail = withLevel(options, id, level);
      least = heights[level];
    }
    return { items: resize(from, id, edge, column, h, least), detail };
  }

  // ---- Changes ----------------------------------------------------------

  function announce(text: string) {
    // The same words twice are only read again if something in them changed.
    setNotice((current) => current === text ? `${text}\u200b` : text);
  }

  function commit(next: Placed[], text: string, detail = options) {
    const placed = settle(inOrder(next));
    const missing = placed.filter(({ id }) => !draft.items?.some((item) => item.id === id));
    if (view === "phone") onChange({ cards: placed.map(({ id }) => id), items: draft.items && missing.reduce((all, { id }) => add(all, id, needs[id]), draft.items), options: detail });
    else onChange({ cards: [...cards, ...placed.map(({ id }) => id).filter((id) => !cards.includes(id))], items: placed, options: detail });
    announce(text);
  }

  const where = (next: Placed[], id: CardId) => `position ${inOrder(next).findIndex((item) => item.id === id) + 1} of ${next.length}`;

  function hide(id: CardId) {
    if (cards.length <= 1) { announce(`Overview keeps at least one card, so ${CARD_LOOK[id].name} stays.`); return; }
    const next = hideCard(cards, id);
    focusNext.current = next[Math.min(cards.indexOf(id), next.length - 1)];
    setSelected(null);
    onChange({ ...draft, cards: next, items: draft.items && settle(inOrder(draft.items.filter((item) => item.id !== id))) });
    announce(`${CARD_LOOK[id].name} hidden. Bring it back from the bar at the foot.`);
  }

  function show(id: CardId) {
    focusNext.current = id;
    setSelected(id);
    onChange({ ...draft, cards: placeCard(cards, id, cards.length), items: draft.items && add(draft.items, id, needs[id]) });
    announce(`${CARD_LOOK[id].name} added at the foot of your Overview.`);
  }

  // The keyboard's card keeps the focus, and is scrolled just far enough to be seen.
  useLayoutEffect(() => {
    const id = focusNext.current;
    const control = id && controls.current.get(id);
    const pane = stage.current;
    const item = items.find((entry) => entry.id === id);
    if (!control || !pane || !item || !surface.current) return;
    focusNext.current = null;
    control.focus({ preventScroll: true });
    const top = surface.current.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop + item.y * ROW * zoom;
    const foot = top + heightOf(item.h) * zoom;
    if (top < pane.scrollTop + 24 || foot - top > pane.clientHeight - 48) pane.scrollTop = top - 24;
    else if (foot > pane.scrollTop + pane.clientHeight - 24) pane.scrollTop = foot - pane.clientHeight + 24;
  });

  // ---- Pointer ----------------------------------------------------------

  const toCanvas = ({ x, y }: Point) => {
    const rect = surface.current!.getBoundingClientRect();
    return { x: (x - rect.left) / zoom, y: (y - rect.top) / zoom };
  };
  /** A hidden card as it would first stand on the canvas. */
  function incoming(from: Placed[], id: CardId): Placed {
    const card = add(from, id, needs[id]).find((entry) => entry.id === id)!;
    return view === "phone" ? { ...card, x: 0, w: COLUMNS } : card;
  }
  const boxOf = ({ x, y, w, h }: Placed): Box => ({ left: x * step, top: y * ROW, width: widthOf(w), height: heightOf(h) });

  function begin(event: ReactPointerEvent<HTMLElement>, id: CardId, edge: Edge | null, fromDock = false) {
    if (gesture.current || saving || !event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    const start = { x: event.clientX, y: event.clientY };
    const item = items.find((entry) => entry.id === id) ?? incoming(items, id);
    const box = boxOf(item);
    const at = toCanvas(start);
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      id, edge, fromDock, pointerId: event.pointerId, start, now: start, box, from: items, options, active: false, items: null,
      hold: fromDock ? { x: box.width / 2, y: 28 } : { x: at.x - box.left, y: at.y - box.top },
    };
    // A finger on a card waits, so that a swipe scrolls. One on an edge can only mean the edge.
    if (event.pointerType === "touch" && !edge) gesture.current.wait = window.setTimeout(() => latest.current?.lift(), HOLD_MS);
  }

  function lift() {
    const current = gesture.current;
    if (!current || current.active) return;
    window.clearTimeout(current.wait);
    if (current.wait) navigator.vibrate?.(8);
    current.active = true;
    setSelected(current.id);
    track();
    requestAnimationFrame(() => latest.current?.scrollAlong());
  }

  function follow(event: ReactPointerEvent) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.pointerId) return;
    current.now = { x: event.clientX, y: event.clientY };
    if (current.active) { track(); return; }
    const travel = Math.hypot(current.now.x - current.start.x, current.now.y - current.start.y);
    if (current.wait) { if (travel > TOUCH_SLOP) stop(); } else if (travel >= MOUSE_SLOP) lift();
  }

  /** Works out what the gesture makes of the layout where the pointer is now, and draws it. */
  function track() {
    const current = gesture.current;
    if (!current?.active) return;
    const { id, edge, hold, box, from, now, fromDock } = current;
    const at = toCanvas(now);
    const item = from.find((entry) => entry.id === id);

    if (edge && item) {
      const dx = at.x - box.left - hold.x;
      const dy = at.y - box.top - hold.y;
      const column = Math.round((box.left + dx + (edge === "left" ? 0 : box.width + GAP)) / step);
      const { items: next, detail } = pull(from, id, edge, column, Math.round((box.height + dy + GAP) / ROW));
      const placed = fit(next, detail === options ? needs : { ...needs, [id]: 1 }).find((entry) => entry.id === id)!;
      const narrow = widthOf(MIN_WIDTH[id]);
      const right = box.left + box.width;
      const left = edge === "left" ? Math.max(0, Math.min(right - narrow, box.left + dx)) : box.left;
      const width = edge === "left" ? right - left : edge === "bottom" ? box.width : Math.max(narrow, Math.min(surfaceWidth - box.left, box.width + dx));
      const height = edge === "bottom" || edge === "corner" ? Math.max(heightOf(hasLevels(id) ? Math.min(...levelHeights(id, placed.w)) : needs[id] ?? 1), box.height + dy) : heightOf(placed.h);
      current.items = next;
      current.options = detail;
      if (detail !== options) onTrial(detail);
      setLive({ id, card: placed, edge, items: next, over: "canvas", box: { left, top: placed.y * ROW, width, height } });
      return;
    }

    const overDock = within(dock.current?.getBoundingClientRect(), now);
    const card = item ?? incoming(from, id);
    const spot = { left: at.x - hold.x, top: at.y - hold.y };
    if (overDock) current.items = fromDock || from.length <= 1 ? from : settle(inOrder(from.filter((entry) => entry.id !== id)));
    else current.items = drop(from, { ...card, x: view === "phone" ? 0 : spot.left / step, y: spot.top / ROW });
    setLive({ id, card, edge: null, items: current.items, over: overDock ? "dock" : "canvas", box: { ...boxOf(card), ...spot } });
  }

  /** Near the top or the foot the canvas scrolls along, for as long as the pointer stays there. */
  function scrollAlong() {
    const current = gesture.current;
    const pane = stage.current;
    if (!current?.active || !pane) return;
    const { top, bottom } = pane.getBoundingClientRect();
    const { y } = current.now;
    const reach = 64;
    const speed = y > bottom && !current.edge ? 0 : y < top + reach ? y - top - reach : y > bottom - reach ? y - bottom + reach : 0;
    const before = pane.scrollTop;
    if (speed) pane.scrollTop += Math.max(-18, Math.min(18, speed / 3));
    if (pane.scrollTop !== before) track();
    requestAnimationFrame(() => latest.current?.scrollAlong());
  }
  // A timer or a frame that comes later works from the layout there is then.
  useLayoutEffect(() => { latest.current = { lift, scrollAlong }; });

  function stop() {
    window.clearTimeout(gesture.current?.wait);
    gesture.current = null;
    setLive(null);
  }

  function finish(event: ReactPointerEvent) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.pointerId) return;
    if (!current.active) { stop(); return; }
    current.now = { x: event.clientX, y: event.clientY };
    track();
    // The click that ends a drag is not a tap.
    suppressClick.current = true;
    window.setTimeout(() => { suppressClick.current = false; }, 0);
    const { id, edge, from, fromDock, items: next } = current;
    const over = within(dock.current?.getBoundingClientRect(), current.now);
    const { name } = CARD_LOOK[id];
    stop();
    if (!edge && over) {
      onTrial(null);
      if (!fromDock) hide(id);
      return;
    }
    const placed = fit(next ?? from, needs);
    if (edge) commit(placed, `${name} resized.`, current.options);
    else if (JSON.stringify(placed) === JSON.stringify(from)) announce(`${name} stays where it was.`);
    else commit(placed, `${name} ${fromDock ? "added at" : "moved to"} ${where(placed, id)}.`);
  }

  function cancel() {
    if (!gesture.current) return;
    const { active } = gesture.current;
    stop();
    onTrial(null);
    if (active) announce("Nothing was moved.");
  }

  // ---- Keyboard and window ----------------------------------------------

  const ARROWS: Record<string, Direction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };

  function cardKey(event: KeyboardEvent, id: CardId) {
    if (gesture.current || saving) return;
    if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); hide(id); return; }
    const direction = ARROWS[event.key];
    if (!direction || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const { name } = CARD_LOOK[id];
    const item = items.find((entry) => entry.id === id)!;
    setSelected(id);
    if (!event.shiftKey) {
      const next = nudge(items, id, direction);
      if (next === items) { announce(`${name} can't go further that way.`); return; }
      focusNext.current = id;
      commit(next, `${name}, ${where(next, id)}.`);
      return;
    }
    if (view === "phone") return;
    const sideways = direction === "left" || direction === "right";
    const column = item.x + item.w + (direction === "right" ? 1 : direction === "left" ? -1 : 0);
    const { items: next, detail } = pull(items, id, sideways ? "right" : "bottom", column, item.h + (direction === "down" ? 1 : direction === "up" ? -1 : 0));
    const now = next.find((entry) => entry.id === id)!;
    if (now.w === item.w && now.h === item.h && detail === options) { announce(`${name} can't get ${direction === "left" ? "narrower" : direction === "right" ? "wider here" : direction === "up" ? "lower" : "taller"}.`); return; }
    focusNext.current = id;
    commit(next, `${name}, ${now.w} of ${COLUMNS} columns wide.`, detail);
  }

  function askToLeave() {
    if (saving) return;
    if (changed) leaving.current?.showModal();
    else onLeave();
  }

  const keyDown = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (leaving.current?.open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (gesture.current) cancel(); else askToLeave();
    } else if ((event.ctrlKey || event.metaKey) && !gesture.current && !saving) {
      const key = event.key.toLowerCase();
      if (key === "z") { event.preventDefault(); if (event.shiftKey) props.onRedo(); else props.onUndo(); }
      else if (key === "y") { event.preventDefault(); props.onRedo(); }
    }
  });
  const resized = useEffectEvent(() => { cancel(); setWindowSize({ width: window.innerWidth, height: window.innerHeight }); });
  const lost = useEffectEvent(() => cancel());
  const warn = useEffectEvent((event: BeforeUnloadEvent) => { if (changed) event.preventDefault(); });

  useEffect(() => {
    // Not passive: once a card is lifted the finger moves it, not the page.
    const still = (event: TouchEvent) => { if (gesture.current?.active && event.cancelable) event.preventDefault(); };
    const onKey = (event: globalThis.KeyboardEvent) => keyDown(event);
    const onResize = () => resized();
    const onBlur = () => lost();
    const onUnload = (event: BeforeUnloadEvent) => warn(event);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    window.addEventListener("blur", onBlur);
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("touchmove", still, { passive: false });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("touchmove", still);
      window.clearTimeout(gesture.current?.wait);
      gesture.current = null;
    };
  }, []);

  const keepContent = useCallback((id: CardId) => (element: HTMLElement | null) => { if (element) contents.current.set(id, element); else contents.current.delete(id); }, []);
  const keepControl = useCallback((id: CardId) => (element: HTMLElement | null) => { if (element) controls.current.set(id, element); else controls.current.delete(id); }, []);
  const framed = useMemo(() => Object.fromEntries(Object.entries(content).map(([id, node]) => [id, <Card key={id} id={id as CardId}>{node}</Card>])) as Record<CardId, ReactNode>, [content, Card]);

  const pointer = { onPointerMove: follow, onPointerUp: finish, onPointerCancel: cancel, onLostPointerCapture: cancel };
  const foot = items.reduce((most, { y, h }) => Math.max(most, y + h), 0) * ROW;
  const hint = view === "phone" ? "Phones show one column. Drag a card to change the order."
    : "Drag a card to move it. Pull an edge to resize it.";
  const samples = sampled ? " Shown with sample shifts." : "";
  // In the order of their names, not of the layout, and with the card that is over the
  // hidden ones: a card that moved in the page, or left it, would lose the pointer.
  const tiles = [...items, ...(live && !items.some(({ id }) => id === live.id) ? [live.card] : [])].sort((a, b) => a.id.localeCompare(b.id));
  const landing = live && items.find(({ id }) => id === live.id);

  return <dialog ref={dialog} tabIndex={-1} aria-labelledby="canvas-title" className={styles.dialog} data-gesture={live ? (live.edge ?? "move") : undefined}
    onPointerDownCapture={noteInput} onPointerMoveCapture={noteInput}
    onCancel={(event) => { if (event.target === dialog.current) { event.preventDefault(); askToLeave(); } }}
    onClose={(event) => { if (event.target === dialog.current && dialog.current?.isConnected) dialog.current.showModal(); }}>
    <CanvasHeader {...props} design={DESIGN_NAMES[design]} view={view} onView={roomy ? (next) => { setView(next); setSelected(null); } : undefined} zoom={zoom} onZoom={setZoom} widest={Math.min(1, widest)} hint={hint + samples} notice={notice} onClose={askToLeave} />
    <div ref={stage} className={styles.stage} onPointerDown={(event) => { if (event.target === event.currentTarget || event.target === surface.current) setSelected(null); }}>
      <p id={instructions} className="sr-only">
        Arrow keys move the card. {view === "computer" && "Shift and an arrow key change its size. "}Delete hides it. Control Z undoes.
      </p>
      <div key={view} ref={surface} className={styles.surface} data-view={view} data-still={ready ? undefined : ""} style={{ width: surfaceWidth, height: foot + 120, zoom }}>
        <div aria-hidden="true" className={styles.columns}>{Array.from({ length: view === "phone" ? 1 : COLUMNS }, (_, index) => <span key={index} />)}</div>
        {landing && live.over === "canvas" && <div aria-hidden="true" className={styles.landing} style={place(boxOf(landing))} />}
        {tiles.map((item) => {
          const { id } = item;
          const { name } = CARD_LOOK[id];
          const held = live?.id === id ? live : null;
          const box = held ? held.box : boxOf(item);
          const settled = boxOf(item);
          const detail = levelWords(options, id);
          return <div key={id} data-card={id} className={styles.tile} data-held={held ? (held.edge ? "size" : "move") : undefined} data-selected={selected === id || undefined} style={place(box)}>
            <div className={styles.shell}>
              <div ref={keepContent(id)} inert aria-hidden="true" className={cn(grid.fill, styles.content)} style={{ width: settled.width, height: settled.height }}>{framed[id]}</div>
            </div>
            <button ref={keepControl(id)} type="button" className={styles.control} aria-describedby={instructions}
              aria-label={`${name}, ${where(items, id)}${view === "computer" ? `, ${item.w} of ${COLUMNS} columns wide` : ""}`}
              onPointerDown={(event) => begin(event, id, null)} {...pointer}
              onContextMenu={(event) => { if (gesture.current) event.preventDefault(); }}
              onClick={() => { if (!suppressClick.current) setSelected(id); }} onKeyDown={(event) => cardKey(event, id)} />
            <span aria-hidden="true" className={styles.tag}>
              {held?.edge ? <>{item.w} of {COLUMNS} columns{detail && (held.edge === "bottom" || held.edge === "corner") && `, ${detail}`}</> : <>{name}{pinned.includes(id) && ", stays in view as you scroll"}{id === "periods" && samplePeriods && ", shows once a job has a pay schedule"}</>}
            </span>
            {view === "computer" && EDGES.map((edge) => <span key={edge} aria-hidden="true" data-edge={edge} className={styles.handle} onPointerDown={(event) => begin(event, id, edge)} {...pointer}><i /></span>)}
            <button type="button" className={styles.hide} aria-label={`Hide ${name}`} title={cards.length <= 1 ? "Overview keeps at least one card" : `Hide ${name}`} disabled={cards.length <= 1 || saving} onClick={() => hide(id)}><EyeOff aria-hidden="true" /></button>
          </div>;
        })}
      </div>
    </div>
    <CanvasDock ref={dock} design={DESIGN_NAMES[design]} hidden={hidden} live={live && { id: live.id, over: live.over, resizing: live.edge !== null, fromDock: !cards.includes(live.id) }} canHide={cards.length > 1} onReset={saving ? undefined : props.onReset}
      onPress={(event, id) => begin(event, id, null, true)} pointer={pointer} onShow={(id) => { if (!suppressClick.current && !saving) show(id); }} />
    <LeaveDialog ref={leaving} onLeave={onLeave} />
  </dialog>;
}

const place = ({ left, top, width, height }: Box) => ({ transform: `translate3d(${left}px, ${top}px, 0)`, width, height });
