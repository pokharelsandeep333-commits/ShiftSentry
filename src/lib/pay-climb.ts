import type { PayClimbStep } from "@/lib/dashboard-insights";

export type ClimbPoint = { t: number; cents: number };

/**
 * The week's pay as a line over time: flat between shifts, rising across each
 * one. Everything before now is earned; the rest is what the planned shifts
 * would add. A shift under way gets a point at now, so the line turns from
 * solid to dashed exactly where the earned figure stops.
 */
export function climbPoints(steps: PayClimbStep[], weekStart: number, weekEnd: number, now: number) {
  const points: ClimbPoint[] = [{ t: weekStart, cents: 0 }];
  let cents = 0;
  for (const step of steps) {
    const start = Date.parse(step.startsAt);
    const end = Date.parse(step.endsAt);
    points.push({ t: start, cents });
    if (start < now && now < end) points.push({ t: now, cents: cents + step.earnedNetCents });
    cents += step.earnedNetCents + step.plannedNetCents;
    points.push({ t: end, cents });
  }
  points.push({ t: weekEnd, cents });
  const split = points.findIndex((point) => point.t >= now);
  const earned = steps.reduce((total, step) => total + step.earnedNetCents, 0);
  if (split === -1) return { past: points, future: [] };
  if (points[split].t !== now) points.splice(split, 0, { t: now, cents: earned });
  return { past: points.slice(0, split + 1), future: points.slice(split) };
}

/** The pay at `t`, read off the line that `climbPoints` gives. */
export function climbCentsAt({ past, future }: { past: ClimbPoint[]; future: ClimbPoint[] }, t: number) {
  const points = [...past, ...future];
  const next = points.findIndex((point) => point.t >= t);
  if (next === -1) return points.at(-1)?.cents ?? 0;
  const to = points[next];
  const from = points[next - 1];
  if (!from || to.t === t || to.t === from.t) return to.cents;
  return Math.round(from.cents + (to.cents - from.cents) * (t - from.t) / (to.t - from.t));
}

/** What one bare figure takes up on a small phone's plot, as a percentage of its width and height. */
const LABEL_WIDTH = 19;
const LABEL_HEIGHT = 8;

/**
 * The labels that would land on another one on a phone, whose plot is a third
 * of a computer's. The next shift keeps its label first, then the latest days,
 * whose steps stand highest on the line.
 */
export function crowdedLabels<Label extends { left: number; bottom: number; isNext: boolean }>(labels: Label[]): Set<Label> {
  const kept: Label[] = [];
  const crowded = new Set<Label>();
  for (const label of [...labels].reverse().sort((a, b) => Number(b.isNext) - Number(a.isNext))) {
    if (kept.some((other) => Math.abs(other.left - label.left) < LABEL_WIDTH && Math.abs(other.bottom - label.bottom) < LABEL_HEIGHT)) crowded.add(label);
    else kept.push(label);
  }
  return crowded;
}
