import { NEAR, chance, type Dot, type Label, type Shape } from "@/components/year/dots";
import type { YearDots, YearStory } from "@/lib/year-story";

/**
 * Where the dots go on each slide. Pure arithmetic over the box the slide keeps
 * free for its picture, so a picture is drawn again for any size of window.
 *
 * The pool is a little larger than the year when there was little work: the
 * extra dots stay hidden where a dot is an hour, and only help draw the year's
 * number at the end.
 */
export type Box = { x: number; y: number; width: number; height: number };
export type Palette = { ink: number; accent: number; onAccent: number; success: number; faint: number; jobs: number[] };
export type Scene = { stage: { width: number; height: number }; box: Box; /** Where the words are, for dots that go behind them. */ words: Box; story: YearStory; palette: Palette };
/** The scenes that need no more than the dots themselves. */
type DotScene = Omit<Scene, "story"> & { story: YearDots };

const SMALLEST_POOL = 700;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export const poolSize = (story: YearDots) => Math.max(story.dots.length, SMALLEST_POOL);
export const colorOf = (story: YearDots, palette: Palette, index: number) => palette.jobs[story.dots[index % story.dots.length]] ?? palette.accent;

const hidden = (x: number, y: number, color: number): Dot => ({ x, y, r: 0, color, alpha: 0 });

/** Only the real hours float about: with few of them each is larger. */
const looseSize = (stage: Scene["stage"], story: YearDots) => Math.min(22, Math.max(3, Math.sqrt(stage.width * stage.height / story.dots.length) * 0.13));

/**
 * The hours of the year at three depths, before they come together: most far
 * off, small and faint, and a few close by, large and out of focus. The nearer
 * a dot, the more it moves (`Dot.z`).
 */
export function adrift({ stage, story, palette }: Omit<DotScene, "box" | "words">): Shape {
  const r = looseSize(stage, story);
  // These pass in front of the card, so they stay few however long the year was.
  const near = Math.min(0.05, 40 / story.dots.length);
  return {
    push: 0.055,
    labels: [],
    dots: Array.from({ length: poolSize(story) }, (_, index) => {
      const x = chance(index, 5) * stage.width;
      const y = chance(index, 6) * stage.height;
      const color = colorOf(story, palette, index);
      if (index >= story.dots.length) return hidden(x, y, color);
      const plane = chance(index, 12);
      const size = 0.8 + chance(index, 7) * 0.5;
      if (plane < 0.6) return { x, y, r: r * 0.5 * size, color, alpha: 0.45, z: 0.3 };
      if (plane < 1 - near) return { x, y, r: r * 0.95 * size, color, alpha: 0.9, z: 0.8 };
      return { x, y, r: r * 2.6 * size, color, alpha: 0.5, z: NEAR + chance(index, 13) };
    }),
  };
}

/** Every dot for itself, all over the screen. */
export function scattered({ stage, words, story, palette }: DotScene): Shape {
  const size = poolSize(story);
  const r = looseSize(stage, story);
  return {
    floats: true,
    labels: [],
    dots: Array.from({ length: size }, (_, index) => {
      const x = chance(index, 5) * stage.width;
      const y = chance(index, 6) * stage.height;
      if (index >= story.dots.length) return hidden(x, y, palette.onAccent);
      const behind = x > words.x - 16 && x < words.x + words.width + 16 && y > words.y - 16 && y < words.y + words.height + 16;
      return { x, y, r: r * (0.6 + chance(index, 7) * 0.8), color: palette.onAccent, alpha: behind ? 0.07 : 0.14 + chance(index, 8) * 0.4 };
    }),
  };
}

/** A disc grown from the middle, like the rings of a tree. `order` says which place each dot takes. */
function disc(box: Box, count: number, order: (index: number) => number, paint: (index: number) => { color: number; alpha: number }, size: number): Dot[] {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const step = Math.min(Math.min(box.width, box.height) / 2 / Math.sqrt(count + 1), 34);
  return Array.from({ length: size }, (_, index) => {
    if (index >= count) return hidden(cx, cy, paint(index % count).color);
    const place = order(index);
    const away = step * Math.sqrt(place + 0.5);
    return { x: cx + Math.cos(place * GOLDEN) * away, y: cy + Math.sin(place * GOLDEN) * away, r: step * 0.7, ...paint(index) };
  });
}

/** The year from its first hour in the middle to its last on the rim. */
export function rings({ box, story, palette }: Scene): Shape {
  return { labels: [], dots: disc(box, story.dots.length, (index) => index, (index) => ({ color: colorOf(story, palette, index), alpha: 1 }), poolSize(story)) };
}

/** The same disc with the top job gathered in the middle and the others around it. */
export function topJob({ box, story }: Scene, ink: number): Shape {
  const places = story.dots.map((job, index) => ({ job, index })).sort((left, right) => left.job - right.job || left.index - right.index);
  const place = new Map(places.map(({ index }, at) => [index, at]));
  return { labels: [], dots: disc(box, story.dots.length, (index) => place.get(index)!, (index) => ({ color: ink, alpha: story.dots[index] === 0 ? 1 : 0.24 }), poolSize(story)) };
}

/** A block of dots: the part of the pay that was kept in green, the rest grey. */
export function kept({ box, story, palette }: Scene): Shape {
  const count = story.dots.length;
  const share = story.earnings.grossCents > 0 ? story.earnings.netCents / story.earnings.grossCents : 1;
  const cell = Math.min(Math.sqrt(box.width * box.height / count), 30);
  let columns = Math.max(1, Math.floor(box.width / cell));
  while (Math.ceil(count / columns) * (box.width / columns) > box.height && columns < count) columns += 1;
  const step = Math.min(box.width / columns, 30);
  const rows = Math.ceil(count / columns);
  const left = box.x + (box.width - columns * step) / 2;
  const top = box.y + (box.height - rows * step) / 2;
  const green = Math.round(count * share);
  return {
    labels: [],
    dots: Array.from({ length: poolSize(story) }, (_, index) => {
      const at = index % count;
      const x = left + (at % columns + 0.5) * step;
      const y = top + (Math.floor(at / columns) + 0.5) * step;
      return index >= count ? hidden(x, y, palette.success) : { x, y, r: step * 0.38, color: at < green ? palette.success : palette.faint, alpha: 1 };
    }),
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The year as a calendar: a column a week, a dot a day, larger the longer the day. The year is cut in halves or thirds under each other when that makes the days larger. */
export function calendar({ box, story, palette }: Scene, weekStartsOn: number): Shape {
  const first = Date.UTC(story.year, 0, 1);
  const length = (Date.UTC(story.year + 1, 0, 1) - first) / 86_400_000;
  const lead = (new Date(first).getUTCDay() - weekStartsOn + 7) % 7;
  const weeks = Math.ceil((lead + length) / 7);
  const gap = 22;
  const [step, parts] = [1, 2, 3]
    .map((rows) => [Math.min(box.width / Math.ceil(weeks / rows), (box.height - (24 + gap) * rows + gap) / (7 * rows), 34), rows])
    .reduce((best, one) => one[0] > best[0] * 1.05 ? one : best);
  const perPart = Math.ceil(weeks / parts);
  const left = box.x + (box.width - perPart * step) / 2;
  const height = parts * (7 * step + 24) + gap * (parts - 1);
  const top = box.y + (box.height - height) / 2 + 24;
  const longest = Math.max(...Object.values(story.days).map((day) => day.minutes));
  const spot = (day: number) => {
    const week = Math.floor((lead + day) / 7);
    const part = Math.floor(week / perPart);
    return { x: left + (week % perPart + 0.5) * step, y: top + part * (7 * step + 24 + gap) + ((lead + day) % 7 + 0.5) * step, top: top + part * (7 * step + 24 + gap) };
  };
  const labels: Label[] = MONTHS.map((text, month) => {
    // The first whole week of the month, so a name never sits over the month before.
    const at = spot(Math.min(length - 1, (Date.UTC(story.year, month, 1) - first) / 86_400_000 + 6));
    return { x: at.x - step / 2, y: at.top - 14, text, align: "left", size: step < 11 ? 10 : 12 };
  });
  return {
    labels,
    dots: Array.from({ length: poolSize(story) }, (_, index) => {
      const day = index % length;
      const { x, y } = spot(day);
      const worked = story.days[new Date(first + day * 86_400_000).toISOString().slice(0, 10)];
      if (index >= length) return hidden(x, y, palette.faint);
      return worked
        ? { x, y, r: step * (0.24 + 0.22 * Math.sqrt(worked.minutes / longest)), color: palette.jobs[worked.job], alpha: 1 }
        : { x, y, r: step * 0.13, color: palette.faint, alpha: 1 };
    }),
  };
}

/** The biggest week as seven stacks, a dot an hour. */
export function week({ box, story, palette }: Scene, names: string[], hours: (minutes: number) => string): Shape {
  const days = story.week!.days;
  const counts = days.map((day) => Math.round(day.minutes / 60) || (day.minutes > 0 ? 1 : 0));
  const highest = Math.max(...counts, 1);
  const column = box.width / 7;
  const step = Math.min((box.height - 56) / highest, column * 0.62, 46);
  const floor = box.y + box.height - 30 - Math.max(0, (box.height - 56 - highest * step) / 2);
  const targets = counts.flatMap((count, day) => Array.from({ length: count }, (_, at) => ({ x: box.x + (day + 0.5) * column, y: floor - (at + 0.5) * step, r: step * 0.42, color: palette.jobs[days[day].job], alpha: 1 })));
  return {
    labels: days.flatMap((day, index): Label[] => {
      const x = box.x + (index + 0.5) * column;
      return [{ x, y: floor + 18, text: names[index] }, ...(counts[index] ? [{ x, y: floor - counts[index] * step - 14, text: hours(day.minutes), size: column < 52 ? 10 : 12, strong: true }] : [])];
    }),
    dots: spread(targets, poolSize(story), (index) => colorOf(story, palette, index), { x: box.x + box.width / 2, y: floor }),
  };
}

/** The longest shift on a dial of 24 hours, midnight at the top, a dot every quarter of an hour. */
export function dial({ box, story, palette }: Scene, start: number, hours: [string, string, string, string], times: [string, string]): Shape {
  const { minutes, startsAt, endsAt, job } = story.longest!;
  const span = Math.max(minutes, (Date.parse(endsAt) - Date.parse(startsAt)) / 60_000);
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const radius = Math.min(box.width - 96, box.height - 64) / 2;
  const gap = 2 * Math.PI * radius / 96;
  const targets = Array.from({ length: 96 }, (_, quarter) => {
    const after = (quarter * 15 + 7.5 - start + 1440) % 1440;
    const on = after < span;
    const angle = (quarter * 15 + 7.5) / 1440 * Math.PI * 2 - Math.PI / 2;
    return { at: on ? after : 1440 + quarter, dot: { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius, r: on ? Math.min(gap * 0.47, 11) : Math.min(gap * 0.2, 3), color: on ? palette.jobs[job] : palette.faint, alpha: 1 } };
  }).sort((left, right) => left.at - right.at).map(({ dot }) => dot);
  const away = radius + 22;
  const large = Math.min(34, radius * 0.24);
  return {
    labels: [
      { x: cx, y: cy - large * 0.85, text: times[0], size: large, strong: true },
      { x: cx, y: cy + large * 0.85, text: times[1], size: large, strong: true },
      { x: cx, y: cy - away, text: hours[0] },
      { x: cx + away - 6, y: cy, text: hours[1], align: "left" },
      { x: cx, y: cy + away, text: hours[2] },
      { x: cx - away + 6, y: cy, text: hours[3], align: "right" },
    ],
    dots: spread(targets, poolSize(story), (index) => colorOf(story, palette, index), { x: cx, y: cy }),
  };
}

/** Dropped from above, and lying where they fell. */
export function heap({ stage, story, palette }: Scene): Shape {
  const count = story.dots.length;
  const r = Math.min(11, Math.max(3.5, Math.sqrt(stage.width * stage.height * 0.16 / count / 4)));
  const columns = Math.max(1, Math.floor(stage.width / (r * 2)));
  const heights = Array.from({ length: columns }, () => 0);
  return {
    falls: true,
    labels: [],
    dots: Array.from({ length: poolSize(story) }, (_, index) => {
      const color = colorOf(story, palette, index);
      const wanted = Math.floor(chance(index, 9) * columns);
      // A dot rolls to the lowest place beside it, so the pile has no towers.
      let column = wanted;
      for (let near = Math.max(0, wanted - 3); near <= Math.min(columns - 1, wanted + 3); near += 1) if (heights[near] < heights[column]) column = near;
      const x = (column + 0.5) * (stage.width / columns);
      if (index >= count) return hidden(x, stage.height, color);
      heights[column] += 1;
      return { x: x + (heights[column] % 2 - 0.5) * r + (chance(index, 12) - 0.5) * r * 0.5, y: stage.height - (heights[column] - 0.5) * r * 1.8, r, color, alpha: 1 };
    }),
  };
}

/** The year, written in dots. */
export function numerals({ box, story, palette }: Omit<DotScene, "stage" | "words">): Shape {
  const size = poolSize(story);
  const text = String(story.year);
  const canvas = document.createElement("canvas");
  const width = canvas.width = Math.max(1, Math.round(box.width));
  const height = canvas.height = Math.max(1, Math.round(box.height));
  const paint = canvas.getContext("2d", { willReadFrequently: true })!;
  const font = (points: number) => `700 ${points}px "Outfit Variable", Outfit, sans-serif`;
  paint.font = font(100);
  const points = Math.min(100 * width / paint.measureText(text).width, height * 1.3);
  paint.font = font(points);
  paint.textAlign = "center";
  paint.textBaseline = "alphabetic";
  const measure = paint.measureText(text);
  paint.fillText(text, width / 2, height / 2 + (measure.actualBoundingBoxAscent - measure.actualBoundingBoxDescent) / 2);
  const { data } = paint.getImageData(0, 0, width, height);
  const places = (step: number) => {
    const found: { x: number; y: number }[] = [];
    for (let row = 0, y = step / 2; y < height; row += 1, y += step * 0.866) {
      for (let x = step / 2 + (row % 2) * step / 2; x < width; x += step) if (data[(Math.floor(y) * width + Math.floor(x)) * 4 + 3] > 128) found.push({ x: box.x + x, y: box.y + y });
    }
    return found;
  };
  // The closest spacing with no more places than dots, so no place stays empty; a few dots share one.
  let [low, high] = [2, 40];
  for (let tries = 0; tries < 12; tries += 1) {
    const middle = (low + high) / 2;
    if (places(middle).length > size) low = middle; else high = middle;
  }
  const found = places(high);
  return {
    labels: [],
    dots: Array.from({ length: size }, (_, index) => ({ ...found[Math.floor(index * found.length / size)] ?? { x: box.x, y: box.y }, r: high * 0.4, color: colorOf(story, palette, index), alpha: 1 })),
  };
}

/** Gives the picture's dots to dots from all over the pool. The rest shrink away toward `to`. */
function spread(targets: Dot[], size: number, color: (index: number) => number, to: { x: number; y: number }): Dot[] {
  const dots = Array.from({ length: size }, (_, index) => hidden(to.x + (chance(index, 10) - 0.5) * 160, to.y + (chance(index, 11) - 0.5) * 160, color(index)));
  targets.slice(0, size).forEach((target, at) => { dots[Math.floor(at * size / targets.length)] = target; });
  return dots;
}
