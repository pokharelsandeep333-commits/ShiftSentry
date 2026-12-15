"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { CalendarClock, CalendarRange, ChartColumn, ChartLine, EyeOff, Gauge, History, Plus, Timer, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { CARDS, dashboardRows, hideCard, placeCard, stepCard, type CardId } from "@/lib/display-preferences";
import { cn } from "@/lib/utils";
import styles from "./dashboard-layout-editor.module.css";

export const CARD_NAMES: Record<CardId, string> = {
  cap: "Global weekly cap", climb: "Weekly pay forecast", next: "Next shift", payday: "Payday",
  earnings: "Earnings", history: "Monthly history", periods: "Pay periods", recent: "Recent shifts", clock: "Shift clock",
};

const ICONS: Record<CardId, LucideIcon> = {
  cap: Gauge, climb: TrendingUp, next: CalendarClock, payday: Wallet,
  earnings: ChartLine, history: ChartColumn, periods: CalendarRange, recent: History, clock: Timer,
};

/** How long a finger rests on a card before it lifts for dragging. */
const HOLD_MS = 320;
/** Travel that turns a mouse press into a drag, and cancels a pending hold. */
const MOUSE_SLOP = 5;
const TOUCH_SLOP = 10;
/** The house arrival curve (`--ease-out`), for the Web Animations below. */
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";

type Source = "board" | "tray";
type Gesture = {
  id: CardId;
  source: Source;
  pointerId: number;
  touch: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  active: boolean;
  hold?: number;
  /** The card just swapped with, ignored until the pointer leaves it. */
  lock: CardId | null;
  overTray: boolean;
  scroller: HTMLElement | null;
};
type Ghost = { id: CardId; x: number; y: number; width: number; height: number; overTray: boolean; refused: boolean };

function scrollParent(node: HTMLElement | null) {
  for (let el = node?.parentElement; el; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if ((overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight) return el;
  }
  return null;
}

function inside(rect: DOMRect, x: number, y: number) {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

/**
 * The Dashboard pane's layout editor: a small live copy of Overview, laid out
 * with `dashboardRows` so cards pair side by side exactly as they do there.
 *
 * - Drag a card to move it: a mouse drags after a few pixels of travel, a
 *   finger after resting on the card for `HOLD_MS` (a quick swipe still scrolls
 *   the pane). The dragging is hand-built on pointer events, like the shift
 *   editor's day track, so it adds no library.
 * - Tap (or click, or Enter) a card to hide it. Hidden cards wait in the tray
 *   underneath; tap one to add it at the end, or drag it to where it goes.
 *   Dragging a card onto the tray hides it too. Overview always keeps one.
 * - Keyboard: Space picks a card up, the arrow keys (or Home and End) move it,
 *   Space drops it and Escape puts it back. Every step is announced.
 *
 * Nothing is saved mid-drag. The order shown while dragging is a draft, and
 * `onChange` fires once, on the drop, so one gesture is one auto-save. Moves
 * animate FLIP-style: each card's old box is measured before the change and it
 * glides from there to its new one.
 */
export function DashboardLayoutEditor({ value, onChange }: { value: CardId[]; onChange: (cards: CardId[], notice: string) => void }) {
  const instructionsId = useId();
  const [draft, setDraft] = useState<CardId[] | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [picked, setPicked] = useState<CardId | null>(null);
  const [liveNotice, setLiveNotice] = useState("");
  const shown = draft ?? value;
  const hidden = CARDS.filter((id) => !shown.includes(id));
  const rows = dashboardRows(shown, true, true, false);

  const root = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  const tiles = useRef(new Map<CardId, HTMLElement>());
  const chips = useRef(new Map<CardId, HTMLElement>());
  const before = useRef<Map<CardId, DOMRect> | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const frame = useRef<number | undefined>(undefined);
  const suppressClick = useRef(false);
  const focusNext = useRef<{ id: CardId; where: Source } | null>(null);
  const latest = useRef({ value, draft, picked });
  // Window listeners outlive the render that added them, so they call through
  // to this render's handlers instead of holding a stale one.
  const handlers = useRef<{ follow: (event: PointerEvent) => void; finish: (event: PointerEvent) => void; cancel: (event: PointerEvent) => void; activate: () => void; step: () => void } | null>(null);
  const [listeners] = useState(() => ({
    move: (event: PointerEvent) => handlers.current?.follow(event),
    up: (event: PointerEvent) => handlers.current?.finish(event),
    cancel: (event: PointerEvent) => handlers.current?.cancel(event),
    hold: () => handlers.current?.activate(),
    frame: () => handlers.current?.step(),
    touchmove: (event: TouchEvent) => { if (gesture.current?.active && event.cancelable) event.preventDefault(); },
  }));

  /** Records every card's box, so the next render can glide from it. */
  function measure(override?: [CardId, DOMRect]) {
    const rects = new Map<CardId, DOMRect>();
    tiles.current.forEach((el, id) => rects.set(id, el.getBoundingClientRect()));
    if (override) rects.set(...override);
    before.current = rects;
  }

  useLayoutEffect(() => {
    const rects = before.current;
    before.current = null;
    if (rects) {
      tiles.current.forEach((el, id) => {
        const from = rects.get(id);
        if (!from) {
          el.animate([{ opacity: 0, transform: "scale(0.9)" }, { opacity: 1, transform: "none" }], { duration: 300, easing: EASE_OUT });
          return;
        }
        const to = el.getBoundingClientRect();
        if (!to.width || !to.height) return;
        const dx = from.left - to.left, dy = from.top - to.top;
        const sx = from.width / to.width, sy = from.height / to.height;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) return;
        el.animate([
          { transformOrigin: "top left", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
          { transformOrigin: "top left", transform: "none" },
        ], { duration: 340, easing: EASE_OUT });
      });
    }
    const target = focusNext.current;
    if (target) {
      focusNext.current = null;
      const el = (target.where === "board" ? tiles : chips).current.get(target.id);
      el?.focus({ preventScroll: false });
    }
  });

  function announce(text: string) {
    // The same words twice in a row would not be read again; a zero-width
    // change makes them new.
    setLiveNotice((current) => current === text ? text + "​" : text);
  }

  function commit(next: CardId[], notice: string) {
    setDraft(null);
    if (next.join() !== value.join()) onChange(next, notice);
    else announce(notice);
  }

  function refuse(id: CardId) {
    tiles.current.get(id)?.animate(
      [{ translate: "0" }, { translate: "-6px" }, { translate: "5px" }, { translate: "-3px" }, { translate: "0" }],
      { duration: 360, easing: "ease-out" },
    );
    announce("Overview keeps at least one card, so " + CARD_NAMES[id] + " stays.");
  }

  function hide(id: CardId) {
    if (value.length <= 1) { refuse(id); return; }
    const order = value;
    const index = order.indexOf(id);
    const neighbour = order[index + 1] ?? order[index - 1];
    measure();
    focusNext.current = neighbour ? { id: neighbour, where: "board" } : null;
    onChange(hideCard(value, id), CARD_NAMES[id] + " hidden. It is in the hidden cards tray.");
  }

  function show(id: CardId, index = value.length) {
    measure();
    const next = placeCard(value, id, index);
    focusNext.current = { id, where: "board" };
    onChange(next, CARD_NAMES[id] + " added at position " + (next.indexOf(id) + 1) + " of " + next.length + ".");
  }

  // ---- Pointer dragging -------------------------------------------------

  function begin(event: ReactPointerEvent<HTMLElement>, id: CardId, source: Source) {
    if (gesture.current || picked) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const touch = event.pointerType !== "mouse" && event.pointerType !== "pen";
    // A card lifts at its own size. A tray chip lifts as a small card, held by
    // its middle, so it already looks like what it becomes on Overview.
    const width = source === "board" ? rect.width : Math.min(200, (board.current?.clientWidth ?? 200) * 0.6);
    const height = source === "board" ? rect.height : 64;
    const current: Gesture = {
      id, source, pointerId: event.pointerId, touch,
      startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
      offsetX: source === "board" ? event.clientX - rect.left : width / 2,
      offsetY: source === "board" ? event.clientY - rect.top : height / 2,
      width, height, active: false, lock: null, overTray: false, scroller: null,
    };
    gesture.current = current;
    if (touch) current.hold = window.setTimeout(listeners.hold, HOLD_MS);
    window.addEventListener("pointermove", listeners.move);
    window.addEventListener("pointerup", listeners.up);
    window.addEventListener("pointercancel", listeners.cancel);
    // Not passive: once a card has lifted, the finger moves it, not the page.
    document.addEventListener("touchmove", listeners.touchmove, { passive: false });
  }

  function activate() {
    const current = gesture.current;
    if (!current || current.active) return;
    current.active = true;
    current.scroller = scrollParent(root.current);
    window.clearTimeout(current.hold);
    if (current.touch) navigator.vibrate?.(8);
    setDraft(latest.current.value);
    render(current);
    schedule();
  }

  function follow(event: PointerEvent) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.pointerId) return;
    current.x = event.clientX;
    current.y = event.clientY;
    if (!current.active) {
      const travel = Math.hypot(current.x - current.startX, current.y - current.startY);
      if (current.touch) { if (travel > TOUCH_SLOP) stop(); return; }
      if (travel < MOUSE_SLOP) return;
      activate();
      return;
    }
    schedule();
  }

  function schedule() {
    if (frame.current !== undefined) return;
    frame.current = requestAnimationFrame(listeners.frame);
  }

  function step() {
    frame.current = undefined;
    const current = gesture.current;
    if (!current?.active) return;
    autoScroll(current);
    track(current);
    render(current);
  }

  function autoScroll(current: Gesture) {
    const pane = current.scroller;
    if (!pane) return;
    const rect = pane.getBoundingClientRect();
    const edge = 56;
    const speed = current.y < rect.top + edge ? -(rect.top + edge - current.y) : current.y > rect.bottom - edge ? current.y - (rect.bottom - edge) : 0;
    if (!speed) return;
    pane.scrollTop += Math.max(-18, Math.min(18, speed / 3));
    schedule();
  }

  /** Works out where the dragged card would land and shows it there. */
  function track(current: Gesture) {
    const { x, y, id, source } = current;
    const order = latest.current.draft ?? latest.current.value;
    const trayRect = tray.current?.getBoundingClientRect();
    const boardRect = board.current?.getBoundingClientRect();
    current.overTray = source === "board" && !!trayRect && inside(trayRect, x, y);
    if (current.lock && !inside(tiles.current.get(current.lock)?.getBoundingClientRect() ?? new DOMRect(), x, y)) current.lock = null;

    let next = order;
    if (boardRect && inside(boardRect, x, y)) {
      let target: CardId | null = null;
      tiles.current.forEach((el, tile) => {
        if (tile !== id && tile !== current.lock && inside(el.getBoundingClientRect(), x, y)) target = tile;
      });
      if (target) {
        next = placeCard(order, id, order.indexOf(target));
        current.lock = target;
      } else if (source === "tray" && !order.includes(id)) {
        // Over the board but between cards: it joins at the end.
        next = placeCard(order, id, order.length);
      }
    } else if (source === "tray" && order.includes(id)) {
      // Dragged back out of the board: back to the tray.
      next = order.filter((card) => card !== id);
    }
    if (next !== order && next.join() !== order.join()) {
      measure();
      latest.current.draft = next;
      setDraft(next);
    }
  }

  function render(current: Gesture) {
    const rect = root.current?.getBoundingClientRect();
    if (!rect) return;
    setGhost({
      id: current.id, width: current.width, height: current.height, overTray: current.overTray,
      refused: current.overTray && latest.current.value.length <= 1,
      x: current.x - rect.left - current.offsetX, y: current.y - rect.top - current.offsetY,
    });
  }

  function finish(event: PointerEvent) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.pointerId) return;
    if (!current.active) { stop(); return; }
    track(current);
    // The click that follows a drag is not a tap. If the card moved to a new
    // parent mid-drag no click comes at all, so the flag clears itself.
    suppressClick.current = true;
    window.setTimeout(() => { suppressClick.current = false; }, 0);
    // Let the card glide from where the finger let go into its slot.
    const ghostEl = root.current?.querySelector<HTMLElement>("[data-ghost]");
    const landing = ghostEl?.getBoundingClientRect();
    const { value: saved, draft: order } = latest.current;
    const name = CARD_NAMES[current.id];
    stop();
    if (current.source === "board" && current.overTray) {
      if (saved.length <= 1) { setDraft(null); refuse(current.id); return; }
      measure();
      onChange(hideCard(saved, current.id), name + " hidden. It is in the hidden cards tray.");
      setDraft(null);
      return;
    }
    measure(landing ? [current.id, landing] : undefined);
    const next = order ?? saved;
    if (current.source === "tray" && !next.includes(current.id)) { setDraft(null); return; }
    const moved = next.join() !== saved.join();
    commit(next, name + (current.source === "tray" ? " shown at " : moved ? " moved to " : " stays at ") + position(next, current.id) + ".");
  }

  function cancel(event: PointerEvent) {
    if (gesture.current && event.pointerId !== gesture.current.pointerId) return;
    const wasActive = gesture.current?.active;
    stop();
    if (wasActive) { measure(); setDraft(null); }
  }

  function stop() {
    const current = gesture.current;
    if (current) window.clearTimeout(current.hold);
    gesture.current = null;
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
    window.removeEventListener("pointermove", listeners.move);
    window.removeEventListener("pointerup", listeners.up);
    window.removeEventListener("pointercancel", listeners.cancel);
    document.removeEventListener("touchmove", listeners.touchmove);
    setGhost(null);
  }

  // A drag still in progress when the pane unmounts leaves no listener behind.
  useEffect(() => () => {
    window.removeEventListener("pointermove", listeners.move);
    window.removeEventListener("pointerup", listeners.up);
    window.removeEventListener("pointercancel", listeners.cancel);
    document.removeEventListener("touchmove", listeners.touchmove);
  }, [listeners]);

  // ---- Keyboard ---------------------------------------------------------

  function position(order: CardId[], id: CardId) {
    return "position " + (order.indexOf(id) + 1) + " of " + order.length;
  }

  function keyDown(event: KeyboardEvent<HTMLButtonElement>, id: CardId) {
    const name = CARD_NAMES[id];
    if (event.key === " ") {
      event.preventDefault();
      if (picked === id) {
        const next = draft ?? value;
        setPicked(null);
        commit(next, name + " dropped at " + position(next, id) + ".");
      } else {
        setPicked(id);
        setDraft(value);
        announce(name + " picked up, " + position(value, id) + ". Use the arrow keys to move it, Space to drop it, Escape to cancel.");
      }
      return;
    }
    if (picked === id) {
      const order = draft ?? value;
      const moves: Record<string, () => CardId[]> = {
        ArrowUp: () => stepCard(order, id, -1), ArrowLeft: () => stepCard(order, id, -1),
        ArrowDown: () => stepCard(order, id, 1), ArrowRight: () => stepCard(order, id, 1),
        Home: () => placeCard(order, id, 0), End: () => placeCard(order, id, order.length),
      };
      if (moves[event.key]) {
        event.preventDefault();
        const next = moves[event.key]();
        if (next === order || next.join() === order.join()) { announce(name + " is already at " + position(order, id) + "."); return; }
        measure();
        focusNext.current = { id, where: "board" };
        setDraft(next);
        announce(name + ", " + position(next, id) + ".");
        return;
      }
      if (event.key === "Escape") {
        // Kept from the Settings dialog, which would close on Escape.
        event.preventDefault();
        event.stopPropagation();
        measure();
        focusNext.current = { id, where: "board" };
        setPicked(null);
        setDraft(null);
        announce("Move cancelled. " + name + " is back at " + position(value, id) + ".");
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") event.preventDefault();
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); hide(id); }
  }

  // Focus leaving a picked-up card (a click elsewhere, Tab is held above)
  // drops it where it is. A move remounts the card, so the check waits a tick
  // for the focus to come back to it.
  function blur(id: CardId) {
    window.setTimeout(() => {
      const { picked: still, draft: order, value: saved } = latest.current;
      if (still !== id || document.activeElement === tiles.current.get(id)) return;
      setPicked(null);
      commit(order ?? saved, CARD_NAMES[id] + " dropped at " + position(order ?? saved, id) + ".");
    }, 0);
  }

  useLayoutEffect(() => {
    latest.current = { value, draft, picked };
    handlers.current = { follow, finish, cancel, activate, step };
  });

  // ---- Rendering --------------------------------------------------------

  const dragging = ghost?.id ?? null;

  function tile(id: CardId, extra?: string) {
    const name = CARD_NAMES[id];
    const Icon = ICONS[id];
    const isPicked = picked === id;
    return <button
      key={id}
      ref={(el) => { if (el) tiles.current.set(id, el); else tiles.current.delete(id); }}
      type="button"
      data-card={id}
      data-placeholder={dragging === id || undefined}
      data-picked={isPicked || undefined}
      className={cn(styles.tile, extra)}
      aria-label={name + ", " + position(shown, id) + (isPicked ? ", picked up" : "")}
      aria-describedby={instructionsId}
      onPointerDown={(event) => begin(event, id, "board")}
      onContextMenu={(event) => { if (gesture.current) event.preventDefault(); }}
      onClick={() => {
        if (suppressClick.current) { suppressClick.current = false; return; }
        if (!picked) hide(id);
      }}
      onKeyDown={(event) => keyDown(event, id)}
      onKeyUp={(event) => { if (event.key === " ") event.preventDefault(); }}
      onBlur={() => blur(id)}
    >
      <TileBody id={id} icon={Icon} name={name} badge={isPicked ? "Moving" : undefined} />
    </button>;
  }

  return <div ref={root} className={styles.root} data-dragging={dragging ? "true" : undefined}>
    <p id={instructionsId} className="sr-only">
      Each card is a button. Press Enter to hide it. Press Space to pick it up, the arrow keys to move it, and Space again to drop it. Escape cancels a move.
    </p>
    <div className={styles.frame}>
      <div className={styles.frameHead} aria-hidden="true">
        <span className={styles.frameTitle}>Overview</span>
        <span className={styles.hintFine}>Drag to move · Click to hide</span>
        <span className={styles.hintCoarse}>Hold to move · Tap to hide</span>
      </div>
      <div ref={board} className={styles.board} role="group" aria-label="Overview cards, in order">
        {rows.map((row) => {
          const [first] = row;
          if (row.length === 2 && first === "earnings") return <div key={row.join()} className={styles.pair}>{tile("earnings")}{tile("history")}</div>;
          if (row.includes("next") || row.includes("payday")) {
            const rail = row.filter((id) => id !== "climb");
            const railCards = <div key={row.join() + "-rail"} className={styles.rail}>{rail.map((id) => tile(id, styles.railTile))}</div>;
            return first === "climb" ? <div key={row.join()} className={styles.top}>{tile("climb")}{railCards}</div> : railCards;
          }
          return tile(first);
        })}
      </div>
    </div>

    <div ref={tray} className={styles.tray} data-over={ghost?.overTray || undefined} data-refused={ghost?.refused || undefined}>
      <div className={styles.trayHead}>
        <EyeOff aria-hidden="true" className="size-4" />
        <h3 className="text-sm font-semibold">Hidden cards</h3>
        <span className={styles.count}>{hidden.length}</span>
      </div>
      {hidden.length > 0
        ? <ul className={styles.chips} aria-label="Hidden cards">
          {hidden.map((id) => {
            const Icon = ICONS[id];
            return <li key={id} className={styles.chipItem}>
              <button
                ref={(el) => { if (el) chips.current.set(id, el); else chips.current.delete(id); }}
                type="button"
                className={styles.chip}
                data-placeholder={dragging === id || undefined}
                aria-label={"Show " + CARD_NAMES[id] + " on Overview"}
                onPointerDown={(event) => begin(event, id, "tray")}
                onContextMenu={(event) => { if (gesture.current) event.preventDefault(); }}
                onClick={() => {
                  if (suppressClick.current) { suppressClick.current = false; return; }
                  show(id);
                }}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 truncate">{CARD_NAMES[id]}</span>
                <Plus aria-hidden="true" className={cn("size-4 shrink-0", styles.chipPlus)} />
              </button>
            </li>;
          })}
        </ul>
        : <p className={styles.trayEmpty}>Every card is on Overview. Tap a card above to hide it, and it waits here until you bring it back.</p>}
      <div className={styles.dropHint} aria-hidden="true">{ghost?.refused ? "Overview keeps at least one card" : "Drop to hide"}</div>
    </div>

    {ghost && <div
      data-ghost
      aria-hidden="true"
      className={cn(styles.tile, styles.ghost)}
      data-card={ghost.id}
      data-over-tray={ghost.overTray || undefined}
      style={{ "--x": ghost.x + "px", "--y": ghost.y + "px", width: ghost.width, height: ghost.height } as CSSProperties}
    >
      <TileBody id={ghost.id} icon={ICONS[ghost.id]} name={CARD_NAMES[ghost.id]} />
    </div>}

    <span role="status" className="sr-only">{liveNotice}</span>
  </div>;
}

function TileBody({ id, icon: Icon, name, badge }: { id: CardId; icon: LucideIcon; name: string; badge?: string }) {
  return <>
    <span className={styles.tileHead}>
      <span className={styles.tileIcon}><Icon aria-hidden="true" /></span>
      <span className={styles.tileName}>{name}</span>
      {badge ? <span className={styles.badge}>{badge}</span> : <EyeOff aria-hidden="true" className={styles.hideHint} />}
    </span>
    <Sketch id={id} />
  </>;
}

/** A few strokes that read as each card's content at a glance. */
function Sketch({ id }: { id: CardId }) {
  const sketches: Record<CardId, ReactNode> = {
    cap: <span className={styles.capSketch}><b style={{ width: "72%" }} /><i /><i /></span>,
    climb: <span className={styles.barsSketch}>{[38, 62, 48, 80, 56, 30, 18].map((h, i) => <b key={i} style={{ height: h + "%" }} data-today={i === 3 || undefined} />)}</span>,
    next: <span className={styles.rowSketch}><b /><span><i /><i /></span></span>,
    payday: <span className={styles.moneySketch}><b /><i /></span>,
    earnings: <svg className={styles.lineSketch} viewBox="0 0 100 36" preserveAspectRatio="none"><path d="M0 30 C12 26 18 28 28 20 S46 18 56 14 S76 16 86 8 L100 4 L100 36 L0 36 Z" /><path d="M0 30 C12 26 18 28 28 20 S46 18 56 14 S76 16 86 8 L100 4" fill="none" /></svg>,
    history: <span className={styles.barsSketch} data-even>{[46, 58, 40, 72, 64, 86].map((h, i) => <b key={i} style={{ height: h + "%" }} />)}</span>,
    periods: <span className={styles.periodSketch}><b /><b /><b data-now /></span>,
    recent: <span className={styles.listSketch}>{[0, 1, 2].map((i) => <span key={i}><b /><i /><em /></span>)}</span>,
    clock: <span className={styles.clockSketch}><b /><span><i /><i /></span></span>,
  };
  return <span className={styles.sketch} aria-hidden="true">{sketches[id]}</span>;
}
