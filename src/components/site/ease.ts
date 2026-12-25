/** The few curves the new public design's motion is written in. */
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
export const clamp01 = (value: number) => clamp(value, 0, 1);
export const mix = (from: number, to: number, share: number) => from + (to - from) * share;
/** How far `value` is from `from` to `to`, 0 to 1. */
export const between = (value: number, from: number, to: number) => clamp01((value - from) / (to - from));
/** Slow at both ends. */
export const smooth = (value: number) => { const t = clamp01(value); return t * t * (3 - 2 * t); };
/** Fast start, long settle. */
export const settle = (value: number, power = 3) => 1 - Math.pow(1 - clamp01(value), power);
/** The share to close this frame so that `keep` of the distance is left after a second, at any frame rate. */
export const follow = (keep: number, seconds: number) => 1 - Math.pow(keep, seconds);

/** A press pushes in quickly and lets go with a little spring. */
export function pressSpring() {
  let depth = 0, speed = 0;
  return {
    step(down: boolean, seconds: number) {
      speed += (((down ? 1 : 0) - depth) * (down ? 300 : 85) - speed * (down ? 28 : 13)) * seconds;
      depth += speed * seconds;
      return depth;
    },
    reset() { depth = speed = 0; },
  };
}
