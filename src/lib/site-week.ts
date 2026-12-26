/**
 * The example week as the new landing plays it: which shift falls when, what
 * each job keeps an hour, and the words for hours and times. Illustrative, but
 * the arithmetic is the product's, and `site-week.test.ts` checks it against
 * `welcome-week.ts` (the same two jobs and four shifts) and `calculateEarnings`.
 *
 * Hours are counted from Monday at midnight. No server code: the landing's
 * motion runs this in the browser on every frame.
 */
export const EXAMPLE_COLORS = { desk: "#6b9bff", cafe: "#32d583" } as const;

export type SiteJob = { name: string; color: string; netCentsPerHour: number; limitHours: number | null; plannedHours: number };
export const SITE_JOBS: readonly [SiteJob, SiteJob] = [
  { name: "Campus desk", color: EXAMPLE_COLORS.desk, netCentsPerHour: 1_100, limitHours: 12, plannedHours: 11 },
  { name: "River café", color: EXAMPLE_COLORS.cafe, netCentsPerHour: 968, limitHours: null, plannedHours: 5 },
];
export const WEEK_LIMIT_HOURS = 20;
export const ALERT_PERCENT = 80;

export type SiteShift = { from: number; to: number; job: 0 | 1 };
/** Monday 9 to 1, Tuesday 4 to 9, Wednesday 12 to 4, Friday 2 to 5. */
export const SITE_SHIFTS: readonly SiteShift[] = [
  { from: 9, to: 13, job: 0 },
  { from: 40, to: 45, job: 1 },
  { from: 60, to: 64, job: 0 },
  { from: 110, to: 113, job: 0 },
];
/** The one the visitor gets to change: Saturday, 10 to 3, at the café. An hour too long. */
export const SATURDAY: SiteShift = { from: 130, to: 135, job: 1 };
export const SATURDAY_STARTS = 120;

/** The climb of the week's pay as points of a 1000 by 100 picture: 94 is nothing, 14 is all of it. */
export const PAY_CLIMB: readonly (readonly [number, number])[] = [[0, 94], [53.57, 94], [77.38, 77.09], [238.1, 77.09], [267.86, 58.48], [357.14, 58.48], [380.95, 41.57], [654.76, 41.57], [672.62, 28.88], [773.81, 28.88], [797.62, 14], [1000, 14]];
/** With Saturday cut to the four hours that fit. */
export const PAY_CLIMB_CENTS = 20_812;
/** How far along the climb Friday's planned shift begins: before it, the money is earned. */
export const PAY_CLIMB_NOW = 63.1;

export const toQuarter = (hours: number) => Math.round(hours * 4) / 4;

/** 4.25 as "4h 15m", in parts, so the unit can be drawn smaller. */
export function durationParts(hours: number): [number, "h" | "m"][] {
  const minutes = Math.round(hours * 60);
  const whole = Math.floor(minutes / 60), rest = minutes % 60;
  const parts: [number, "h" | "m"][] = [];
  if (whole || !rest) parts.push([whole, "h"]);
  if (rest) parts.push([rest, "m"]);
  return parts;
}
export const duration = (hours: number) => durationParts(hours).map(([value, unit]) => `${value}${unit}`).join(" ");

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** An hour of the week as a clock time, with its day in front if asked. */
export function clockTime(hours: number, withDay = false) {
  const minutes = Math.round(hours * 60);
  const day = DAYS[Math.min(6, Math.max(0, Math.floor(minutes / 1440)))];
  const inDay = ((minutes % 1440) + 1440) % 1440;
  const hour = Math.floor(inDay / 60), minute = inDay % 60;
  return `${withDay ? `${day} ` : ""}${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;
export const netCents = (hours: number, job: 0 | 1) => Math.round(Math.round(hours * 60) * SITE_JOBS[job].netCentsPerHour / 60);

export type WeekNumbers = { hours: number; cents: number; shifts: number; percent: number; tone: "none" | "warn" | "bad"; overWeek: boolean; overJob: boolean; saturdayHours: number; jobHours: number };

/**
 * The week so far: `worked` hours of each of the four shifts, and the Saturday
 * shift if it is there. Refused past a limit, never on it, as the database does.
 */
export function weekNumbers(worked: readonly number[], saturday: SiteShift | null): WeekNumbers {
  let hours = 0, cents = 0, shifts = 0;
  worked.forEach((raw, index) => {
    const each = toQuarter(raw);
    hours += each;
    cents += netCents(each, SITE_SHIFTS[index].job);
    if (each > 0) shifts++;
  });
  const saturdayHours = saturday ? toQuarter(saturday.to - saturday.from) : 0;
  const job = saturday?.job ?? 1;
  if (saturdayHours > 0) shifts++;
  hours += saturdayHours;
  cents += netCents(saturdayHours, job);
  const { limitHours, plannedHours } = SITE_JOBS[job];
  const jobHours = plannedHours + saturdayHours;
  const overWeek = hours > WEEK_LIMIT_HOURS;
  const overJob = saturday !== null && limitHours !== null && jobHours > limitHours;
  const percent = Math.round(hours / WEEK_LIMIT_HOURS * 100);
  return { hours, cents, shifts, percent, overWeek, overJob, saturdayHours, jobHours, tone: percent >= 100 || overJob ? "bad" : percent >= ALERT_PERCENT ? "warn" : "none" };
}

/** Why Saturday can't be saved, in the app's own words, or null when it fits. The week's limit is checked first. */
export function refusal(numbers: WeekNumbers): string | null {
  if (numbers.overWeek) return `This shift puts that week at ${duration(numbers.hours)}, over your ${WEEK_LIMIT_HOURS}h weekly limit.`;
  if (numbers.overJob) return `This shift puts ${SITE_JOBS[0].name} at ${duration(numbers.jobHours)} that week, over its ${SITE_JOBS[0].limitHours}h limit.`;
  return null;
}
