import { adoptableShift } from "@/lib/shift-timer";
import type { WeekMeterSource } from "@/lib/week-meter";

/**
 * The jobs in the phone's plus sheet, each with the one thing worth knowing
 * before clocking in: the shift it would pick up, else the hours left this
 * week, else the hours so far when nothing limits them.
 */
export type QuickAddRow = {
  id: string;
  name: string;
  color: string;
  note: { kind: "planned"; until: string } | { kind: "left"; minutes: number } | { kind: "week"; minutes: number };
  /** The same ladder as the header and the weekly limit card: amber from 80%, coral at the limit. */
  tone: "calm" | "warning" | "danger";
};

type Source = Pick<WeekMeterSource, "jobs" | "limitMinutes" | "clockJobs" | "openShifts">;

/**
 * Hours left is the smaller of what the job's own weekly limit and the overall
 * one leave, because a shift has to fit under both. Planned shifts count as
 * used, as they do in the header, so the two never disagree.
 */
export function quickAddRows({ jobs, limitMinutes, clockJobs, openShifts }: Source, now: Date): QuickAddRow[] {
  const minutesOf = new Map(jobs.map((job) => [job.id, job.usedMinutes + job.scheduledMinutes]));
  const weekMinutes = [...minutesOf.values()].reduce((total, minutes) => total + minutes, 0);
  const shifts = openShifts.map((shift) => ({ ...shift, startsAt: new Date(shift.startsAt), endsAt: new Date(shift.endsAt) }));

  return clockJobs.map(({ id, name, color, limitMinutes: jobLimit }) => {
    const minutes = minutesOf.get(id) ?? 0;
    // Clocking in here takes up this shift, whose hours are already counted.
    const adoption = adoptableShift(shifts, id, now);
    if (adoption?.sameJob) return { id, name, color, note: { kind: "planned", until: adoption.shift.endsAt.toISOString() }, tone: "calm" };

    const limits = [{ limit: jobLimit, used: minutes }, { limit: limitMinutes, used: weekMinutes }]
      .flatMap(({ limit, used }) => (limit === null ? [] : [{ limit, left: Math.max(0, limit - used) }]))
      .sort((a, b) => a.left - b.left);
    const tightest = limits[0];
    if (!tightest) return { id, name, color, note: { kind: "week", minutes }, tone: "calm" };
    const tone = tightest.left === 0 ? "danger" : tightest.left <= tightest.limit * 0.2 ? "warning" : "calm";
    return { id, name, color, note: { kind: "left", minutes: tightest.left }, tone };
  });
}
