import { formatInTimeZone } from "date-fns-tz";
import { buildEarningsReport } from "@/lib/earnings-report";
import { calculateEarnings } from "@/lib/earnings";
import { countMilestones, type CountMilestone } from "@/lib/milestones";
import type { WorkedShift } from "@/lib/period-totals";
import { allocateShiftMinutes, paidMinutesWithin, weekStartDateFor } from "@/lib/time";
import type { MonthTotals } from "@/lib/types";

/**
 * "Your year in shifts": one calendar year in the viewer's zone, told in a few
 * figures. The totals are the earnings report's own (`buildEarningsReport`), so
 * the story, the Report tab and the Overview agree to the cent. Worked time
 * only, and archived jobs are left out by the read, as everywhere.
 */
export type StoryJob = { name: string; color: string; minutes: number; netCents: number };
export type StoryDay = { minutes: number; /** Index in `jobs` of the job most of the day went to. */ job: number };
export type YearStory = {
  year: number;
  /** The year is not over: the figures can still grow. */
  soFar: boolean;
  minutes: number;
  shifts: number;
  earnings: { grossCents: number; netCents: number };
  /** Most hours first. */
  jobs: StoryJob[];
  /** Local date to what was worked on it. Days without work are not listed. */
  days: Record<string, StoryDay>;
  /** 0 is Sunday. The weekday worked most often, or null when two tie. */
  weekday: number | null;
  month: { key: string; minutes: number } | null;
  /** The week with the most hours. `days` are its seven days in order, cut at the year's ends. */
  week: { start: string; minutes: number; netCents: number; days: StoryDay[] } | null;
  longest: { startsAt: string; endsAt: string; minutes: number; job: number } | null;
  milestones: CountMilestone[];
  /** One entry per dot, in the order the hours were worked: the job it belongs to. */
  dots: number[];
  /** How many hours one dot stands for. */
  dotHours: number;
};

/** The part of a story its dots are drawn from. */
export type YearDots = Pick<YearStory, "year" | "dots" | "dotHours"> & { jobs: Pick<StoryJob, "color">[] };

/** More dots than this stop being countable, and slow a phone down. */
export const MAX_DOTS = 2400;

const nextDay = (day: string) => new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export function buildYearStory({ year, shifts, before, now, timeZone, weekStartsOn }: {
  year: number;
  shifts: readonly WorkedShift[];
  /** Shifts finished, and minutes worked, before the year began. */
  before: { shifts: number; minutes: number };
  now: Date;
  timeZone: string;
  weekStartsOn: number;
}): YearStory | null {
  const report = buildEarningsReport({ year, shifts: [...shifts], now, timeZone });
  if (report.total.minutes === 0) return null;

  const jobs = [...report.jobs].sort((left, right) => right.minutes - left.minutes || right.earnings.netCents - left.earnings.netCents || left.name.localeCompare(right.name));
  const jobIndex = new Map(jobs.map((job, index) => [job.id, index]));
  const inYear = (day: string) => day.startsWith(`${year}-`);
  const byDay = new Map<string, Map<number, number>>();
  const weeks = new Map<string, { minutes: number; netCents: number }>();
  const slices: { job: number; minutes: number }[] = [];
  // Minutes of a shift over New Year that belong to the year before.
  let minutesBeforeInShift = 0;
  let shiftCount = 0;
  let longest: YearStory["longest"] = null;
  const finished: { endsAt: Date; minutes: number }[] = [];

  for (const shift of [...shifts].sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime())) {
    if (shift.startsAt >= now) continue;
    const job = jobIndex.get(shift.jobId);
    if (job === undefined) continue;
    const startsInYear = inYear(formatInTimeZone(shift.startsAt, timeZone, "yyyy-MM-dd"));
    if (startsInYear) shiftCount += 1;
    if (shift.endsAt <= now) {
      const minutes = paidMinutesWithin(shift, shift.startsAt, shift.endsAt);
      if (inYear(formatInTimeZone(shift.endsAt, timeZone, "yyyy-MM-dd"))) finished.push({ endsAt: shift.endsAt, minutes });
      if (startsInYear && minutes > (longest?.minutes ?? 0)) longest = { startsAt: shift.startsAt.toISOString(), endsAt: shift.endsAt.toISOString(), minutes, job };
    }
    for (const { date, minutes } of allocateShiftMinutes(shift, timeZone, shift.startsAt, shift.endsAt < now ? shift.endsAt : now)) {
      if (!inYear(date)) {
        if (date < `${year}-01-01`) minutesBeforeInShift += minutes;
        continue;
      }
      const day = byDay.get(date) ?? new Map<number, number>();
      day.set(job, (day.get(job) ?? 0) + minutes);
      byDay.set(date, day);
      const start = weekStartDateFor(new Date(`${date}T12:00:00Z`), "UTC", weekStartsOn);
      const week = weeks.get(start) ?? { minutes: 0, netCents: 0 };
      week.minutes += minutes;
      week.netCents += calculateEarnings(minutes, shift).netCents;
      weeks.set(start, week);
      slices.push({ job, minutes });
    }
  }

  const days: Record<string, StoryDay> = {};
  const weekdays = Array.from({ length: 7 }, () => 0);
  for (const [date, work] of byDay) {
    const minutes = Array.from(work.values()).reduce((total, value) => total + value, 0);
    if (minutes === 0) continue;
    days[date] = { minutes, job: Array.from(work).sort((left, right) => right[1] - left[1])[0][0] };
    weekdays[new Date(`${date}T12:00:00Z`).getUTCDay()] += 1;
  }
  const most = Math.max(...weekdays);
  const best = Array.from(weeks).sort(([leftStart, left], [rightStart, right]) => right.minutes - left.minutes || rightStart.localeCompare(leftStart))[0];
  const weekDays: StoryDay[] = [];
  if (best) for (let day = best[0]; weekDays.length < 7; day = nextDay(day)) weekDays.push(days[day] ?? { minutes: 0, job: 0 });
  const month = report.months.reduce<YearStory["month"]>((top, { key, minutes }) => minutes > (top?.minutes ?? 0) ? { key, minutes } : top, null);

  const dotHours = Math.max(1, Math.ceil(report.total.minutes / 60 / MAX_DOTS));
  return {
    year,
    soFar: Number(formatInTimeZone(now, timeZone, "yyyy")) === year,
    minutes: report.total.minutes,
    shifts: shiftCount,
    earnings: { grossCents: report.total.earnings.grossCents, netCents: report.total.earnings.netCents },
    jobs: jobs.map((job) => ({ name: job.name, color: job.color, minutes: job.minutes, netCents: job.earnings.netCents })),
    days,
    weekday: weekdays.filter((count) => count === most).length === 1 ? weekdays.indexOf(most) : null,
    month,
    week: best ? { start: best[0], ...best[1], days: weekDays } : null,
    longest,
    milestones: countMilestones({ shifts: before.shifts, minutes: before.minutes - minutesBeforeInShift }, finished),
    dots: dotsOf(slices, dotHours * 60),
    dotHours,
  };
}

/** A dot for every full hour as it was completed, so the dots of a job come to its hours give or take one. */
function dotsOf(slices: readonly { job: number; minutes: number }[], size: number) {
  const dots: number[] = [];
  // Rounded to the nearest hour: the first dot is earned half an hour in.
  let done = Math.floor(size / 2);
  for (const { job, minutes } of slices) {
    done += minutes;
    while (done >= size) {
      dots.push(job);
      done -= size;
    }
  }
  return dots;
}

/** Enough work for a story: less than this is a page of ones. */
export const STORY_MINUTES = 10 * 60;

/** The year that ended last, through January: its story is whole, so the Overview opens with it once. Null the rest of the year. */
export function finishedYear(now: Date, timeZone: string): number | null {
  const [year, month] = formatInTimeZone(now, timeZone, "yyyy-M").split("-").map(Number);
  return month === 1 ? year - 1 : null;
}

/**
 * The year whose story the Overview points to: this one from the middle of
 * December, last year's through January, and nothing the rest of the year. The
 * Report tab has every year's at any time.
 */
export function storyOnOffer(months: readonly MonthTotals[], now: Date, timeZone: string): number | null {
  const [year, month, day] = formatInTimeZone(now, timeZone, "yyyy-M-d").split("-").map(Number);
  const offered = month === 12 && day >= 15 ? year : finishedYear(now, timeZone);
  if (offered === null) return null;
  const minutes = months.filter(({ key }) => key.startsWith(`${offered}-`)).reduce((total, entry) => total + entry.minutes, 0);
  return minutes >= STORY_MINUTES ? offered : null;
}
