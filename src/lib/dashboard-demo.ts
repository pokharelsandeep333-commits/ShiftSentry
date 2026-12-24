import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type { DashboardData } from "@/lib/types";
import { buildDashboardInsights, recentCompletedShifts, type DashboardShift } from "@/lib/dashboard-insights";
import { addDays, summarizePayPeriods } from "@/lib/pay-period";
import { bucketWorkedShiftsByMonth, combineMonthTotals } from "@/lib/period-totals";
import { weekStartFor } from "@/lib/time";
import { allocateWeekMinutes } from "@/lib/week-meter";

const CAMPUS = { id: "job-campus", name: "Campus desk", color: "var(--primary-bright)" };
const CAFE = { id: "job-cafe", name: "River café", color: "#32d583" };

const sampleJobs = [
  { ...CAMPUS, weeklyLimitMinutes: 720, usedMinutes: 480, scheduledMinutes: 180, archived: false },
  { ...CAFE, weeklyLimitMinutes: null, usedMinutes: 300, scheduledMinutes: 0, archived: false },
];

/**
 * The current week is the landing page's example week (`EXAMPLE_WEEK` in
 * `src/lib/welcome-week.ts`), so the dashboard screenshots on the landing tell
 * the same story as the interactive card above them: a 20h limit, Campus desk
 * 8h worked plus a planned 3h Friday under its own 12h cap, River café 5h with
 * no cap, 16h in all. Pay is `calculateEarnings` per job at 12% tax, no
 * deductions ($155.00 gross, $136.40 net). The week card works out its own
 * warnings from these numbers. No viewer name: the greeting stands alone.
 */
export const demoDashboard: DashboardData = {
  ...buildDashboardInsights([], new Date("2026-10-21T23:00:00Z"), "America/Chicago", 0),
  recentShifts: [],
  viewer: { email: "demo@shiftsaas.app", name: null, timeZone: "America/Chicago", weekStartsOn: 0 },
  globalLimitMinutes: 1_200,
  activeBreakLabel: null,
  loggedMinutes: 780,
  scheduledMinutes: 180,
  jobs: sampleJobs,
  weekCap: { jobs: sampleJobs, workedMinutes: 780 },
  hasAnyShift: true,
  currentShift: null,
  // Dated by `demoDashboardFor`; a fixed date here went stale within a week.
  upcomingShifts: [],
  // The last six months mirror the monthly allocation below, so the card and
  // the chart agree; the two before sit behind the chart's window to give "all
  // time" something the six-month presets do not already cover. The keys and
  // labels here are placeholders: `demoDashboardFor` relabels them.
  totals: {
    week: {
      minutes: 780,
      earnings: { grossCents: 15_500, taxCents: 1_860, deductionCents: 0, netCents: 13_640 },
      jobs: [{ ...CAMPUS, taxCents: 1_200, netCents: 8_800, minutes: 480 }, { ...CAFE, taxCents: 660, netCents: 4_840, minutes: 300 }],
    },
    months: [
      { key: "2026-01", label: "Jan 2026", minutes: 1_120, earnings: { grossCents: 18_065, taxCents: 3_794, deductionCents: 771, netCents: 13_500 }, jobs: [{ ...CAMPUS, taxCents: 2_226, netCents: 7_920, minutes: 660 }, { ...CAFE, taxCents: 1_568, netCents: 5_580, minutes: 460 }] },
      { key: "2026-02", label: "Feb 2026", minutes: 1_180, earnings: { grossCents: 19_055, taxCents: 4_002, deductionCents: 813, netCents: 14_240 }, jobs: [{ ...CAMPUS, taxCents: 2_327, netCents: 8_280, minutes: 690 }, { ...CAFE, taxCents: 1_675, netCents: 5_960, minutes: 490 }] },
      { key: "2026-03", label: "Mar 2026", minutes: 1_230, earnings: { grossCents: 19_885, taxCents: 4_176, deductionCents: 849, netCents: 14_860 }, jobs: [{ ...CAMPUS, taxCents: 2_428, netCents: 8_640, minutes: 720 }, { ...CAFE, taxCents: 1_748, netCents: 6_220, minutes: 510 }] },
      { key: "2026-04", label: "Apr 2026", minutes: 1_300, earnings: { grossCents: 21_103, taxCents: 4_432, deductionCents: 901, netCents: 15_770 }, jobs: [{ ...CAMPUS, taxCents: 2_563, netCents: 9_120, minutes: 760 }, { ...CAFE, taxCents: 1_869, netCents: 6_650, minutes: 540 }] },
      { key: "2026-05", label: "May 2026", minutes: 1_270, earnings: { grossCents: 20_474, taxCents: 4_300, deductionCents: 874, netCents: 15_300 }, jobs: [{ ...CAMPUS, taxCents: 2_260, netCents: 8_040, minutes: 670 }, { ...CAFE, taxCents: 2_040, netCents: 7_260, minutes: 600 }] },
      { key: "2026-06", label: "Jun 2026", minutes: 1_400, earnings: { grossCents: 22_548, taxCents: 4_735, deductionCents: 963, netCents: 16_850 }, jobs: [{ ...CAMPUS, taxCents: 2_765, netCents: 9_840, minutes: 820 }, { ...CAFE, taxCents: 1_970, netCents: 7_010, minutes: 580 }] },
      { key: "2026-07", label: "Jul 2026", minutes: 1_400, earnings: { grossCents: 22_561, taxCents: 4_738, deductionCents: 963, netCents: 16_860 }, jobs: [{ ...CAMPUS, taxCents: 2_630, netCents: 9_360, minutes: 780 }, { ...CAFE, taxCents: 2_108, netCents: 7_500, minutes: 620 }] },
      { key: "2026-08", label: "Aug 2026", minutes: 1_590, earnings: { grossCents: 24_502, taxCents: 5_145, deductionCents: 1_047, netCents: 18_310 }, jobs: [{ ...CAMPUS, taxCents: 2_994, netCents: 10_656, minutes: 960 }, { ...CAFE, taxCents: 2_151, netCents: 7_654, minutes: 630 }] },
    ],
  },
  monthlyJobAllocation: {
    series: [
      { id: "job-campus", key: "job-job-campus", name: "Campus desk", color: "var(--primary-bright)" },
      { id: "job-cafe", key: "job-job-cafe", name: "River café", color: "#32d583" },
    ],
    months: [
      { key: "2026-03", label: "Mar", netCents: { "job-job-campus": 8_640, "job-job-cafe": 6_220 }, loggedMinutes: { "job-job-campus": 720, "job-job-cafe": 510 } },
      { key: "2026-04", label: "Apr", netCents: { "job-job-campus": 9_120, "job-job-cafe": 6_650 }, loggedMinutes: { "job-job-campus": 760, "job-job-cafe": 540 } },
      { key: "2026-05", label: "May", netCents: { "job-job-campus": 8_040, "job-job-cafe": 7_260 }, loggedMinutes: { "job-job-campus": 670, "job-job-cafe": 600 } },
      { key: "2026-06", label: "Jun", netCents: { "job-job-campus": 9_840, "job-job-cafe": 7_010 }, loggedMinutes: { "job-job-campus": 820, "job-job-cafe": 580 } },
      { key: "2026-07", label: "Jul", netCents: { "job-job-campus": 9_360, "job-job-cafe": 7_500 }, loggedMinutes: { "job-job-campus": 780, "job-job-cafe": 620 } },
      { key: "2026-08", label: "Aug", netCents: { "job-job-campus": 10_656, "job-job-cafe": 7_654 }, loggedMinutes: { "job-job-campus": 960, "job-job-cafe": 630 } },
    ],
  },
  // Worked out from the dated shifts by `demoDashboardFor`.
  payPeriods: [],
  isDemo: true,
};

/**
 * The sample, dated around `now` so it never looks stale: the planned 3h
 * Campus desk shift falls on the coming Friday, 11 AM to 2 PM in the sample's
 * zone (the "planned 3h Friday" of the example week), with another the Tuesday
 * after, and the months are relabelled as the ones ending this month. The
 * figures do not change. The landing's pictures are taken from this: one later
 * shift and two paychecks keep Up next and Payday as tall as the pay beside them.
 */
export function demoDashboardFor(now: Date): DashboardData {
  const { timeZone } = demoDashboard.viewer;
  const today = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  const [year, month, day] = today.split("-").map(Number);
  const noon = (offsetDays: number) => new Date(Date.UTC(year, month - 1, day + offsetDays, 12));
  // Days until Friday; today counts only while 11 AM is still ahead.
  let ahead = (5 - noon(0).getUTCDay() + 7) % 7;
  if (ahead === 0 && formatInTimeZone(now, timeZone, "HH:mm") >= "11:00") ahead = 7;
  const friday = noon(ahead).toISOString().slice(0, 10);
  const weekStart = formatInTimeZone(weekStartFor(now, timeZone, 0), timeZone, "yyyy-MM-dd");
  const sample = (id: string, job: typeof CAMPUS, date: string, start: string, end: string, rate: number): DashboardShift => ({ id, jobId: job.id, jobName: job.name, jobColor: job.color, startsAt: fromZonedTime(`${date}T${start}:00`, timeZone), endsAt: fromZonedTime(`${date}T${end}:00`, timeZone), unpaidBreakMinutes: 0, hourlyRateCents: rate, taxRateBasisPoints: 1_200, deductions: [] });
  const worked = [
    sample("demo-worked-1", CAMPUS, weekStart, "07:00", "11:00", 1_250),
    sample("demo-worked-2", CAFE, addDays(weekStart, 1), "07:00", "12:00", 1_100),
    sample("demo-worked-3", CAMPUS, addDays(weekStart, 2), "07:00", "11:00", 1_250),
  ].filter((entry) => entry.endsAt <= now);
  const previous = [
    sample("demo-previous", CAMPUS, addDays(weekStart, -7), "07:00", "15:00", 1_250),
    sample("demo-previous-2", CAFE, addDays(weekStart, -6), "07:00", "11:00", 1_100),
  ];
  const upcoming = [
    sample("demo-1", CAMPUS, friday, "11:00", "14:00", 1_250),
    sample("demo-2", CAMPUS, addDays(friday, 4), "07:00", "11:00", 1_250),
  ];
  const sampleShifts = [...previous, ...worked, ...upcoming];
  const jobs = allocateWeekMinutes(demoDashboard.jobs.map((job) => ({ ...job, weekly_limit_minutes: job.weeklyLimitMinutes })), sampleShifts, now, timeZone, 0).map((job) => ({ ...job, weeklyLimitMinutes: job.weekly_limit_minutes }));

  // The month `back` months before this one, at UTC noon on the 15th.
  const monthAt = (back: number) => new Date(Date.UTC(year, month - 1 - back, 15, 12));
  const key = (date: Date) => date.toISOString().slice(0, 7);
  const label = (date: Date, withYear: boolean) => formatInTimeZone(date, "UTC", withYear ? "MMM yyyy" : "MMM");
  const totalMonths = demoDashboard.totals.months;
  const chartMonths = demoDashboard.monthlyJobAllocation.months;

  return {
    ...demoDashboard,
    ...buildDashboardInsights(sampleShifts, now, timeZone, 0),
    recentShifts: recentCompletedShifts(sampleShifts, now, timeZone),
    jobs,
    weekCap: { jobs: jobs.map((job) => ({ ...job, archived: false })), workedMinutes: worked.reduce((sum, shift) => sum + (shift.endsAt.getTime() - shift.startsAt.getTime()) / 60_000, 0) },
    loggedMinutes: jobs.reduce((total, job) => total + job.usedMinutes, 0),
    scheduledMinutes: jobs.reduce((total, job) => total + job.scheduledMinutes, 0),
    upcomingShifts: upcoming.map(({ id, jobId, jobName, jobColor, startsAt, endsAt }) => ({ id, jobId, jobName, jobColor, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), minutes: (endsAt.getTime() - startsAt.getTime()) / 60_000, notes: null })),
    // Each paid on a Friday: River café for last week and this one, Campus desk for four weeks.
    payPeriods: summarizePayPeriods({
      now, timeZone, shifts: sampleShifts,
      jobs: [
        { ...CAMPUS, schedule: { kind: "every_n_weeks", intervalWeeks: 4, anchorDate: addDays(weekStart, -14), paydayOffsetDays: 6 } },
        { ...CAFE, schedule: { kind: "every_n_weeks", intervalWeeks: 2, anchorDate: addDays(weekStart, -7), paydayOffsetDays: 6 } },
      ],
    }),
    totals: {
      ...demoDashboard.totals,
      week: combineMonthTotals(bucketWorkedShiftsByMonth(worked, now, timeZone)),
      months: totalMonths.map((entry, index) => {
        const date = monthAt(totalMonths.length - 1 - index);
        return { ...entry, key: key(date), label: label(date, true) };
      }),
    },
    monthlyJobAllocation: {
      ...demoDashboard.monthlyJobAllocation,
      months: chartMonths.map((entry, index) => {
        const date = monthAt(chartMonths.length - 1 - index);
        return { ...entry, key: key(date), label: label(date, false) };
      }),
    },
  };
}
