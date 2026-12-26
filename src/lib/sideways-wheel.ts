/**
 * Reads a sideways scroll as single steps, for a control that moves one place
 * per push of a trackpad, tilt of a wheel or notch with Shift held.
 *
 * A push on a trackpad keeps sending events for a second or more after the
 * fingers have left it, and they are never quite level. So once a scroll has
 * gone sideways all of it belongs to the control, the small up and down part
 * included, and its fading tail is no second step. A step waits while the last
 * one is still being shown (`busy`), so no two ever cut each other off.
 */
/** Events further apart than this belong to separate scrolls. */
const GAP_MS = 220;
/** How far a push has to go to count. */
const STEP_PX = 90;

export type WheelPush = { dx: number; dy: number; at: number; busy: boolean };
export type WheelAnswer = {
  /** The event belongs to the control: nothing else should scroll with it. */
  taken: boolean;
  step: -1 | 0 | 1;
};

export function sidewaysWheel() {
  let last = -Infinity, sideways = false, way = 0;
  let sum = 0, peak = 0, least = Infinity;
  /** The push has made its step, and what still arrives is its tail. */
  let spent = false;

  const restart = () => { sum = 0; peak = 0; least = Infinity; spent = false; };

  return function push({ dx, dy, at, busy }: WheelPush): WheelAnswer {
    const across = Math.abs(dx), along = Math.abs(dy);
    if (at - last > GAP_MS) { sideways = false; restart(); }
    last = at;
    // Sideways from the first event that is; back to the page only on a clear scroll up or down.
    if (sideways ? along > 8 && along > across * 2 : across <= along) { sideways = false; restart(); return { taken: false, step: 0 }; }
    sideways = true;

    const to = Math.sign(dx);
    if (to && to !== way) { way = to; restart(); }
    if (spent) {
      // A tail only fades, so speeding up again is a new push. So is keeping on until the last step is done.
      const again = across > least * 2 + 10 || (!busy && across > 0 && across >= peak / 2);
      if (!again) { least = Math.min(least, across); return { taken: true, step: 0 }; }
      restart();
    }
    peak = Math.max(peak, across);
    sum += across;
    if (sum <= STEP_PX || busy) return { taken: true, step: 0 };
    spent = true;
    return { taken: true, step: way > 0 ? 1 : -1 };
  };
}
