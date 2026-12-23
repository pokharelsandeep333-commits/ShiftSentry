import { demoDashboardFor } from "./dashboard-demo";
import { summarizePayPeriods } from "./pay-period";
import type { DashboardData } from "./types";

export type PreviewJob = { id: string; name: string; color: string };

/** A fixed sample keeps both preview modes comparable and avoids using actual pay or shifts. */
export function dashboardPreviewData(jobs: PreviewJob[]): DashboardData {
  const now = new Date("2026-12-17T18:00:00Z");
  const demo = demoDashboardFor(now);
  const day = 86_400_000;
  const dateAfter = (iso: string, days: number) => new Date(Date.parse(iso) + days * day);
  const [next] = demo.upcomingShifts;
  const [previous] = demo.recentShifts;
  const historyJobs = jobs.length ? jobs : demo.jobs;
  const series = historyJobs.map((job) => ({ ...job, key: `job-${job.id}` }));
  return {
    ...demo,
    upcomingShifts: Array.from({ length: 4 }, (_, index) => ({
      ...next, id: `preview-next-${index}`, startsAt: dateAfter(next.startsAt, index * 2).toISOString(),
      endsAt: dateAfter(next.endsAt, index * 2).toISOString(),
    })),
    recentShifts: Array.from({ length: 10 }, (_, index) => ({
      ...previous, id: `preview-recent-${index}`, startsAt: dateAfter(previous.startsAt, -index * 2).toISOString(),
      endsAt: dateAfter(previous.endsAt, -index * 2).toISOString(),
    })),
    monthlyJobAllocation: {
      series,
      months: demo.monthlyJobAllocation.months.map(({ key, label }, month) => ({
        key, label,
        netCents: Object.fromEntries(series.map((job, index) => [job.key, 4_500 + (month * 1_123 + index * 1_351) % 8_000])),
        loggedMinutes: Object.fromEntries(series.map((job, index) => [job.key, 180 + (month * 73 + index * 83) % 360])),
      })),
    },
    payPeriods: summarizePayPeriods({
      now,
      timeZone: demo.viewer.timeZone,
      jobs: [{ ...demo.jobs[0], schedule: { kind: "monthly_day", monthDay: 1, paydayOffsetDays: 5 } }],
      shifts: demo.recentShifts.map((shift) => ({
        ...shift, startsAt: new Date(shift.startsAt), endsAt: new Date(shift.endsAt),
        unpaidBreakMinutes: 0, hourlyRateCents: 1_250, taxRateBasisPoints: 1_200, deductions: [],
      })),
    }),
  };
}
