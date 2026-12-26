import assert from "node:assert/strict";
import test from "node:test";
import { sidewaysWheel } from "./sideways-wheel";

type Move = { at: number; dx: number; dy?: number };
type Heard = Move & { heard: number };

/** One flick of a trackpad: a push up to `top` pixels a frame, then a tail that fades, never quite level. */
function flick(from: number, { way = 1, slope = 0.12, top = 48, fade = 0.945 } = {}): Move[] {
  const speeds = [0.12, 0.3, 0.55, 0.8, 0.95, 1].map((part) => part * top);
  for (let speed = top * fade; speed > 1; speed *= fade) speeds.push(speed);
  return speeds.map((dx, index) => ({ at: from + index * 16, dx: dx * way, dy: dx * slope }));
}
/** Fingers that stay down and keep moving: `speeds` are pixels a frame, one for each 16 ms. */
const drag = (from: number, speeds: number[]): Move[] => speeds.map((dx, index) => ({ at: from + index * 16, dx }));
const early = (moves: Move[], until: number) => moves.filter(({ at }) => at < until);

/** What a page hears that is held up from `from` to `to`: the first event late, and the rest added up into one. */
function heldUp(moves: Move[], from: number, to: number): Heard[] {
  const waiting = moves.filter(({ at }) => at >= from && at < to), [first, ...rest] = waiting;
  const heard: Heard[] = early(moves, from).map((move) => ({ ...move, heard: move.at }));
  if (first) heard.push({ ...first, heard: to });
  if (rest.length) heard.push({ at: rest[rest.length - 1].at, dx: rest.reduce((sum, { dx }) => sum + dx, 0), dy: rest.reduce((sum, { dy = 0 }) => sum + dy, 0), heard: to + 1 });
  for (const move of moves) if (move.at >= to) heard.push({ ...move, heard: Math.max(move.at, to + 2) });
  return heard;
}

/** Plays scrolls into a control that shows each step for `showing` ms, and gives back what it did. */
function play(events: (Move | Heard)[], showing = 860) {
  const push = sidewaysWheel();
  let until = -Infinity;
  const steps: number[] = [], loose: number[] = [];
  for (const event of events) {
    const { at, dx, dy = 0 } = event, heard = "heard" in event ? event.heard : at;
    const { taken, step } = push({ dx, dy, at, heard, busy: heard < until });
    if (!taken) loose.push(at);
    if (step) { assert.ok(heard >= until, "a step never cuts off the one before"); steps.push(step); until = heard + showing; }
  }
  return { steps, loose };
}

test("one flick is one step, tail and all", () => {
  assert.deepEqual(play(flick(0)), { steps: [1], loose: [] });
  assert.deepEqual(play(flick(0, { way: -1, slope: 0.4 })), { steps: [-1], loose: [] });
});

test("the tail is still one step when showing it is quick", () => {
  assert.deepEqual(play(flick(0), 300).steps, [1]);
});

test("one flick is one step however hard it is and however long it fades", () => {
  for (const top of [16, 30, 48, 80, 120, 200, 320]) for (const fade of [0.9, 0.945, 0.97, 0.985]) {
    assert.deepEqual(play(flick(0, { top, fade })).steps, [1], `top ${top}, fade ${fade}`);
  }
});

test("one flick is one step when the page is held up while the color changes", () => {
  for (const top of [30, 48, 90, 160]) for (const fade of [0.945, 0.97]) for (const from of [40, 70, 100, 160, 300, 850]) for (const length of [60, 120, 200, 320, 500]) {
    assert.deepEqual(play(heldUp(flick(0, { top, fade }), from, from + length)).steps, [1], `top ${top}, fade ${fade}, held up at ${from} for ${length}`);
  }
});

test("fingers that speed up, slow down or stay on are still one step", () => {
  assert.deepEqual(play(drag(0, Array.from({ length: 40 }, (_, index) => 10 + index * 3))).steps, [1], "speeding up");
  assert.deepEqual(play(drag(0, Array.from({ length: 150 }, () => 14))).steps, [1], "a slow, steady drag");
  assert.deepEqual(play(drag(0, Array.from({ length: 100 }, (_, index) => 26 + 9 * Math.sin(index / 5)))).steps, [1], "an uneven one");
});

test("a tail that comes in lumps is still one step", () => {
  const lumps = flick(0).map((move, index) => ({ ...move, dx: move.dx * (index % 3 === 0 ? 3 : 0) }));
  assert.deepEqual(play(lumps).steps, [1]);
});

test("a finger that slips back or down for a moment is still one step", () => {
  const back = flick(0).map((move, index) => (index === 14 || index === 22 ? { ...move, dx: -3 } : move));
  assert.deepEqual(play(back).steps, [1]);
  const down = flick(0).map((move, index) => (index === 10 ? { ...move, dx: 2, dy: 14 } : move));
  assert.deepEqual(play(down).steps, [1]);
});

test("a second flick is a second step, during the first one's tail or after it", () => {
  assert.deepEqual(play([...flick(0), ...flick(2000)]).steps, [1, 1]);
  assert.deepEqual(play([...early(flick(0), 500), ...flick(510)]).steps, [1, 1]);
  assert.deepEqual(play([...early(flick(0), 900), ...flick(910, { top: 30 })]).steps, [1, 1]);
});

test("turning back is a step back", () => {
  assert.deepEqual(play([...early(flick(0), 500), ...flick(510, { way: -1 })]).steps, [1, -1]);
});

test("a wheel rolled without a stop is one step, and each roll after a rest is another", () => {
  const roll = (from: number) => Array.from({ length: 4 }, (_, index) => ({ at: from + index * 90, dx: 100 }));
  assert.deepEqual(play(roll(0)).steps, [1]);
  assert.deepEqual(play([...roll(0), ...roll(1300), ...roll(2600)]).steps, [1, 1, 1]);
});

test("scrolling the page is left alone", () => {
  const down = Array.from({ length: 30 }, (_, index) => ({ at: index * 16, dx: 3, dy: 40 }));
  const { steps, loose } = play(down);
  assert.deepEqual(steps, []);
  assert.equal(loose.length, down.length);
});

test("a clear scroll down after a sideways one goes to the page", () => {
  const { loose } = play([...early(flick(0), 300), { at: 316, dx: 2, dy: 40 }, { at: 332, dx: 0, dy: 60 }]);
  assert.deepEqual(loose, [316, 332]);
});

test("a nudge is no step", () => {
  assert.deepEqual(play([{ at: 0, dx: 20 }, { at: 16, dx: 30 }, { at: 400, dx: 60 }]).steps, []);
});
