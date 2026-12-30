import { scrollQuietly } from "@/lib/quiet-scroll";

/**
 * How the deck moves. The page's own scroll turns it: one click of a wheel is
 * one card. React draws the cards and says what is in them; this class writes
 * where each one stands, straight to its style, once per frame and only while
 * something moves. It asks React for the few cards around the front one
 * (`Shown`), so a log of five years costs what eight weeks do.
 *
 * `pos` is the card in front as a fraction, `out` is 1 for the deck and 0 for
 * the closed list, and both follow their goals on one curve. A card taller than
 * the room it has slides up first (`pan`) before the next scroll turns it.
 */

/** What a card holds: its edge alone, its heading too (the closed list), or everything. */
export type Level = 0 | 1 | 2;
export type Shown = ReadonlyMap<string, Level>;
/** When cards are drawn: for the frame that is being made, before the next paint, or in the time that is left between frames. */
export type When = "now" | "next" | "ahead";
type Draw = (shown: Shown, when: When) => void;

type Heading = { box: HTMLElement; title: HTMLElement; sum: HTMLElement; arrow: HTMLElement };
type Card = {
  key: string;
  box: HTMLElement;
  face: HTMLElement;
  shade: HTMLElement;
  edge: HTMLButtonElement;
  watched: boolean;
  full: number;
  over: number;
  pan: number;
  speed: number;
  goal: number;
  growing: number;
  folded?: boolean;
  front?: boolean;
  listed?: boolean;
  headings?: { large: Heading; small: Heading; ratio: number; gap: number } | null;
};

/** Page scroll that turns one card, in pixels: a wheel's click, and a flick of a thumb. */
const STEP = 100;
const THUMB_STEP = 150;
/**
 * How quickly things reach their goal, in milliseconds. They pick up speed and
 * lose it again, like something with weight: a browser with its own smooth
 * scrolling turned off (Windows without animations) moves the page in one jump
 * per click of the wheel, and the deck must not jump with it.
 */
const EASE_MS = 42;
/** A few pixels too tall is not worth a stop. */
const SLACK = 14;
const GAP = 8;
/** This many cards before the end of a flick, the cards are whole again. */
const NEAR = 1.5;
const EASE = "cubic-bezier(.16,1,.3,1)";
const CAMERA = "cubic-bezier(.3,.9,.25,1)";
const CAMERA_MS = 560;

const lerp = (from: number, to: number, at: number) => from + (to - from) * at;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** One frame on the way to `goal`, for any length of frame: critically damped, so it never swings past. */
function spring(value: number, speed: number, goal: number, elapsed: number): [value: number, speed: number] {
  const left = value - goal, push = (speed + left / EASE_MS) * elapsed, fade = Math.exp(-elapsed / EASE_MS);
  return [goal + (left + push) * fade, (speed - push / EASE_MS) * fade];
}

const written = new WeakMap<HTMLElement, Record<string, string>>();
/** Writes a style only when it changed. */
function write(element: HTMLElement, name: string, value: string) {
  let styles = written.get(element);
  if (!styles) written.set(element, styles = {});
  if (styles[name] === value) return;
  styles[name] = value;
  element.style.setProperty(name, value);
}

/** Someone is writing a note in this card, or has its dialog open: it must not be taken away. */
const inUse = (card: HTMLElement) => card.querySelector("textarea, dialog[open]") !== null;

export class DeckMotion {
  keys: string[] = [];
  index = 0;
  pos = 0;
  /** Whether the weeks stand as a deck. False folds them into the closed list. */
  open = true;
  weeks = true;
  /** The page has just been opened: its cards are still being dealt (`.scene[data-opening]`). */
  opening = true;
  shown: Shown = new Map();

  private draw: Draw = () => {};
  private onPosition: (pos: number) => void = () => {};
  private stage: HTMLElement | null = null;
  private scene: HTMLElement | null = null;
  private track: HTMLElement | null = null;
  private cards = new Map<string, Card>();
  private part = 0;
  private out = 1;
  private speed = 0;
  private outSpeed = 0;
  /** What is being drawn ahead of time, until React has put it in the page. */
  private coming: Shown | null = null;
  private idle = 0;
  private way: 1 | -1 = 1;
  private room = { height: 0, top: 0, bottom: 0, most: 9, strip: 25, front: 180, large: 80, small: 68 };
  private frame = 0;
  private last = 0;
  private drawing = false;
  private scrolled = 0;
  private run = 0;
  /** The page got shorter, so the browser may move the scroll up to its new end. */
  private shortened = false;
  private eaten = 0;
  private resting = 0;
  private zooming = 0;
  private holding = 0;
  private touching = false;
  private dragging = false;
  private listeners = new Set<() => void>();
  private sizes: ResizeObserver | null = null;

  /* ---------- which card is in front ---------- */

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  /** The card the scroll has reached, which the bar names. */
  readonly near = () => clamp(Math.round(this.index + this.part), 0, Math.max(0, this.keys.length - 1));
  readonly nearKey = () => this.keys[this.near()] ?? "";
  get direction() { return this.way; }
  get still() { return !this.frame; }

  private tell() { for (const listener of this.listeners) listener(); }
  private card(index = this.index) { return this.cards.get(this.keys[index]); }
  private get step() { return window.innerWidth <= 760 ? THUMB_STEP : STEP; }

  /** Other cards, with this one in front. Called before they are drawn. */
  deal(keys: string[], index: number, weeks: boolean) {
    this.keys = keys;
    this.index = this.pos = clamp(index, 0, Math.max(0, keys.length - 1));
    this.part = this.speed = this.outSpeed = 0;
    this.weeks = weeks;
    this.out = this.open || !weeks ? 1 : 0;
    this.coming = null;
    this.shown = this.wanted(true);
  }

  /** The same view with cards come or gone: what was in front stays there. */
  redeal(keys: string[], index: number) {
    if (keys === this.keys) return;
    const moved = index - this.index;
    this.keys = keys;
    this.index = clamp(index, 0, Math.max(0, keys.length - 1));
    this.pos = clamp(this.pos + moved, 0, Math.max(0, keys.length - 1));
    this.part = 0;
    this.fit();
    this.settle();
    this.tell();
  }

  /** Calls back with where the deck is, now and on every frame that moves it. */
  follow(onPosition: (pos: number) => void) {
    this.onPosition = onPosition;
    onPosition(this.pos);
    return () => { this.onPosition = () => {}; };
  }

  /* ---------- its place on the page ---------- */

  /** `track` is the element whose height is the length of the scroll. */
  attach(stage: HTMLElement, track: HTMLElement) {
    this.stage = stage;
    this.track = track;
    this.sizes = new ResizeObserver((entries) => {
      for (const { target } of entries) {
        if (target === stage) { this.fit(); this.lay(); this.wake(); continue; }
        const card = [...this.cards.values()].find(({ box }) => box === target);
        if (card) this.measure(card);
      }
    });
    this.sizes.observe(stage);
    for (const card of this.cards.values()) if (card.watched) this.sizes.observe(card.box);

    const restored = history.scrollRestoration;
    history.scrollRestoration = "manual";
    const ends = "onscrollend" in window;
    const onScroll = () => this.scroll(ends ? 400 : 150);
    const onEnd = () => {
      window.clearTimeout(this.resting);
      if (!this.zooming && !this.dragging) this.resting = window.setTimeout(this.rest, this.part > 0.1 && this.part < 0.9 || !this.part ? 90 : 450);
    };
    const onPointer = (event: PointerEvent) => { this.touching = event.pointerType === "touch"; };
    const onBlur = () => window.setTimeout(() => { if (this.stage && !this.writing()) this.sync(); }, 60);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scrollend", onEnd);
    window.addEventListener("pointerdown", onPointer, { passive: true, capture: true });
    stage.addEventListener("focusout", onBlur);
    this.fit();
    return () => {
      history.scrollRestoration = restored;
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", onEnd);
      window.removeEventListener("pointerdown", onPointer, { capture: true });
      stage.removeEventListener("focusout", onBlur);
      window.clearTimeout(this.resting);
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.rested();
      this.sizes?.disconnect();
      this.sizes = this.stage = this.track = null;
      track.style.removeProperty("height");
    };
  }

  /** The box the cards of one view stand in. */
  enter(scene: HTMLElement, draw: Draw) {
    this.draw = draw;
    this.scene = scene;
    this.fit();
    return () => { if (this.scene === scene) this.scene = null; };
  }

  readonly register = (key: string, box: HTMLElement) => {
    const [face, shade, edge] = box.children as unknown as [HTMLElement, HTMLElement, HTMLButtonElement];
    const card: Card = { key, box, face, shade, edge, watched: false, full: this.room.front, over: 0, pan: 0, speed: 0, goal: 0, growing: 0 };
    this.cards.set(key, card);
    return () => {
      this.sizes?.unobserve(box);
      if (this.cards.get(key) === card) this.cards.delete(key);
    };
  };

  /** After every draw: takes in what is new and puts each card in its place before it is painted. `shown` is what React has drawn. */
  placed(shown?: Shown) {
    if (shown) { this.shown = shown; if (shown === this.coming) this.coming = null; }
    if (this.drawing || !this.scene || !this.stage) return;
    for (const card of this.cards.values()) this.watch(card);
    this.render();
  }

  private watch(card: Card) {
    if (card.watched || this.shown.get(card.key) !== 2) return;
    card.watched = true;
    if (this.out > 0) {
      card.full = card.box.offsetHeight;
      card.over = this.past(card.full);
    }
    this.sizes?.observe(card.box);
  }

  private measure(card: Card) {
    if (!this.out || !card.watched || !card.box.isConnected) return;
    card.full = card.box.offsetHeight;
    const over = this.past(card.full);
    if (over === card.over) return;
    if (!card.growing) {
      card.over = over;
      card.goal = Math.min(card.goal, over);
    } else card.over = Math.max(over, card.goal);
    if (card === this.card()) this.lengthen();
    this.wake();
  }

  private past(height: number) { return height - this.room.front > SLACK ? height - this.room.front : 0; }

  private fit() {
    const stage = this.stage;
    if (!stage) return;
    const style = getComputedStyle(stage);
    const read = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
    const height = stage.clientHeight, strip = read("--strip");
    const most = Math.min(Math.max(1, this.keys.length - 1), read("--most"));
    const bottom = height - parseFloat(style.paddingBottom) - read("--peek");
    const top = most * strip + read("--air");
    const small = read("--small-head") + 2;
    this.room = { height, top, bottom, most, strip, front: Math.max(140, bottom - top - 10), large: this.weeks ? read("--large-head") + 2 : small, small };
    for (const card of this.cards.values()) {
      card.headings = undefined;
      if (card.watched && this.out > 0) { card.full = card.box.offsetHeight; card.over = this.past(card.full); card.goal = Math.min(card.goal, card.over); }
    }
  }

  /* ---------- drawing ---------- */

  private range(): [number, number] {
    const { most, height, small } = this.room, end = this.keys.length - 1;
    let from = Math.floor(this.pos - 1.02), to = Math.ceil(this.pos + most + 1);
    if (this.out < 1) {
      from = Math.min(from, Math.floor(this.pos - 2));
      to = Math.max(to, Math.ceil(this.pos + (height || 700) / (small + GAP) + 1));
    }
    return [Math.max(0, from), Math.min(end, to)];
  }

  /** The closed list holds this many weeks, so their headings are drawn before it is asked for. */
  private get listed() { return this.weeks ? Math.ceil((this.room.height || 700) / (this.room.small + GAP)) + 1 : 0; }

  private levelAt(index: number): Level {
    const front = index === clamp(Math.round(this.pos), 0, this.keys.length - 1);
    if (this.out < 1) return this.out > 0.02 && front && this.open ? 2 : 1;
    if (Math.abs(index - this.pos) >= 0.999) return 0;
    // A long flick goes past most cards in a few frames: only where it ends are the shifts drawn.
    return Math.abs(index - this.index - this.part) > NEAR ? 1 : 2;
  }

  /** The cards to have now. The same map when what is drawn will do. */
  private wanted(fresh = false): Shown {
    const [from, to] = this.range(), had = fresh ? new Map<string, Level>() : this.shown;
    const last = Math.min(this.keys.length - 1, Math.max(to, Math.ceil(this.pos) + this.listed) + 2);
    let missing = had.size > last - from + 12;
    for (let index = from; index <= to && !missing; index++) missing = (had.get(this.keys[index]) ?? -1) < this.levelAt(index);
    if (!missing && !fresh) return this.shown;
    const next = new Map<string, Level>();
    for (let index = Math.max(0, from - 2); index <= last; index++) {
      const key = this.keys[index], needs = index >= from && index <= to ? this.levelAt(index) : undefined, has = had.get(key);
      if (needs !== undefined || has !== undefined) next.set(key, Math.max(needs ?? 0, has ?? 0) as Level);
    }
    for (const card of fresh ? [] : this.cards.values()) if (!next.has(card.key) && this.keys.includes(card.key) && inUse(card.box)) next.set(card.key, 2);
    return next;
  }

  private ask(next: Shown, when: When) {
    this.coming = when === "ahead" ? next : null;
    if (when !== "ahead") this.shown = next;
    this.drawing = when === "now";
    this.draw(next, when);
    this.drawing = false;
    if (when === "now") for (const card of this.cards.values()) this.watch(card);
  }

  /** The sizes of a week's two headings. Read while nothing moves: in a frame it would make the browser work out the page twice. */
  private readHeadings(card: Card) {
    if (card.headings === undefined) {
      const both = card.face.querySelector<HTMLElement>("[data-heading]");
      if (!both) return;
      const parts = (box: Element): Heading => {
        const [title, sum, arrow] = box.children as unknown as [HTMLElement, HTMLElement, HTMLElement];
        return { box: box as HTMLElement, title, sum, arrow };
      };
      const large = parts(both.children[0]), small = parts(both.children[1]);
      const size = (heading: Heading) => parseFloat(getComputedStyle(heading.title.firstElementChild!).fontSize);
      card.headings = { large, small, ratio: size(small) / size(large), gap: (this.room.large - this.room.small) / 2 };
    }
  }

  /** A week's large heading and its small one share a spot. Matched in size at every moment, one becomes the other. */
  private turnHeadings(card: Card) {
    if (!card.headings) return;
    const { large, small, ratio, gap } = card.headings, out = this.out, still = out === 1 || out === 0;
    const title = lerp(ratio, 1, out), sum = lerp(0.5, 1, out);
    const put = (heading: Heading, y: number, titleScale: number, sumScale: number, opacity: number) => {
      // Never "visible": that would show the heading of a card that is itself hidden.
      write(heading.box, "visibility", opacity > 0 ? "inherit" : "hidden");
      write(heading.box, "opacity", opacity >= 1 ? "" : opacity.toFixed(3));
      write(heading.title, "transform", still ? "" : `translateY(${y.toFixed(2)}px) scale(${titleScale.toFixed(4)})`);
      write(heading.sum, "transform", still ? "" : `translateY(${y.toFixed(2)}px) scale(${sumScale.toFixed(4)})`);
      write(heading.arrow, "translate", still ? "" : `0 ${y.toFixed(2)}px`);
    };
    put(large, -gap * (1 - out), title, sum, clamp(out * 4 - 1.4, 0, 1));
    put(small, gap * out, title / ratio, 1, clamp(2.4 - out * 4, 0, 1));
  }

  private render(now = false) {
    const next = this.wanted();
    if (next !== this.shown) this.ask(next, now ? "now" : "next");
    const { top, bottom, most, strip, front: tall, small, height } = this.room;
    const pos = this.pos, out = this.out, fan = 1 - out, front = Math.round(pos), [from, to] = this.range();
    if (this.weeks && (fan > 0 || !this.frame)) for (const card of this.cards.values()) this.readHeadings(card);
    const at = new Map(this.keys.slice(from, to + 1).map((key, index) => [key, from + index]));
    for (const card of this.cards.values()) {
      const index = at.get(card.key);
      if (index === undefined) { write(card.box, "visibility", "hidden"); continue; }
      const d = index - pos;
      let y = top, scale = 1, opacity = 1, shade = 0, tilt = 0, edge = 0;
      if (d >= 0) {
        // Behind the front one, each a strip higher and a little smaller.
        for (let left = d, row = 0; left > 0; left--, row++) y -= Math.min(1, left) * strip * (1 - row * 0.045);
        scale = 1 - 0.032 * d;
        opacity = clamp(most + 1 - d, 0, 1);
        shade = Math.min(0.62, d * 0.2);
        edge = clamp(d * 2.6 - 0.7, 0, 1);
        if (d < 1) y -= card.pan * (1 - d);
      } else {
        // Turned over, down to the foot of the page.
        const gone = Math.min(1, -d);
        y = lerp(top - card.pan, bottom, gone);
        tilt = -Math.sin(gone * Math.PI) * 7;
        if (d < -1) { y = bottom + (-d - 1) * 70; opacity = clamp(2 + d, 0, 1); }
        edge = clamp((gone - 0.72) * 4, 0, 1);
      }
      if (fan > 0) {
        const row = (index - Math.max(0, pos - 1)) * (small + GAP);
        y = lerp(row, y, out);
        scale = lerp(1, scale, out);
        shade *= out; tilt *= out; edge *= out;
        opacity = d < -0.01 ? Math.max(opacity * clamp(out * 2 - 1, 0, 1), clamp(d + 2, 0, 1) * clamp(1 - out * 2, 0, 1)) : lerp(1, opacity, out);
      }
      const { box } = card;
      write(box, "visibility", opacity > 0 && y < height ? "visible" : "hidden");
      write(box, "opacity", opacity > 0.999 ? "" : opacity.toFixed(3));
      write(box, "transform", `translate3d(0,${y.toFixed(2)}px,0) scale(${scale.toFixed(4)})${tilt ? ` rotateX(${tilt.toFixed(2)}deg)` : ""}`);
      write(box, "z-index", String(900 - index));
      write(card.shade, "opacity", shade.toFixed(3));
      // What cannot be seen cannot be reached either. `inert` would say the same, but the browser then works out the style of everything in the card again.
      const strap = clamp(edge * 2 - 1, 0, 1), face = clamp(1 - edge * 2, 0, 1);
      write(card.edge, "opacity", strap.toFixed(3));
      write(card.edge, "visibility", strap > 0 ? "" : "hidden");
      write(card.face, "opacity", edge > 0.001 ? face.toFixed(3) : "");
      const seen = face > 0 ? "" : "hidden", [heading, body] = card.face.children as unknown as (HTMLElement | undefined)[];
      if (!this.weeks) write(card.face, "visibility", seen);
      else {
        if (heading) write(heading, "visibility", seen);
        if (body) write(body, "visibility", fan > 0 && index !== front ? "hidden" : seen);
      }
      // On its way to a row of the list a card is cut off, not made shorter: a new height would lay it out and paint it again in every frame.
      // It shrinks ahead of the move, so that it uncovers the headings below it early.
      const whole = Math.max(card.full, tall);
      // A longer week never sticks out under the shorter one in front of it.
      const spare = fan > 0 || d < 0.5 ? 0 : Math.round(card.full - tall);
      write(box, "clip-path", !out ? "" : fan > 0 ? `inset(-24px 0 ${(whole - lerp(small, whole, out ** 3)).toFixed(1)}px round 0 0 18px 18px)` : spare > 0 ? `inset(-60px -60px ${spare}px)` : "");
      if (card.folded !== !out) { card.folded = !out; box.toggleAttribute("data-listed", !out); }
      if (this.weeks) this.turnHeadings(card);
      const isFront = index === front, listed = fan > 0.5;
      if (isFront === card.front && listed === card.listed) continue;
      card.front = isFront; card.listed = listed;
      const live = isFront || listed;
      box.toggleAttribute("data-front", live);
      card.edge.tabIndex = live ? -1 : 0;
    }
    this.stage?.toggleAttribute("data-list", fan > 0);
    this.stage?.toggleAttribute("data-under", fan > 0.5 ? pos > 1.02 : (this.card(front)?.pan ?? 0) > 1);
    this.onPosition(pos);
  }

  private readonly tick = (time: number) => {
    const elapsed = Math.min(50, time - this.last || 16);
    this.last = time;
    let moving = false;
    const follow = (value: number, speed: number, goal: number, close: number): [number, number] => {
      if (Math.abs(goal - value) < close && Math.abs(speed) * EASE_MS < close) return [goal, 0];
      moving = true;
      return spring(value, speed, goal, elapsed);
    };
    [this.pos, this.speed] = follow(this.pos, this.speed, this.index + this.part, 0.0015);
    [this.out, this.outSpeed] = follow(this.out, this.outSpeed, this.open || !this.weeks ? 1 : 0, 0.003);
    const front = this.card();
    for (const card of this.cards.values()) {
      const beside = Math.abs(this.keys.indexOf(card.key) - this.pos) < 1;
      [card.pan, card.speed] = follow(card.pan, card.speed, card === front ? card.goal : beside ? card.pan : 0, 0.3);
    }
    this.frame = 0;
    this.render(true);
    if (!this.scene) return;
    if (moving) this.frame = this.frame || requestAnimationFrame(this.tick);
    else this.scene.removeAttribute("data-moving");
    this.prepare();
  };

  wake() {
    if (this.frame || !this.scene) return;
    this.last = performance.now();
    this.scene.setAttribute("data-moving", "");
    this.frame = requestAnimationFrame(this.tick);
  }

  /**
   * Draws ahead, in the time that is left between frames: what is in the cards
   * the deck is about to turn to, then the headings the closed list needs. A
   * card that is drawn in the frame that shows it holds that frame up.
   */
  prepare() {
    if (this.idle || this.coming || !this.next()) return;
    const run = () => {
      this.idle = 0;
      const next = this.scene && !this.coming ? this.next() : null;
      if (next) this.ask(next, "ahead");
    };
    this.idle = window.requestIdleCallback ? window.requestIdleCallback(run, { timeout: 300 }) : window.setTimeout(run, 30);
  }

  /** The cards with one more of them ready, or null when all are. */
  private next(): Shown | null {
    if (this.out < 1) return null;
    const { index, way, frame } = this, at = (by: number) => this.keys[index + by];
    const key = [0, way, 2 * way, -way, 3 * way].map(at).find((key) => key !== undefined && this.shown.get(key) !== 2);
    if (key !== undefined) return new Map(this.shown).set(key, 2);
    if (frame || !this.weeks) return null;
    const next = new Map(this.shown);
    for (let by = -2; by <= this.listed; by++) if (at(by) !== undefined && !next.get(at(by))) next.set(at(by), 1);
    for (const key of next.keys()) if ((next.get(key) ?? 0) !== (this.shown.get(key) ?? -1)) return next;
    return null;
  }

  private rested() {
    if (window.cancelIdleCallback) window.cancelIdleCallback(this.idle); else window.clearTimeout(this.idle);
    this.idle = 0;
  }

  /* ---------- the page's scroll ---------- */

  /** The page is as long as the deck, so its scrollbar is the way through time. */
  private lengthen() {
    const run = Math.max(0, this.keys.length - 1) * this.step + Math.ceil(this.card()?.over ?? 0);
    const height = this.keys.length ? `calc(var(--deck-page) + ${run}px)` : "";
    if (!this.track || this.track.style.height === height) return;
    this.track.style.height = height;
    this.shortened = run < this.run;
    this.run = run;
  }

  /** The scroll goes where the deck is. */
  private sync() {
    this.lengthen();
    const top = Math.round(this.index * this.step + (this.card()?.goal ?? 0));
    if (Math.abs(window.scrollY - top) > 0.5) scrollQuietly(top);
    this.scrolled = window.scrollY;
  }

  /** Puts everything in its place at once. */
  lay() {
    if (!this.scene) return;
    this.placed();
    this.sync();
  }
  private settle() { this.lay(); this.wake(); }

  /** A note is being written with the keyboard of a phone up: the scroll is the browser's, to keep the text in view. */
  private writing() { return this.touching && document.activeElement instanceof HTMLTextAreaElement && Boolean(this.stage?.contains(document.activeElement)); }

  private scroll(restAfter: number) {
    if (this.zooming || !this.scene || !this.keys.length) return;
    const top = window.scrollY, by = top - this.scrolled;
    if (!by) return;
    if (performance.now() < this.holding || document.querySelector("dialog[open], [role=menu], [aria-modal=true]")) { scrollQuietly(this.scrolled); return; }
    this.scrolled = top;
    if (this.writing()) return;
    const end = document.documentElement.scrollHeight - window.innerHeight, last = this.keys.length - 1, pushed = this.shortened && by < 0 && top >= end - 1;
    this.shortened = false;
    if (pushed) { this.sync(); return; }
    if (Math.abs(by) > 1500 || (top <= 0 && by < 0 && this.index > 1) || (top >= end - 1 && by > 0 && last - this.index > 1)) {
      // The scrollbar, Home or End: straight there.
      this.way = by > 0 ? 1 : -1;
      this.index = clamp(Math.round(top / this.step), 0, last);
      this.part = 0;
      this.unpan();
      this.wake();
      this.tell();
    } else this.move(by);
    window.clearTimeout(this.resting);
    this.resting = window.setTimeout(this.rest, restAfter);
  }

  private unpan() { const card = this.card(); if (card) card.goal = 0; }

  private move(by: number) {
    const step = this.step, last = this.keys.length - 1;
    let left = by;
    // After a tall card has slid to its end, the rest of that flick is taken up before the card turns.
    if (this.eaten > 0 && left > 0) { const taken = Math.min(this.eaten, left); this.eaten -= taken; left -= taken; }
    else if (left < 0) this.eaten = 0;
    this.way = by > 0 ? 1 : -1;
    for (let turns = 0; Math.abs(left) > 0.01 && turns < 400; turns++) {
      const card = this.card();
      if (left > 0) {
        if (card && !this.part && card.goal < card.over && this.out > 0.5) {
          const slid = Math.min(left, card.over - card.goal);
          card.goal += slid;
          left -= slid;
          if (card.goal >= card.over - 0.5) {
            card.goal = card.over;
            const taken = Math.min(120, left);
            this.eaten = 120 - taken;
            left -= taken;
          }
          continue;
        }
        if (this.index === last) { this.part = 0; break; }
        const turned = Math.min(left, (1 - this.part) * step);
        this.part += turned / step;
        left -= turned;
        if (this.part > 0.9999) { this.part = 0; this.index++; this.unpan(); }
      } else {
        if (card && !this.part && card.goal > 0) {
          const slid = Math.min(-left, card.goal);
          card.goal -= slid;
          left += slid;
          continue;
        }
        if (!this.part) {
          if (!this.index) break;
          this.index--;
          this.part = 1;
          this.unpan();
        }
        const turned = Math.min(-left, this.part * step);
        this.part -= turned / step;
        left += turned;
        if (this.part < 0.0001) this.part = 0;
      }
    }
    this.wake();
    this.tell();
  }

  /** The deck never stops between two cards. */
  private readonly rest = () => {
    this.eaten = 0;
    if (!this.scene) return;
    if (this.part) {
      if (this.way > 0 ? this.part > 0.1 : this.part > 0.9) this.index++;
      this.part = 0;
      this.wake();
      this.tell();
    }
    this.sync();
  };

  /** Turns to a card. `quiet` leaves the scroll for later, while the side line is dragged. */
  jump(index: number, quiet = false) {
    const to = clamp(index, 0, this.keys.length - 1);
    this.way = to > this.index ? 1 : -1;
    this.index = to;
    this.part = 0;
    this.unpan();
    if (!quiet) this.sync();
    this.wake();
    this.tell();
  }

  /** The side line is held: the scroll catches up when it is let go. */
  drag(on: boolean) { this.dragging = on; if (!on) this.sync(); }

  /** For a moment, a scroll from anyone else (the router's to the top) is taken back. */
  hold() { this.holding = performance.now() + 700; }

  /** One card on or back, or a tall card further along. */
  turn(cards: number) {
    const card = this.card();
    if (card && Math.abs(cards) === 1 && this.out > 0.5 && (cards > 0 ? card.goal < card.over : card.goal > 0)) {
      card.goal = clamp(card.goal + cards * 120, 0, card.over);
      this.wake();
      this.sync();
    } else this.jump(this.index + cards);
  }

  /** `now` skips the way there: what was remembered is how the page opens. */
  fold(open: boolean, now = false) {
    this.open = open;
    if (now) { this.out = open || !this.weeks ? 1 : 0; this.outSpeed = 0; this.lay(); }
    if (open) {
      for (const card of this.cards.values()) card.goal = card.pan = card.speed = 0;
      // The week that opens is drawn before it moves, not on the way.
      const key = this.keys[this.index];
      if (!now && key !== undefined && this.shown.get(key) !== 2) this.ask(new Map(this.shown).set(key, 2), "now");
    }
    this.wake();
  }

  /** A view that is about to be drawn has its weeks as a deck. */
  unfold() { this.open = true; }

  /**
   * A week inside a month opens or closes. The sheet slides up only when the
   * week would not fit. The heights are the ones it is on its way to: `gone` is
   * the week that closes, `above` whether that one stood higher up.
   */
  grow(section: HTMLElement, opens: boolean, gone: number, above: boolean) {
    const card = this.card();
    if (!card) return;
    const head = section.querySelector("button")!.offsetHeight, body = section.querySelector<HTMLElement>("[data-week-body]")?.offsetHeight ?? 0;
    const top = (section.getBoundingClientRect().top - card.box.getBoundingClientRect().top) - (above ? gone : 0);
    const over = this.past(card.face.offsetHeight - gone + (opens ? body : 0) + 2);
    window.clearTimeout(card.growing);
    card.over = over;
    card.goal = opens ? clamp(Math.min(top - 6, top + head + body + 14 - this.room.front), 0, over) : Math.min(card.goal, over);
    card.growing = window.setTimeout(() => {
      card.growing = 0;
      if (!card.box.isConnected) return;
      this.measure(card);
      card.goal = Math.min(card.goal, card.over);
      this.wake();
      if (card === this.card()) this.sync();
    }, 400);
    this.wake();
    this.sync();
  }

  /** Brings something in a card into view, and gives it the focus. */
  show(element: HTMLElement) {
    const card = [...this.cards.values()].find(({ box }) => box.contains(element)), index = card ? this.keys.indexOf(card.key) : -1;
    if (!card || index < 0) return;
    if (index !== this.index) this.jump(index);
    const top = element.getBoundingClientRect().top - card.box.getBoundingClientRect().top;
    card.full = card.box.offsetHeight;
    card.over = this.past(card.full);
    card.goal = clamp(top - 6, 0, card.over);
    this.wake();
    this.sync();
    element.focus({ preventScroll: true });
  }

  /* ---------- the camera, between weeks, months and years ---------- */

  /**
   * One camera pulls back from a week to its month to its year, and dives in
   * again. `change` draws the new view; `part` finds the spot in the wider view
   * that is the narrower one. What was on screen stays as a still copy until it
   * has gone.
   */
  zoom(out: boolean, far: boolean, part: (scene: HTMLElement) => HTMLElement | null, change: () => void) {
    const stage = this.stage, before = this.scene;
    if (!stage || !before) { change(); return; }
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.pos = this.index;
    this.part = this.speed = 0;
    this.render(true);
    const frame = stage.getBoundingClientRect(), front = this.card()?.box ?? before;
    const from = (out ? front : part(before) ?? front).getBoundingClientRect();
    const old = before.cloneNode(true) as HTMLElement;
    for (const card of [...old.children] as HTMLElement[]) if (card.style.visibility === "hidden") card.remove();
    for (const named of old.querySelectorAll("[id]")) named.removeAttribute("id");
    old.inert = true;
    old.ariaHidden = "true";
    old.dataset.leaving = "";

    this.zooming++;
    this.opening = false;
    change();
    const scene = this.scene as HTMLElement | null;
    if (!scene) { this.zooming--; return; }
    stage.append(old);
    this.settle();
    this.tell();
    const mark = out ? part(scene) : null, now = (this.card()?.box ?? scene).getBoundingClientRect();
    const to = mark ? mark.getBoundingClientRect() : now;
    const small = out ? to : from, large = out ? from : to, high = (box: DOMRect) => Math.min(box.height, this.room.height);
    const times = clamp(Math.sqrt((large.width * high(large)) / (small.width * small.height || 1)), 1.2, far ? 3.4 : 1.55);
    const middle = (box: DOMRect) => ({ x: box.left + box.width / 2 - frame.left, y: box.top + high(box) / 2 - frame.top });
    const near = middle(large), away = middle(small);
    const pull = `translate(${away.x - near.x}px,${away.y - near.y}px) scale(${1 / times})`;
    const push = `translate(${near.x - away.x}px,${near.y - away.y}px) scale(${times})`;
    const origin = (point: { x: number; y: number }) => `${point.x}px ${point.y}px`;
    Object.assign(old.style, { willChange: "transform, opacity", transformOrigin: origin(out ? near : away), zIndex: out ? "2" : "1" });
    Object.assign(scene.style, { willChange: "transform, opacity", transformOrigin: origin(out ? away : near), zIndex: out ? "1" : "2" });
    old.animate({ transform: ["none", out ? pull : push] }, { duration: CAMERA_MS, easing: CAMERA, fill: "forwards" });
    old.animate({ opacity: [1, 0] }, { duration: out ? 210 : 200, delay: out ? 70 : 130, easing: "linear", fill: "forwards" });
    scene.animate({ opacity: [0, 1] }, { duration: out ? 90 : 130, easing: "linear", fill: "backwards" });
    const landed = () => { old.remove(); for (const name of ["will-change", "transform-origin", "z-index"]) scene.style.removeProperty(name); };
    scene.animate({ transform: [out ? push : pull, "none"] }, { duration: CAMERA_MS, easing: CAMERA, fill: "backwards" }).finished.then(landed, landed);
    if (mark) mark.animate({ boxShadow: ["0 0 0 0 color-mix(in srgb, var(--primary) 60%, transparent)", "0 0 0 12px transparent"] }, { duration: 900, delay: 280, easing: "ease-out", fill: "backwards" });
    requestAnimationFrame(() => requestAnimationFrame(() => { this.zooming--; if (!this.zooming) this.sync(); }));
  }

  /** Other shifts on the same cards: they rise into place. */
  swap() {
    this.scene?.animate({ opacity: [0.25, 1], transform: ["translateY(10px)", "none"] }, { duration: 240, easing: EASE });
  }
}
