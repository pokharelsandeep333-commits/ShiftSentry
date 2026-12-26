import assert from "node:assert/strict";
import test from "node:test";
import { sidewaysWheel } from "./sideways-wheel";

/** One flick of a trackpad: a short push, then a tail that fades for about a second, never quite level. */
const FLICK = [6, 14, 26, 38, 46, 48];
for (let speed = 46; speed > 1; speed *= 0.945) FLICK.push(speed);

/** Plays scrolls into a control that shows each step for `showing` ms, and gives back what it did. */
function play(events: { at: number; dx: number; dy?: number }[], showing = 860) {
  const push = sidewaysWheel();
  let until = -Infinity;
  const steps: number[] = [], loose: number[] = [];
  for (const { at, dx, dy = 0 } of events) {
    const { taken, step } = push({ dx, dy, at, busy: at < until });
    if (!taken) loose.push(at);
    if (step) { assert.ok(at >= until, "a step never cuts off the one before"); steps.push(step); until = at + showing; }
  }
  return { steps, loose };
}
const flick = (from: number, way = 1, slope = 0.12) => FLICK.map((dx, index) => ({ at: from + index * 16, dx: dx * way, dy: dx * slope }));

test("one flick is one step, tail and all", () => {
  assert.deepEqual(play(flick(0)), { steps: [1], loose: [] });
  assert.deepEqual(play(flick(0, -1, -0.4)), { steps: [-1], loose: [] });
});

test("the tail is still one step when showing it is quick", () => {
  assert.deepEqual(play(flick(0), 300).steps, [1]);
});

test("a second flick is a second step, during the first one's tail or after it", () => {
  assert.deepEqual(play([...flick(0), ...flick(2000)]).steps, [1, 1]);
  const early = flick(0).filter(({ at }) => at < 500);
  assert.deepEqual(play([...early, ...flick(510)]).steps, [1, 1]);
});

test("turning back is a step back", () => {
  const early = flick(0).filter(({ at }) => at < 500);
  assert.deepEqual(play([...early, ...flick(510, -1)]).steps, [1, -1]);
});

test("notches of a wheel step on, each once the last has been shown", () => {
  const notches = Array.from({ length: 17 }, (_, index) => ({ at: index * 120, dx: 100 }));
  assert.deepEqual(play(notches).steps, [1, 1, 1]);
});

test("scrolling the page is left alone", () => {
  const down = Array.from({ length: 30 }, (_, index) => ({ at: index * 16, dx: 3, dy: 40 }));
  const { steps, loose } = play(down);
  assert.deepEqual(steps, []);
  assert.equal(loose.length, down.length);
});

test("a clear scroll down after a sideways one goes to the page", () => {
  const early = flick(0).filter(({ at }) => at < 300);
  const { loose } = play([...early, { at: 316, dx: 2, dy: 40 }, { at: 332, dx: 0, dy: 60 }]);
  assert.deepEqual(loose, [316, 332]);
});

test("a nudge is no step", () => {
  assert.deepEqual(play([{ at: 0, dx: 20 }, { at: 16, dx: 30 }, { at: 400, dx: 60 }]).steps, []);
});
