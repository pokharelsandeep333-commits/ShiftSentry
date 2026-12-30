import type { CapJob } from "@/lib/week-meter";
import type { PayPeriodSummary } from "@/lib/pay-period";
import type { PayClimbStep, RecentCompletedShift, WorkDay } from "@/lib/dashboard-insights";

export type AppRole = "USER" | "ADMIN";

export type JobSummary = {
  id: string;
  name: string;
  color: string;
  weeklyLimitMinutes: number | null;
  usedMinutes: number;
  scheduledMinutes: number;
};

export type EarningsSummary = {
  grossCents: number;
  taxCents: number;
  deductionCents: number;
  netCents: number;
};

/** One job's share of a period. Minutes travel with the money so the breakdown
 *  can answer "which job" for either metric without a second shape. */
export type PeriodJobTotal = {
  id: string;
  name: string;
  color: string;
  taxCents: number;
  netCents: number;
  minutes: number;
};

/** Worked time only -- clipped at `now`, so it never includes scheduled hours. */
export type PeriodTotals = {
  minutes: number;
  earnings: EarningsSummary;
  jobs: PeriodJobTotal[];
};

/** One calendar month in the viewer's zone, keyed `YYYY-MM`. */
export type MonthTotals = PeriodTotals & {
  key: string;
  label: string;
};

export type DashboardTotals = {
  /**
   * Sub-month and clipped at now, so it cannot be derived from month buckets
   * and is computed on its own.
   */
  week: PeriodTotals;
  /**
   * A contiguous run from the first month worked to the month in progress. Any
   * other range the card offers is a slice of this summed on the client, which
   * is why switching range costs no query.
   */
  months: MonthTotals[];
};

export type MonthlyJobAllocationSeries = {
  id: string;
  key: string;
  name: string;
  color: string;
};

export type MonthlyJobAllocation = {
  series: MonthlyJobAllocationSeries[];
  months: {
    key: string;
    label: string;
    netCents: Record<string, number>;
    loggedMinutes: Record<string, number>;
  }[];
};

export type ShiftSummary = {
  id: string;
  jobId: string;
  jobName: string;
  jobColor: string;
  startsAt: string;
  endsAt: string;
  notes?: string | null;
};

/** One planned or under way, with its paid minutes. */
export type PlannedShift = ShiftSummary & { minutes: number };


export type DashboardData = {
  weekCap: { jobs: CapJob[]; workedMinutes: number };
  hasAnyShift: boolean;
  snapshotAt: string;
  weekDays: WorkDay[];
  weekStartsAt: string;
  weekEndsAt: string;
  payClimb: PayClimbStep[];
  weekForecast: { remainingMinutes: number; remainingNetCents: number; remainingShiftCount: number };
  recentShifts: RecentCompletedShift[];
  weekComparison: { previous: PeriodTotals; throughLabel: string };
  /** The whole of last week, and what its figures and this month's compare with. */
  earlier: { lastWeek: PeriodTotals; weekBefore: PeriodTotals; lastMonthByNow: PeriodTotals };
  viewer: { email: string; name: string | null; timeZone: string; weekStartsOn: number };
  globalLimitMinutes: number | null;
  activeBreakLabel: string | null;
  loggedMinutes: number;
  scheduledMinutes: number;
  jobs: JobSummary[];
  /** A shift under way right now, if any. */
  currentShift: PlannedShift | null;
  /** The next few shifts that have not started, however far ahead. */
  upcomingShifts: PlannedShift[];
  totals: DashboardTotals;
  monthlyJobAllocation: MonthlyJobAllocation;
  /** One entry per active job with a pay schedule; empty when none has one. */
  payPeriods: PayPeriodSummary[];
  /** The year the heading offers a story of, around New Year (`storyOnOffer`). */
  storyYear?: number | null;
  isDemo?: boolean;
};
