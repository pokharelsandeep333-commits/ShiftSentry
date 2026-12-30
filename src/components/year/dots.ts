/**
 * The dots of the year story, on one canvas. Every dot is an hour of work, and
 * it is the same dot from the first slide to the last: a slide only says where
 * the dots go (`shapes.ts`), and they travel there.
 *
 * Nothing is drawn once they have arrived, except on a slide that floats.
 */
export type Dot = {
  x: number; y: number; r: number; color: number; alpha: number;
  /** How near it is. A near dot moves more as the view does, and from `NEAR` on it is in front of the card. */
  z?: number;
};
export type Label = { x: number; y: number; text: string; align?: CanvasTextAlign; size?: number; strong?: boolean };
export type Shape = {
  /** One target per dot of the pool, in the pool's order. */
  dots: Dot[];
  labels: Label[];
  /** Small movement for as long as the slide stays. */
  floats?: boolean;
  /** Dots drop in from above instead of travelling. */
  falls?: boolean;
  /** The view moves into the dots, by this much of their distance from the middle each second. */
  push?: number;
  /** A card the dots are behind until they land on it. `after` is when it is there, in ms. */
  card?: { x: number; y: number; width: number; height: number; after?: number };
};

export const NEAR = 1.4;
/** Pixels a dot at depth 1 gives way to the pointer at the edge of the screen. */
const GIVE = 22;
const TRAVEL = 1150;
const STAGGER = 420;
const LABEL_WAIT = 700;
/** Longer than any slide needs to come to rest. */
const SETTLED = 10_000;

const ease = (t: number) => t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2;
const land = (t: number) => {
  // One small bounce, for dots that fall.
  const fall = 0.72;
  if (t < fall) return (t / fall) ** 2;
  const back = (t - fall) / (1 - fall);
  return 1 - 0.06 * 4 * back * (1 - back);
};
/** The same "random" number for the same dot every time, so a resize moves nothing but the size. */
export const chance = (index: number, salt = 0) => {
  const value = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
};

/** Dots on their way from one canvas to the next: the pop-up's, taken over by the story. */
let handed: Dot[] = [];

const hex = (color: number) => `#${color.toString(16).padStart(6, "0")}`;

export class DotStage {
  private context: CanvasRenderingContext2D;
  private from: Dot[] = [];
  private now: Dot[] = [];
  private shape: Shape = { dots: [], labels: [] };
  private ink = 0;
  private started = 0;
  private frame = 0;
  private width = 0;
  private height = 0;
  /** Where the pointer is, from -1 to 1 across the screen, and where the view has followed it to. */
  private pointer = { x: 0, y: 0 };
  private view = { x: 0, y: 0 };

  constructor(private canvas: HTMLCanvasElement) {
    this.context = canvas.getContext("2d")!;
    this.now = handed;
    handed = [];
  }

  resize(width: number, height: number) {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * scale);
    this.canvas.height = Math.round(height * scale);
    this.context.setTransform(scale, 0, 0, scale, 0, 0);
  }

  /** Sends the dots to a shape. `still` puts them there at once (a resize). */
  show(shape: Shape, ink: number, still = false) {
    this.shape = shape;
    this.ink = ink;
    this.from = shape.dots.map((to, index) => {
      if (shape.falls && !still) return { ...to, y: -40 - chance(index, 3) * this.height * 0.9, alpha: 1 };
      return this.now[index] ?? { ...to, r: 0, alpha: 0 };
    });
    this.now = this.from.map((dot) => ({ ...dot }));
    this.started = performance.now() - (still ? SETTLED : 0);
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  }

  /** Turns the view a little toward the pointer. */
  look(x: number, y: number) {
    this.pointer = { x, y };
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  }

  /** The next canvas starts with these dots, wherever they are by then. */
  handOver() {
    handed = this.now;
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private draw = (time: number) => {
    const { context: paint, shape, from, now, pointer, view } = this;
    const since = time - this.started;
    const travel = shape.falls ? TRAVEL * 1.5 : TRAVEL;
    const stagger = shape.falls ? STAGGER * 4 : STAGGER;
    const count = shape.dots.length;
    paint.clearRect(0, 0, this.width, this.height);
    let fill = "";
    const { card } = shape;
    const [middleX, middleY] = [this.width / 2, this.height / 2];
    const pushed = (shape.push ?? 0) * since / 1000;
    view.x += (pointer.x - view.x) * 0.08;
    view.y += (pointer.y - view.y) * 0.08;
    const turning = Math.abs(pointer.x - view.x) + Math.abs(pointer.y - view.y) > 0.002;
    for (let index = 0; index < count; index += 1) {
      const to = shape.dots[index];
      const start = from[index];
      const dot = now[index];
      const t = Math.min(1, Math.max(0, (since - (index / count * 0.65 + chance(index, 1) * 0.35) * stagger) / travel));
      const move = shape.falls ? land(t) : ease(t);
      // A slight bow in the path, so a crowd of dots turns instead of sliding.
      const bow = shape.falls ? 0 : Math.sin(Math.PI * move) * 0.16 * (chance(index, 2) - 0.35);
      dot.x = start.x + (to.x - start.x) * move + (to.y - start.y) * bow;
      dot.y = start.y + (to.y - start.y) * move - (to.x - start.x) * bow;
      dot.r = start.r + (to.r - start.r) * move;
      dot.alpha = start.alpha + (to.alpha - start.alpha) * move;
      dot.color = mix(start.color, to.color, move);
      const z = dot.z = (start.z ?? 0) + ((to.z ?? 0) - (start.z ?? 0)) * move;
      if (pushed) {
        dot.x += (dot.x - middleX) * z * pushed;
        dot.y += (dot.y - middleY) * z * pushed;
      }
      if (dot.alpha < 0.01 || dot.r < 0.1) continue;
      let x = dot.x - view.x * z * GIVE;
      let y = dot.y - view.y * z * GIVE;
      if (shape.floats) {
        const phase = chance(index, 4) * Math.PI * 2;
        x += Math.sin(time / 1700 + phase) * 5 * move;
        y += Math.cos(time / 2100 + phase * 1.7) * 7 * move;
      }
      const color = hex(dot.color);
      if (color !== fill) paint.fillStyle = fill = color;
      const drop = (alpha: number) => {
        if (alpha < 0.01) return;
        paint.globalAlpha = alpha;
        paint.beginPath();
        paint.arc(x, y, dot.r, 0, Math.PI * 2);
        paint.fill();
      };
      const { r } = dot;
      const apart = !card || x + r < card.x || x - r > card.x + card.width || y + r < card.y || y - r > card.y + card.height;
      if (apart || (start.z ?? 0) >= NEAR) { drop(dot.alpha); continue; }
      // Behind the card: gone once it is there, and back as the dot lands on it.
      const through = card.after === undefined ? move : 1 - Math.min(1, Math.max(0, (since - card.after) / 260));
      const inside = x - r >= card.x && x + r <= card.x + card.width && y - r >= card.y && y + r <= card.y + card.height;
      if (!inside) {
        // Cut by the card's edge: only the part outside is in plain sight.
        paint.save();
        paint.beginPath();
        paint.rect(0, 0, this.width, this.height);
        paint.rect(card.x, card.y, card.width, card.height);
        paint.clip("evenodd");
        drop(dot.alpha * (1 - through));
        paint.restore();
      }
      drop(dot.alpha * through);
    }
    const written = Math.min(1, Math.max(0, (since - LABEL_WAIT) / 400));
    if (written > 0) {
      paint.fillStyle = hex(this.ink);
      // Labels grow a little with a large screen, like the words.
      const grown = Math.min(1.35, Math.max(1, Math.min(this.width, this.height) / 720));
      for (const { x, y, text, align = "center", size = 12, strong } of shape.labels) {
        paint.globalAlpha = written * (strong ? 1 : 0.72);
        paint.font = `${strong ? 600 : 500} ${size * grown}px "Inter Variable", Inter, sans-serif`;
        paint.textAlign = align;
        paint.textBaseline = "middle";
        paint.fillText(text, x, y);
      }
    }
    paint.globalAlpha = 1;
    const moving = since < Math.max(travel + stagger, LABEL_WAIT + 400);
    this.frame = moving || turning || shape.floats || shape.push ? requestAnimationFrame(this.draw) : 0;
  };
}

export function mix(from: number, to: number, t: number) {
  if (from === to || t >= 1) return to;
  if (t <= 0) return from;
  const channel = (shift: number) => Math.round(((from >> shift) & 255) + (((to >> shift) & 255) - ((from >> shift) & 255)) * t) << shift;
  return channel(16) | channel(8) | channel(0);
}
