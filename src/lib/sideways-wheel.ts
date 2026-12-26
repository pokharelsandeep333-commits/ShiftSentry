/**
 * Reads a sideways scroll as single steps, for a control that moves one place
 * per push of a trackpad, tilt of a wheel or roll with Shift held.
 *
 * One scroll is one step, however hard, long or uneven it is. A push on a
 * trackpad keeps sending events for a second or more after the fingers have
 * left it, and they are never quite level, so once a scroll has gone sideways
 * all of it belongs to the control, the small up and down part included.
 *
 * A new push is told from the rest of the last one by its speed, not by the
 * size of an event: while the page is busy (it is, as a step begins) the
 * browser adds up what waits and sends it as one event many times as large.
 * A step waits while the last one is still being shown (`busy`), so no two
 * ever cut each other off.
 */
/** A rest this long ends a scroll. */
const REST_MS = 220;
/** How far a push has to go to count. */
const STEP_PX = 90;
/** The speed is an average over about this long, so one uneven event does not show. */
const EVEN_MS = 50;
/** A new push is this much faster than the slowest the last one got: twice, and this many pixels a millisecond more. */
const FASTER = 0.6;

/** `at` is when the scroll happened (the event's own time), and `heard` when the page got to it. */
export type WheelPush = { dx: number; dy: number; at: number; heard: number; busy: boolean };
export type WheelAnswer = {
  /** The event belongs to the control: nothing else should scroll with it. */
  taken: boolean;
  step: -1 | 0 | 1;
};

export function sidewaysWheel() {
  let last = -Infinity, heardLast = -Infinity, sideways = false, way = 0;
  /** How far the push has gone, and how far something has gone the other way since. */
  let sum = 0, back = 0;
  let speed = 0, most = 0, least = 0, since = 0;
  /** The push has made its step, and what still arrives belongs to it. */
  let spent = false;

  const restart = () => { sum = 0; back = 0; speed = 0; most = 0; least = 0; since = 0; spent = false; };

  return function push({ dx, dy, at, heard, busy }: WheelPush): WheelAnswer {
    // Counted from when the last event was heard: a page that was held up makes a gap, but nobody rested.
    if (at - Math.max(last, heardLast) > REST_MS) { sideways = false; restart(); last = at - 16; }
    const across = Math.abs(dx), along = Math.abs(dy), passed = Math.max(1, at - last);
    last = Math.max(last, at);
    heardLast = heard;

    // Sideways from the first event that is; back to the page only on a clear scroll up or down.
    sideways = sideways ? !(along > 8 && along > across * 2) : across > along;
    const to = Math.sign(dx), forward = sideways && (!to || to === way || !way) ? across : 0;
    speed += (forward / passed - speed) * (1 - Math.exp(-passed / EVEN_MS));
    if (!sideways) return { taken: false, step: 0 };

    if (to && way && to !== way) {
      // The other way: a slip of the finger, until it has gone as far as a push.
      back += across;
      if (back <= STEP_PX) return { taken: true, step: 0 };
      const gone = back;
      restart();
      way = to;
      sum = gone;
    } else {
      way = to || way;
      back = 0;
      sum += forward;
    }

    if (spent) {
      most = Math.max(most, speed);
      if (speed <= least || speed > most / 2 && since === 0) { least = speed; since = 0; }
      else since += forward;
      // Only a scroll that has slowed down can be pushed again.
      if (!(least < most / 2 && speed > least * 2 + FASTER && since > STEP_PX)) return { taken: true, step: 0 };
      sum = since;
      spent = false;
    }
    if (sum <= STEP_PX || busy) return { taken: true, step: 0 };
    spent = true;
    most = speed;
    least = speed;
    since = 0;
    return { taken: true, step: way > 0 ? 1 : -1 };
  };
}
