"use client";

import { useCallback, useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { CalendarClock, CalendarRange, ChartColumn, ChartLine, EyeOff, Gauge, GripVertical, History, Plus, Timer, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { CARDS, dashboardRows, hideCard, placeCard, stepCard, type CardId, type DashboardDesign } from "@/lib/display-preferences";
import type { CardWidths } from "@/lib/dashboard-options";
import { DashboardGrid as ClassicGrid } from "@/components/dashboard/classic/dashboard-grid";
import { DashboardGrid } from "@/components/dashboard/dashboard-grid";
import { FlowGrid } from "@/components/dashboard/flow/dashboard-grid";
import { cn } from "@/lib/utils";
import styles from "./dashboard-layout-editor.module.css";

const CARD_NAMES: Record<CardId, string> = {
  cap: "Weekly limit", climb: "Weekly pay forecast", next: "Next shift", payday: "Payday",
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
  active: boolean;
  hold?: number;
  /** The card just swapped with, ignored until the pointer leaves it. */
  lock: CardId | null;
  overTray: boolean;
  scroller: HTMLElement | null;
};
type Ghost = { id: CardId; overTray: boolean };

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

/** A live Overview layout. Pointer and keyboard moves stay local until drop. */
export function DashboardLayoutEditor({ value, onChange, content, toolbar, design, widths, view }: {
  value: CardId[];
  onChange: (cards: CardId[], notice: string) => void;
  content: Record<CardId, ReactNode>;
  toolbar: RefObject<HTMLDivElement | null>;
  design: DashboardDesign;
  widths?: CardWidths;
  view: "phone" | "desktop";
}) {
  const instructionsId = useId();
  const [draft, setDraft] = useState<CardId[] | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [picked, setPicked] = useState<CardId | null>(null);
  const [liveNotice, setLiveNotice] = useState("");
  const shown = draft ?? value;
  const hidden = CARDS.filter((id) => !shown.includes(id));
  const rows = dashboardRows(shown, true, true, false, widths, design);
  const Grid = design === "classic" ? ClassicGrid : design === "flow" ? FlowGrid : DashboardGrid;

  const root = useRef<HTMLDivElement>(null);
  const floating = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  const tiles = useRef(new Map<CardId, HTMLElement>());
  const animations = useRef(new Map<CardId, Animation>());
  const before = useRef<Map<CardId, DOMRect> | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const frame = useRef<number | undefined>(undefined);
  const suppressClick = useRef(false);
  const focusNext = useRef<{ id: CardId; keyboard: boolean } | null>(null);
  const latest = useRef({ value, draft });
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

  // Animate the inner surface only. The outer slots stay put for hit testing,
  // even when the pointer crosses several cards during a single animation.
  function measure() {
    const rects = new Map<CardId, DOMRect>();
    tiles.current.forEach((el, id) => rects.set(id, el.getBoundingClientRect()));
    before.current = rects;
  }

  useLayoutEffect(() => {
    const rects = before.current;
    before.current = null;
    if (rects) {
      animations.current.forEach((animation) => animation.cancel());
      animations.current.clear();
      const moves: [CardId, HTMLElement, string][] = [];
      tiles.current.forEach((el, id) => {
        const from = rects.get(id);
        const to = el.getBoundingClientRect();
        if (!to.width || !to.height || ghost?.id === id) return;
        // DOMRect includes the preview's CSS zoom. Transforms use unzoomed units.
        const zoom = to.width / el.offsetWidth;
        const dx = from ? (from.left - to.left) / zoom : 0;
        const dy = from ? (from.top - to.top) / zoom : 6;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
        if (el.parentElement) moves.push([id, el.parentElement, `translate(${dx}px, ${dy}px)`]);
      });
      for (const [id, el, transform] of moves) {
        animations.current.set(id, el.animate([{ transform }, { transform: "none" }], { duration: 230, easing: EASE_OUT }));
      }
    }
    const target = focusNext.current;
    if (target) {
      focusNext.current = null;
      const control = tiles.current.get(target.id);
      control?.focus({ preventScroll: true });
      if (target.keyboard && control) {
        // Only follow deliberate keyboard moves, and only as far as needed.
        const pane = scrollParent(root.current);
        const slot = control.closest("[data-slot]")?.getBoundingClientRect();
        if (pane && slot) {
          const bounds = pane.getBoundingClientRect();
          const top = bounds.top + (toolbar.current?.offsetHeight ?? 0) + 12;
          if (slot.top < top || slot.top > bounds.bottom - 60) pane.scrollTop += slot.top - top;
        }
      }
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

  function hide(id: CardId, keyboard: boolean) {
    if (value.length <= 1) { refuse(id); return; }
    measure();
    const next = hideCard(value, id);
    const neighbor = next[Math.min(value.indexOf(id), next.length - 1)];
    focusNext.current = { id: neighbor, keyboard };
    setPicked(null);
    commit(next, CARD_NAMES[id] + " hidden. Restore it from Hidden cards.");
  }

  function show(id: CardId, keyboard: boolean) {
    measure();
    const next = placeCard(value, id, value.length);
    focusNext.current = { id, keyboard };
    setPicked(null);
    commit(next, CARD_NAMES[id] + " added at " + position(next, id) + ".");
  }

  // ---- Pointer dragging -------------------------------------------------

  function begin(event: ReactPointerEvent<HTMLElement>, id: CardId, source: Source) {
    if ((value.length === 1 && source === "board") || gesture.current || !event.isPrimary || event.button !== 0) return;
    const grip = event.target instanceof Element && event.target.closest("[data-grip]");
    const touch = event.pointerType === "touch" && !grip;
    const current: Gesture = {
      id, source, pointerId: event.pointerId, touch,
      startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
      active: false, lock: null, overTray: false, scroller: null,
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
    setPicked(null);
    current.scroller = scrollParent(root.current);
    window.clearTimeout(current.hold);
    if (current.touch) navigator.vibrate?.(8);
    latest.current.draft = latest.current.value;
    setDraft(latest.current.value);
    setGhost({ id: current.id, overTray: false });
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
    const top = rect.top + (toolbar.current?.offsetHeight ?? 0) + edge;
    const bottom = rect.bottom - edge;
    const speed = current.y < top ? current.y - top : current.y > bottom ? current.y - bottom : 0;
    if (!speed) return;
    const previous = pane.scrollTop;
    pane.scrollTop += Math.max(-16, Math.min(16, speed / 3));
    if (previous !== pane.scrollTop) schedule();
  }

  /** Works out where the dragged card would land and shows it there. */
  function track(current: Gesture) {
    const { x, y, id, source } = current;
    const order = latest.current.draft ?? latest.current.value;
    const trayRect = tray.current?.getBoundingClientRect();
    const boardRect = board.current?.getBoundingClientRect();
    const overTray = source === "board" && !!trayRect && inside(trayRect, x, y);
    if (current.overTray !== overTray) {
      current.overTray = overTray;
      setGhost({ id, overTray });
    }
    const slot = (card: CardId) => tiles.current.get(card)?.closest("[data-slot]")?.getBoundingClientRect();
    if (current.lock && !inside(slot(current.lock) ?? new DOMRect(), x, y)) current.lock = null;

    let next = order;
    if (boardRect && inside(boardRect, x, y)) {
      let target: CardId | null = null;
      tiles.current.forEach((_, tile) => {
        const rect = slot(tile);
        if (tile !== id && tile !== current.lock && rect && inside(rect, x, y)) target = tile;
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

  // The pointer moves every frame. Only a new drop slot needs a React render.
  function render(current: Gesture) {
    const rect = root.current?.getBoundingClientRect();
    const label = floating.current;
    if (!rect || !label) return;
    const x = Math.max(0, Math.min(rect.width - label.offsetWidth, current.x - rect.left - label.offsetWidth / 2));
    label.style.transform = `translate3d(${x}px, ${current.y - rect.top - 48}px, 0)`;
  }

  useLayoutEffect(() => {
    if (gesture.current?.active) render(gesture.current);
  }, [ghost]);

  function finish(event: PointerEvent) {
    const current = gesture.current;
    if (!current || event.pointerId !== current.pointerId) return;
    if (!current.active) { stop(); return; }
    current.x = event.clientX;
    current.y = event.clientY;
    track(current);
    // The click that follows a drag is not a tap. If the card moved to a new
    // parent mid-drag no click comes at all, so the flag clears itself.
    suppressClick.current = true;
    window.setTimeout(() => { suppressClick.current = false; }, 0);
    const { value: saved, draft: order } = latest.current;
    const name = CARD_NAMES[current.id];
    stop();
    if (current.source === "board" && current.overTray) {
      hide(current.id, false);
      return;
    }
    measure();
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

  const detach = useCallback(() => {
    window.removeEventListener("pointermove", listeners.move);
    window.removeEventListener("pointerup", listeners.up);
    window.removeEventListener("pointercancel", listeners.cancel);
    document.removeEventListener("touchmove", listeners.touchmove);
    window.clearTimeout(gesture.current?.hold);
    gesture.current = null;
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = undefined;
  }, [listeners]);

  function stop() {
    detach();
    setGhost(null);
  }

  useEffect(() => detach, [detach]);

  // ---- Tap and keyboard -------------------------------------------------

  function position(order: CardId[], id: CardId) {
    return "position " + (order.indexOf(id) + 1) + " of " + order.length;
  }

  function pickOrPlace(id: CardId, keyboard: boolean) {
    if (suppressClick.current || value.length === 1) return;
    if (!picked) {
      setPicked(id);
      setDraft(value);
      announce(CARD_NAMES[id] + " picked up. Choose another card or use the arrow keys. Escape cancels.");
      return;
    }
    const order = draft ?? value;
    const next = placeCard(order, picked, order.indexOf(id));
    measure();
    focusNext.current = { id: picked, keyboard };
    setPicked(null);
    commit(next, CARD_NAMES[picked] + " dropped at " + position(next, picked) + ".");
  }

  const cancelMove = useEffectEvent((restoreFocus = false) => {
    if (restoreFocus && picked && draft?.join() !== value.join()) focusNext.current = { id: picked, keyboard: true };
    if (gesture.current) stop();
    if (draft) measure();
    setPicked(null);
    setDraft(null);
    announce("Move cancelled.");
  });

  function keyDown(event: ReactKeyboardEvent<HTMLButtonElement>, id: CardId) {
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      hide(id, true);
      return;
    }
    if (picked !== id) return;
    const order = draft ?? value;
    let next: CardId[];
    switch (event.key) {
      case "ArrowUp": case "ArrowLeft": next = stepCard(order, id, -1); break;
      case "ArrowDown": case "ArrowRight": next = stepCard(order, id, 1); break;
      case "Home": next = placeCard(order, id, 0); break;
      case "End": next = placeCard(order, id, order.length); break;
      case "Tab": setPicked(null); commit(order, CARD_NAMES[id] + " dropped at " + position(order, id) + "."); return;
      default: return;
    }
    event.preventDefault();
    if (next.join() !== order.join()) {
      measure();
      focusNext.current = { id, keyboard: true };
      setDraft(next);
    }
    announce(CARD_NAMES[id] + ", " + position(next, id) + ".");
  }

  useLayoutEffect(() => {
    latest.current = { value, draft };
    handlers.current = { follow, finish, cancel, activate, step };
  });

  useEffect(() => {
    if (!picked && !ghost) return;
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      cancelMove(true);
    }
    function outside(event: PointerEvent) {
      if (picked && event.target instanceof Node && !board.current?.contains(event.target)) cancelMove();
    }
    window.addEventListener("keydown", escape);
    window.addEventListener("pointerdown", outside);
    function lostFocus() { cancelMove(); }
    window.addEventListener("blur", lostFocus);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("blur", lostFocus);
    };
  }, [picked, ghost]);

  const dragging = ghost?.id ?? null;
  const GhostIcon = ghost && ICONS[ghost.id];

  function tile(id: CardId) {
    const name = CARD_NAMES[id];
    const destination = picked && picked !== id;
    const moved = picked === id && draft?.join() !== value.join();
    const action = destination ? "Move " + CARD_NAMES[picked] + " to " + name
      : picked === id ? (moved ? "Drop " : "Cancel moving ") + name : "Move " + name;
    return <div key={id} data-slot className={styles.slot}>
      <div className={styles.previewCard} data-placeholder={dragging === id || undefined} data-picked={picked === id || undefined}>
        <div className={styles.previewContent} inert aria-hidden="true">{content[id]}</div>
        <button
          ref={(el) => { if (el) tiles.current.set(id, el); else tiles.current.delete(id); }}
          type="button"
          data-card={id}
          className={styles.cardControl}
          aria-label={action + ", " + position(shown, id)}
          aria-disabled={shown.length === 1}
          aria-pressed={picked === id}
          aria-describedby={instructionsId}
          onPointerDown={(event) => begin(event, id, "board")}
          onContextMenu={(event) => { if (gesture.current) event.preventDefault(); }}
          onClick={(event) => pickOrPlace(id, event.detail === 0)}
          onKeyDown={(event) => keyDown(event, id)}
        >
          <span data-grip className={styles.grip} title={action}>
            <GripVertical aria-hidden="true" />
          </span>
          {picked && <span className={styles.destination}>{destination ? "Move here" : moved ? "Drop here" : "Cancel"}</span>}
        </button>
        <button type="button" className={styles.hide} disabled={shown.length <= 1}
          aria-label={"Hide " + name} title={shown.length <= 1 ? "Keep at least one card" : "Hide " + name}
          onClick={(event) => { if (!suppressClick.current) hide(id, event.detail === 0); }}>
          <EyeOff aria-hidden="true" />
        </button>
      </div>
    </div>;
  }

  return <div ref={root} className={styles.root} data-dragging={dragging ? "true" : undefined}>
    <p id={instructionsId} className="sr-only">
      Press Space or Enter to pick up and drop a card. Use arrow keys, Home or End to move it. Escape cancels. Delete hides a card.
    </p>
    <div className={styles.frame}>
      <div className={styles.frameHead}>
        <GripVertical aria-hidden="true" className="size-4 shrink-0" />
        <span>{value.length === 1 ? "Keep at least one card on Overview." : "Drag a card or tap it, then tap its new spot."}</span>
      </div>
      <div className={styles.viewport} data-view={view} role="group" aria-label={view === "phone" ? "Phone overview preview" : "Desktop overview preview"}>
        <div ref={board} className={styles.previewPage}>
          <Grid rows={rows} widths={widths} preview={view}
            content={Object.fromEntries(CARDS.map((id) => [id, tile(id)])) as Record<CardId, ReactNode>} />
        </div>
      </div>
    </div>

    <div ref={tray} className={styles.tray} data-over={ghost?.overTray || undefined}>
      <div className={styles.trayHead}>
        <EyeOff aria-hidden="true" className="size-4" />
        <h3 className="text-sm font-semibold">Hidden cards</h3>
        <span className={styles.count}>{hidden.length}</span>
        {hidden.length === 0 && <p className={styles.trayEmpty}>Drag a card here to hide it.</p>}
      </div>
      {hidden.length > 0
        ? <ul className={styles.chips} aria-label="Hidden cards">
          {hidden.map((id) => {
            const Icon = ICONS[id];
            return <li key={id} className={styles.chipItem}>
              <button
                type="button"
                className={styles.chip}
                data-card={id}
                data-placeholder={dragging === id || undefined}
                aria-label={"Show " + CARD_NAMES[id] + " on Overview"}
                onPointerDown={(event) => begin(event, id, "tray")}
                onContextMenu={(event) => { if (gesture.current) event.preventDefault(); }}
                onClick={(event) => {
                  if (suppressClick.current) { suppressClick.current = false; return; }
                  show(id, event.detail === 0);
                }}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 truncate">{CARD_NAMES[id]}</span>
                <Plus aria-hidden="true" className={cn("size-4 shrink-0", styles.chipPlus)} />
              </button>
            </li>;
          })}
        </ul>
        : null}
      <div className={styles.dropHint} aria-hidden="true">Drop to hide</div>
    </div>

    {ghost && GhostIcon && <div ref={floating} data-ghost aria-hidden="true" className={styles.ghost}>
      <GhostIcon className="size-4 shrink-0" />
      <span className="truncate">{CARD_NAMES[ghost.id]}</span>
    </div>}
    <span role="status" className="sr-only">{liveNotice}</span>
  </div>;
}
