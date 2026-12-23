import { formatInTimeZone } from "date-fns-tz";
import { percentage, weekEndFor, weekStartFor } from "@/lib/time";
import type { LiveTimer } from "@/lib/shift-timer";

/**
 * The header's "this week" meter: the same planned total the dashboard's cap
 * card shows (logged plus scheduled, including archived work). The header says it
 * in words; the cap card draws it as one bar with a segment per job. Pure so it
 * can be tested; `getWeekMeter` in `dashboard.ts` feeds it.
 */

export type WeekMeterJob = { id: string; name: string; color: string; usedMinutes: number; scheduledMinutes: number };

export type WeekMeterSegment = { jobId: string; name: string; color: string; minutes: number; scheduled: boolean; widthPercent: number };

export type WeekMeter = {
  plannedMinutes: number;
  loggedMinutes: number;
  limitMinutes: number | null;
  /** Of the limit, rounded the way the dashboard rounds it. 0 with no limit. */
  percent: number;
  /** The dashboard's ladder: amber from 80%, coral at the limit. */
  tone: "calm" | "warning" | "danger";
  /** Logged segments first, then scheduled, each in job order. */
  segments: WeekMeterSegment[];
};

export type WeekMeterShift = { jobId: string; startsAt: Date; endsAt: Date };

/** A job that can be clocked into: every active one, with or without hours this week. */
export type ClockJob = { id: string; name: string; color: string; limitMinutes: number | null };
/** One of this week's shifts that has not ended yet, as sent to the browser. */
export type OpenShift = { id: string; jobId: string; startsAt: string; endsAt: string };

/**
 * What the header meter is drawn from: the server's per-job minutes for the
 * week, the moment they were counted, and any running timer, which the shell
 * folds in as it ticks (`liveWeekJobs` in shift-timer.ts) before `buildWeekMeter`.
 * `clockJobs` and `openShifts` are for the phone's plus button (quick-add.ts),
 * so its figures are the header's and are kept fresh with them.
 */
export type WeekMeterSource = { jobs: WeekMeterJob[]; limitMinutes: number | null; countedAt: string; timer: LiveTimer | null; timeZone: string; weekStartsOn: number; clockJobs: ClockJob[]; openShifts: OpenShift[] };

/**
 * Whether the week as counted later says anything the one on screen does not:
 * hours added, moved or started elsewhere, a clock started or stopped on
 * another device, a new limit, or simply a new day.
 */
export function weekMeterChanged(shown: WeekMeterSource, latest: WeekMeterSource) {
  const says = ({ jobs, limitMinutes, countedAt, timer, timeZone, weekStartsOn }: WeekMeterSource) => JSON.stringify([
    formatInTimeZone(countedAt, timeZone, "yyyy-MM-dd"), timeZone, weekStartsOn, limitMinutes,
    timer && [timer.jobId, timer.startedAt, timer.adopted?.shiftId, timer.adopted?.startsAt, timer.adopted?.endsAt],
    jobs.filter((job) => job.usedMinutes + job.scheduledMinutes > 0).map((job) => [job.id, job.name, job.color, job.usedMinutes, job.scheduledMinutes]).sort(),
  ]);
  return says(shown) !== says(latest);
}

/**
 * Minutes per job inside the week that contains `now`, rounded per shift
 * after clipping to the week, as in the weekly-limit trigger. A shift already
 * started counts as logged.
 */
export function allocateWeekMinutes<J extends { id: string }>(jobs: J[], shifts: WeekMeterShift[], now: Date, timeZone: string, weekStartsOn: number): (J & { usedMinutes: number; scheduledMinutes: number })[] {
  const weekStart = weekStartFor(now, timeZone, weekStartsOn).getTime();
  const weekEnd = weekEndFor(now, timeZone, weekStartsOn).getTime();
  const totals = jobs.map((job) => ({ ...job, usedMinutes: 0, scheduledMinutes: 0 }));
  const lookup = new Map(totals.map((job) => [job.id, job]));

  shifts.forEach((shift) => {
    const job = lookup.get(shift.jobId);
    if (!job) return;
    const from = Math.max(shift.startsAt.getTime(), weekStart);
    const to = Math.min(shift.endsAt.getTime(), weekEnd);
    if (to <= from) return;
    const minutes = Math.round((to - from) / 60_000);
    if (shift.startsAt > now) job.scheduledMinutes += minutes;
    else job.usedMinutes += minutes;
  });
  return totals;
}

export type CapJob = WeekMeterJob & { archived: boolean };
export type CapShift = WeekMeterShift & { job: Pick<CapJob, "id" | "name" | "color" | "archived"> };

/** Cap usage follows every booked shift. Worked time stops at the snapshot instant. */
export function summarizeCapWeek(shifts: CapShift[], now: Date, timeZone: string, weekStartsOn: number, timerJob?: CapShift["job"]) {
  const jobs = new Map(shifts.map((shift) => [shift.jobId, shift.job]));
  if (timerJob) jobs.set(timerJob.id, timerJob);
  const start = weekStartFor(now, timeZone, weekStartsOn).getTime();
  const end = Math.min(now.getTime(), weekEndFor(now, timeZone, weekStartsOn).getTime());
  const workedMinutes = shifts.reduce((total, shift) => {
    const elapsed = Math.min(end, shift.endsAt.getTime()) - Math.max(start, shift.startsAt.getTime());
    return total + Math.max(0, Math.round(elapsed / 60_000));
  }, 0);
  return { jobs: allocateWeekMinutes([...jobs.values()], shifts, now, timeZone, weekStartsOn), workedMinutes };
}

export function buildWeekMeter(jobs: WeekMeterJob[], limitMinutes: number | null): WeekMeter {
  const loggedMinutes = jobs.reduce((total, job) => total + job.usedMinutes, 0);
  const plannedMinutes = loggedMinutes + jobs.reduce((total, job) => total + job.scheduledMinutes, 0);
  const percent = percentage(plannedMinutes, limitMinutes);
  // The bar's full width is the limit, or the planned total once it is past
  // the limit, so an overrun still fits and the limit tick moves left of the end.
  const scale = Math.max(limitMinutes ?? 0, plannedMinutes);
  const width = (minutes: number) => (scale ? (minutes / scale) * 100 : 0);

  const segments: WeekMeterSegment[] = [
    ...jobs.filter((job) => job.usedMinutes > 0).map((job) => ({ jobId: job.id, name: job.name, color: job.color, minutes: job.usedMinutes, scheduled: false, widthPercent: width(job.usedMinutes) })),
    ...jobs.filter((job) => job.scheduledMinutes > 0).map((job) => ({ jobId: job.id, name: job.name, color: job.color, minutes: job.scheduledMinutes, scheduled: true, widthPercent: width(job.scheduledMinutes) })),
  ];

  return { plannedMinutes, loggedMinutes, limitMinutes, percent, tone: !limitMinutes ? "calm" : percent >= 100 ? "danger" : percent >= 80 ? "warning" : "calm", segments };
}

/** Where the limit falls on the bar, as a percentage of its width. */
export function limitPosition(meter: WeekMeter) {
  if (!meter.limitMinutes) return null;
  return (meter.limitMinutes / Math.max(meter.limitMinutes, meter.plannedMinutes)) * 100;
}

export type JobLimitRow = {
  id: string;
  name: string;
  color: string;
  loggedMinutes: number;
  plannedMinutes: number;
  limitMinutes: number | null;
  percent: number;
  tone: WeekMeter["tone"];
  /** Worked and planned, as percentages of the bar (the limit, or the total once past it). */
  loggedWidth: number;
  scheduledWidth: number;
};

/**
 * One row per job for the shift log's current-week card: this week's worked
 * and planned minutes against that job's own weekly limit, on the same ladder
 * as the header meter (amber from 80%, coral at the limit). A job with no
 * limit and no time this week is left out; one with time but no limit is kept,
 * without a percentage, so its hours are still visible.
 */
export function buildJobLimitRows(jobs: (WeekMeterJob & { limitMinutes: number | null })[]): JobLimitRow[] {
  return jobs
    .filter((job) => job.limitMinutes !== null || job.usedMinutes + job.scheduledMinutes > 0)
    .map((job) => {
      const plannedMinutes = job.usedMinutes + job.scheduledMinutes;
      const percent = percentage(plannedMinutes, job.limitMinutes);
      const scale = Math.max(job.limitMinutes ?? 0, plannedMinutes);
      const width = (minutes: number) => (scale ? (minutes / scale) * 100 : 0);
      return {
        id: job.id,
        name: job.name,
        color: job.color,
        loggedMinutes: job.usedMinutes,
        plannedMinutes,
        limitMinutes: job.limitMinutes,
        percent,
        tone: !job.limitMinutes ? "calm" : percent >= 100 ? "danger" : percent >= 80 ? "warning" : "calm",
        loggedWidth: width(job.usedMinutes),
        scheduledWidth: width(job.scheduledMinutes),
      };
    });
}
