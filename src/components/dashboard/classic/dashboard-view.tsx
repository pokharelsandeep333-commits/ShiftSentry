"use client";

import { useDisplay } from "@/components/display-provider";
import { DashboardGrid } from "./dashboard-grid";
import { dashboardRows } from "@/lib/display-preferences";
import type { DashboardOptions } from "@/lib/dashboard-options";
import { useId } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { formatInTimeZone } from "date-fns-tz";
import { ArrowRight, ArrowUpRight, CalendarCheck, ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NextShiftCard } from "@/components/dashboard/classic/next-shift-card";
import { WeekCard } from "@/components/dashboard/classic/week-card";
import { useLiveWeekJobs } from "@/components/use-live-week";
import { ShiftClock } from "@/components/shifts/shift-clock";
import { PayClimb } from "@/components/dashboard/classic/pay-climb";
import { PaydaySummary } from "@/components/dashboard/classic/payday-summary";
import { RecentShifts } from "@/components/dashboard/classic/recent-shifts";
import { moneyText } from "@/components/dashboard/classic/money-tone";
import { FIRST_RUN_STEPS, breakdownFor, payPeriodsPreference, useClockAnchor, useEarningsRange, useHistory, usePayPeriodsOpen, weekRangeLabel, withheld, type DashboardRange, type DashboardViewProps, type HistoryMetric, type MonthBreakdownData } from "@/components/dashboard/dashboard-shared";
import { PremiumSelect } from "@/components/ui/premium-select";
import { Reveal } from "@/components/ui/reveal";
import { formatCents } from "@/lib/earnings";
import { greetingForDate } from "@/lib/greeting";
import { daysBetween, type PayPeriodSummary } from "@/lib/pay-period";
import { cn } from "@/lib/utils";
import type { DashboardData, DashboardTotals, MonthlyJobAllocation, PeriodJobTotal } from "@/lib/types";
import styles from "./dashboard.module.css";

// Recharts is the largest chunk in the build and this chart is its only user
// on the overview, so it loads after hydration rather than with the page (see
// history-bar-chart.tsx). The chart box keeps its size while it arrives.
const HistoryBarChart = dynamic(() => import("@/components/dashboard/classic/history-bar-chart"), { ssr: false });

/**
 * The Overview design used until December 2026, kept as a choice under
 * Settings > Dashboard. It is frozen: change it only to keep it working.
 * Figures and remembered choices come from `dashboard-shared.tsx`.
 */
export function ClassicDashboardView({ data, timer = null, clock, preview }: DashboardViewProps) {
  const display = useDisplay();
  const cards = preview?.cards ?? display.cards;
  const options = preview?.options ?? display.dashboardOptions;
  const previewing = Boolean(preview);
  useClockAnchor(previewing);
  const live = useLiveWeekJobs(data.weekCap.jobs, timer, data.snapshotAt, data.viewer.timeZone, data.viewer.weekStartsOn);
  // Nothing has been set up yet, so there is nothing to total. The full
  // dashboard here is a wall of zeros -- an empty hero, four $0.00 metrics, two
  // blank charts and three separate empty states -- which says what is missing
  // without saying what to do about it.
  if (!timer && !data.isDemo && data.jobs.length === 0 && !live.jobs.some((job) => job.usedMinutes + job.scheduledMinutes > 0)) return <div className={styles.root}><DashboardHeading data={data} /><FirstRun /></div>;

  const upcomingShifts = data.weekDays.flatMap((day) => day.shifts)
    .filter((shift) => Date.parse(shift.startsAt) > Date.parse(data.snapshotAt));
  const rangeLabel = weekRangeLabel(data.viewer, data.snapshotAt, display);
  const capCard = <WeekCard
    jobs={live.jobs}
    workedMinutes={data.weekCap.workedMinutes + live.workedDelta}
    limitMinutes={data.globalLimitMinutes}
    activeBreakLabel={data.activeBreakLabel}
    rangeLabel={rangeLabel}
    upcomingCount={new Set(upcomingShifts.map((shift) => shift.id)).size}
    detail={options.capDetail}
  />;
  const clockCard = clock && <div id="clock" className="scroll-mt-24">
    <ShiftClock timer={clock.timer} jobs={data.jobs} initialJobId={clock.initialJobId} timeZone={data.viewer.timeZone} weekStartsOn={data.viewer.weekStartsOn} snapshotAt={data.snapshotAt} />
  </div>;
  if (!data.hasAnyShift && data.jobs.length > 0 && !timer) {
    const job = data.jobs[0];
    return <div className={styles.root}>
      <DashboardHeading data={data} />
      {cards.includes("cap") && capCard}
      <section className="premium-card mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-[var(--card)] p-5">
        <div className="min-w-0">
          <h2 className="break-words font-display text-lg font-semibold">{job.name} is ready</h2>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">Choose a date and time to see how your shift fits this week.</p>
        </div>
        <Link href={`/shifts/new?jobId=${encodeURIComponent(job.id)}`} className={buttonVariants()}>Plan your first shift<ArrowRight aria-hidden="true" className="size-4" /></Link>
      </section>
      {cards.includes("clock") && <div className="mt-5">{clockCard}</div>}
    </div>;
  }
  const rows = dashboardRows(cards, data.payPeriods.length > 0, !!clock && (!!timer || data.jobs.length > 0), !!timer, options.widths, "classic");
  const content = {
    cap: capCard,
    climb: <Reveal className={styles.workPanel}><PayClimb steps={data.payClimb} days={data.weekDays} jobs={data.jobs} weekStartsAt={data.weekStartsAt} weekEndsAt={data.weekEndsAt} snapshotAt={data.snapshotAt} timeZone={data.viewer.timeZone} rangeLabel={rangeLabel} remainingShiftCount={data.weekForecast.remainingShiftCount} /></Reveal>,
    next: <div className={styles.upNext}><NextShiftCard current={data.currentShift} upcoming={data.upcomingShifts} timeZone={data.viewer.timeZone} snapshotAt={data.snapshotAt} count={options.nextCount} /></div>,
    payday: <PaydaySummary periods={data.payPeriods} snapshotAt={data.snapshotAt} timeZone={data.viewer.timeZone}
      onShowDetails={cards.includes("periods") ? () => payPeriodsPreference.write("open") : undefined} />,
    earnings: <EarningsCard key={options.earningsDefault} totals={data.totals} periods={data.payPeriods} openingRange={options.earningsDefault} preview={previewing} comparison={{ ...data.weekComparison, throughLabel: display.stamp(data.snapshotAt, data.viewer.timeZone, "EEEE, h:mm a") }} />,
    history: <HistoryChart allocation={data.monthlyJobAllocation} />,
    periods: <PayPeriodsCard periods={data.payPeriods} today={formatInTimeZone(data.snapshotAt, data.viewer.timeZone, "yyyy-MM-dd")} />,
    recent: <RecentShifts shifts={data.recentShifts.slice(0, options.recentCount ?? 5)} timeZone={data.viewer.timeZone} />,
    clock: clockCard,
  };
  if (preview) return <div className={styles.root}>{preview.render(content)}</div>;
  return <div className={styles.root}>
    <DashboardHeading data={data} />
    {rows.length ? <DashboardGrid rows={rows} content={content} widths={options.widths} />
      : <Link className={buttonVariants({ variant: "outline" })} href="/settings#dashboard">Choose dashboard cards</Link>}
  </div>;
}

function EarningsCard({ totals, comparison, periods, openingRange = "remember", preview }: { totals: DashboardTotals; comparison: DashboardData["weekComparison"]; periods: PayPeriodSummary[]; openingRange?: DashboardOptions["earningsDefault"]; preview: boolean }) {
  const { formatMinutes } = useDisplay();
  const pickerId = useId();
  const { monthOptions, period, preset, worked, custom, summary, description, rangeOptions, pickerKey, netCents, choosePreset, changeRange, setPeriodJob } = useEarningsRange({ totals, periods, openingRange, preview });

  return <Card className="@container min-w-0 h-full">
    <CardHeader>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-48">
          <CardTitle>Earnings</CardTitle>
          <CardDescription className="mt-2">{description}</CardDescription>
        </div>
        <div className="w-full @min-[28rem]:w-44 @min-[28rem]:shrink-0">
          <span id={`${pickerId}-range`} className="sr-only">Earnings period</span>
          <PremiumSelect key={pickerKey} name="earnings-range" labelledBy={`${pickerId}-range`} defaultValue={preset} options={rangeOptions} onValueChange={(value) => choosePreset(value as DashboardRange)} />
        </div>
      </div>
    </CardHeader>
    <CardContent>
      {worked && periods.length > 1 && <div className="mb-4">
        <p id={`${pickerId}-job`} className="mb-1.5 text-sm font-medium">Pay period job</p>
        <PremiumSelect name="earnings-job" labelledBy={`${pickerId}-job`} defaultValue={period.jobId} options={periods.map(({ jobId, jobName }) => ({ value: jobId, label: jobName }))} onValueChange={setPeriodJob} />
      </div>}
      {preset === "custom" && custom && <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <div>
          <p id={`${pickerId}-from`} className="mb-1.5 text-sm font-medium text-[var(--muted-foreground)]">From</p>
          <PremiumSelect name="earnings-range-from" labelledBy={`${pickerId}-from`} defaultValue={custom.from} options={monthOptions} onValueChange={(value) => changeRange({ preset, custom: { from: value, to: custom.to } })} />
        </div>
        <div>
          <p id={`${pickerId}-to`} className="mb-1.5 text-sm font-medium text-[var(--muted-foreground)]">To</p>
          <PremiumSelect name="earnings-range-to" labelledBy={`${pickerId}-to`} defaultValue={custom.to} options={monthOptions} onValueChange={(value) => changeRange({ preset, custom: { from: custom.from, to: value } })} />
        </div>
      </div>}
      {/* Net is the answer, so it is the one large figure; hours sit beside it.
          Gross, tax and deductions explain it, so they read as one receipt line
          under it rather than three boxes as loud as the answer. */}
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[var(--muted-foreground)]">Net earned</p>
          <p className={cn("mt-1 whitespace-nowrap font-display text-[2.5rem] font-semibold leading-none tracking-[-0.035em] tabular-nums sm:text-[3.1rem]", moneyText(netCents))}>{formatCents(netCents)}</p>
        </div>
        <div className="text-right">
          <p className="text-sm font-medium text-[var(--muted-foreground)]">Hours worked</p>
          <p className="mt-1 whitespace-nowrap font-display text-2xl font-semibold tabular-nums">{formatMinutes(worked?.minutes ?? summary.minutes)}</p>
        </div>
      </div>
      {preset === "week" && <WeeklyComparison current={totals.week} comparison={comparison} />}
      <dl className="mt-5 grid grid-cols-1 gap-3 border-y py-3 text-sm @min-[22rem]:grid-cols-3 @min-[22rem]:gap-0 @min-[22rem]:divide-x">
        <ReceiptItem label="Gross" value={formatCents(worked?.grossCents ?? summary.earnings.grossCents)} />
        {worked ? <ReceiptItem label="Tax and deductions" value={withheld(worked.grossCents - worked.netCents)} /> : <>
          <ReceiptItem label="Tax" value={withheld(summary.earnings.taxCents)} />
          <ReceiptItem label="Deductions" value={withheld(summary.earnings.deductionCents)} />
        </>}
      </dl>
      {!worked && <JobSplit jobs={summary.jobs} total={netCents} />}
    </CardContent>
  </Card>;
}

function WeeklyComparison({ current, comparison }: { current: DashboardTotals["week"]; comparison: DashboardData["weekComparison"] }) {
  const { formatMinutes } = useDisplay();
  const netChange = current.earnings.netCents - comparison.previous.earnings.netCents;
  const hoursChange = current.minutes - comparison.previous.minutes;
  const signed = (value: number, format: (value: number) => string) => value === 0 ? "No change" : `${value > 0 ? "+" : "−"}${format(Math.abs(value))}`;
  return <div className={styles.comparison}>
    <p className="text-xs font-medium text-[var(--muted-foreground)]">Compared with last week through {comparison.throughLabel}</p>
    <dl>
      <div><dt className="text-xs text-[var(--muted-foreground)]">Net pay</dt><dd className="mt-1 text-sm font-semibold tabular-nums">{signed(netChange, formatCents)}</dd><dd className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">{formatCents(comparison.previous.earnings.netCents)} last week</dd></div>
      <div><dt className="text-xs text-[var(--muted-foreground)]">Hours worked</dt><dd className="mt-1 text-sm font-semibold tabular-nums">{signed(hoursChange, formatMinutes)}</dd><dd className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">{formatMinutes(comparison.previous.minutes)} last week</dd></div>
    </dl>
  </div>;
}

/**
 * The pay period each scheduled job is in, as its employer counts it: one
 * column per job, read like a pay stub. Never summed, because two jobs'
 * periods do not line up and a total would match no paycheck. The figure is
 * worked time clipped at now, the same rule as every other earnings figure;
 * planned shifts left in the period are a quiet "+ planned" beside it, never
 * folded in. Each stub opens that job's full history on /pay-periods.
 * Hiding the card keeps its header, so it can be brought back.
 */
function PayPeriodsCard({ periods, today }: { periods: PayPeriodSummary[]; today: string }) {
  const contentId = useId();
  const { open, canAnimate, toggle } = usePayPeriodsOpen();

  return <Card id="pay-periods" className="scroll-mt-5 overflow-hidden">
    {/* The whole header is the toggle, not just the chevron. */}
    <h2>
      <button type="button" onClick={toggle} aria-expanded={open} aria-controls={contentId} className="group flex w-full items-center justify-between gap-3 p-5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)] sm:px-6">
        <span className="font-display text-lg font-semibold">Pay periods</span>
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl text-[var(--muted-foreground)] transition-colors group-hover:bg-[var(--surface-subtle)] group-hover:text-[var(--foreground)]">
          <ChevronDown className={cn("size-4 transition-transform duration-[var(--dur-morph)] ease-[var(--ease-out)]", !open && "-rotate-90")} />
        </span>
      </button>
    </h2>
    <div id={contentId} inert={!open} className={cn("card-collapse", open && "is-open", canAnimate && "can-animate")}>
      <div>
        <ul className={styles.stubs}>{periods.map((period) => <PayStub key={period.jobId} period={period} today={today} />)}</ul>
      </div>
    </div>
  </Card>;
}

function PayStub({ period, today }: { period: PayPeriodSummary; today: string }) {
  const { formatMinutes, formatPayDay, formatPayPeriod } = useDisplay();
  const { current } = period;
  const days = current.payday ? daysBetween(today, current.payday) : null;
  const when = days === null ? null : days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `in ${days} days`;

  return <li className="flex"><Link href={`/pay-periods?job=${encodeURIComponent(period.jobId)}`} aria-label={`${period.jobName}: ${formatCents(current.worked.netCents)} so far. All pay periods`} className={cn(styles.stub, "group")}>
    <p className="flex min-w-0 items-center gap-2 text-sm font-medium">
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: period.jobColor }} />
      <span className="truncate" title={period.jobName}>{period.jobName}</span>
      <ArrowUpRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-[var(--muted-foreground)] transition-[color,translate] duration-200 group-hover:-translate-y-px group-hover:translate-x-px group-hover:text-[var(--foreground)]" />
    </p>
    <p className={cn("mt-3 font-display text-[1.75rem] font-semibold leading-none tracking-[-0.03em] tabular-nums", moneyText(current.worked.netCents))}>{formatCents(current.worked.netCents)}</p>
    <p className="mt-2 text-xs tabular-nums text-[var(--muted-foreground)]">
      {formatMinutes(current.worked.minutes)} worked
      {current.scheduled.netCents > 0 && <> · <span title="Planned shifts left in this period, after tax and deductions">+{formatCents(current.scheduled.netCents)} planned</span></>}
    </p>
    <div className={styles.stubFoot}>
      <span className="flex min-w-0 items-center gap-2">
        <CalendarCheck aria-hidden="true" className="size-4 shrink-0 text-[var(--muted-foreground)]" />
        <span className="truncate text-sm font-semibold">{current.payday ? formatPayDay(current.payday, true) : "No payday set"}</span>
      </span>
      {when && <span className="shrink-0 text-xs text-[var(--muted-foreground)]">{when}</span>}
    </div>
    <p className="mt-1 pl-6 text-xs tabular-nums text-[var(--muted-foreground)]" title={period.scheduleLabel}>{formatPayPeriod(current)}</p>
  </Link></li>;
}

// The value never wraps: an all-time figure broke across lines at 390px and left
// the minus sign stranded above the amount, which reads as a positive number.
function ReceiptItem({ label, value }: { label: string; value: string }) {
  return <div className="flex min-w-0 items-baseline justify-between gap-2 @min-[22rem]:block @min-[22rem]:px-3 first:pl-0 last:pr-0">
    <dt className="text-xs font-medium text-[var(--muted-foreground)]">{label}</dt>
    <dd className="mt-1 whitespace-nowrap font-semibold tabular-nums">{value}</dd>
  </div>;
}

/** Each job's share of the period's net: one bar, then the jobs largest first. */
function JobSplit({ jobs, total }: { jobs: PeriodJobTotal[]; total: number }) {
  if (!jobs.length) return <p className="mt-5 text-sm text-[var(--muted-foreground)]">No worked shifts in this period.</p>;
  const ordered = [...jobs].sort((left, right) => right.netCents - left.netCents);
  return <div className="mt-5">
    <h4 className="mb-3 text-sm font-semibold">By job</h4>
    {total > 0 && <div aria-hidden="true" className="flex h-2 gap-[3px]">
      {ordered.filter((job) => job.netCents > 0).map((job) => <span key={job.id} className="h-full rounded-full" style={{ width: `${(job.netCents / total) * 100}%`, background: job.color }} />)}
    </div>}
    <ul className="mt-3 grid gap-0.5">
      {ordered.map((job) => <li key={job.id} className={styles.jobEarning}>
        <span className="flex min-w-0 items-center gap-2.5">
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: job.color }} />
          <span className="min-w-0 break-words text-sm font-medium [overflow-wrap:anywhere]">{job.name}</span>
        </span>
        <span className="whitespace-nowrap text-right text-sm font-semibold tabular-nums">{formatCents(job.netCents)}</span>
      </li>)}
    </ul>
  </div>;
}

function MonthBreakdown({ label, rows, total, isEarnings, className }: MonthBreakdownData & { isEarnings: boolean; className?: string }) {
  const { formatMinutes } = useDisplay();
  const format = (value: number) => isEarnings ? formatCents(value) : formatMinutes(value);

  // `box-shadow` rather than a `drop-shadow` filter on the wrapper: Recharts
  // repositions that wrapper on every mousemove, and a filter makes it a layer
  // whose alpha mask is re-rasterised each time it moves.
  return <div className={cn("min-w-44 rounded-2xl border bg-[var(--card)] p-3.5 text-sm shadow-[0_16px_32px_rgba(0,0,0,0.12)]", className)}>
    <p className="mb-2.5 text-sm font-medium text-[var(--muted-foreground)]">{label}</p>
    {rows.length
      ? <ul className="space-y-1.5">{rows.map((row) => <li key={row.key} className="flex items-center justify-between gap-4">
          <span className="flex min-w-0 items-center gap-2"><i className="size-2.5 shrink-0 rounded-full" style={{ background: row.color }} /><span className="truncate" title={row.name}>{row.name}</span></span>
          <span className="shrink-0 tabular-nums">{format(row.value)}</span>
        </li>)}</ul>
      : <p className="text-[var(--muted-foreground)]">Nothing worked this month.</p>}
    <p className="mt-2.5 flex items-center justify-between gap-4 border-t pt-2.5 font-semibold"><span>Total</span><span className="tabular-nums">{format(total)}</span></p>
  </div>;
}

/** Two buttons in a track: pressed is the one showing. */
function MetricSwitch({ value, onChange }: { value: HistoryMetric; onChange: (next: HistoryMetric) => void }) {
  return <div role="group" aria-label="Show" className="inline-flex shrink-0 rounded-full bg-[var(--surface-subtle)] p-1">
    {(["earnings", "hours"] as const).map((option) => <button key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)} className={cn(
      "press min-h-11 rounded-full px-3.5 text-xs font-semibold outline-none transition-colors focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:min-h-9",
      value === option ? "bg-[var(--card)] text-[var(--foreground)] shadow-[0_2px_8px_-4px_rgb(16_24_40/0.25)]" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]",
    )}>{option === "earnings" ? "Earnings" : "Hours"}</button>)}
  </div>;
}

/**
 * The last six months by job, as earnings or as hours: one chart with a
 * switch, where there used to be two identical charts a screen apart. The
 * choice is remembered per device; the first paint is earnings.
 */
function HistoryChart({ allocation }: { allocation: MonthlyJobAllocation }) {
  const { metric, setMetric, isEarnings, coarsePointer, months, chartData, ticks, readout, pinnedMonthKey, pinMonthAt } = useHistory(allocation);
  const title = "Last six months";

  return <Card className="flex h-full min-w-0 flex-col">
    <CardHeader className="shrink-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle>{title}</CardTitle>
          <CardDescription className="mt-2">{isEarnings ? "Net pay" : "Hours worked"} by job. {coarsePointer ? "Tap" : "Hover"} a month for its breakdown.</CardDescription>
        </div>
        <MetricSwitch value={metric} onChange={setMetric} />
      </div>
    </CardHeader>
    <CardContent className="flex min-h-0 flex-1 flex-col">{allocation.series.length && months.length ? <>
      {/* Each entry wraps as a unit rather than mid-name, so a legend that needs
          two lines still reads as a list of jobs. */}
      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-2" aria-label={`${title} legend`}>{allocation.series.map((series) => <span key={series.key} className="flex min-w-0 max-w-full items-center gap-2 text-xs font-medium text-[var(--muted-foreground)]"><i className="size-2.5 shrink-0 rounded-full" style={{ background: series.color }} /><span className="truncate" title={series.name}>{series.name}</span></span>)}</div>
      {/* A container so the tooltip can size itself against this chart's
          width rather than the viewport's. */}
      <div className="@container relative min-h-64 flex-1">
        <div className="absolute inset-0">
        <HistoryBarChart
          data={chartData}
          series={allocation.series}
          ticks={ticks}
          isEarnings={isEarnings}
          coarsePointer={coarsePointer}
          pinnedMonthKey={pinnedMonthKey}
          onPinIndex={pinMonthAt}
          renderTooltip={(monthKey) => {
            const breakdown = breakdownFor(allocation, monthKey, isEarnings);
            // Recharts keeps the tooltip inside the plot area (the chart
            // less the 64px axis and 8px margin) by sliding it left; one
            // wider than that area gets pinned to the axis and its right
            // edge clipped. Capping it there makes long job names truncate
            // instead.
            return breakdown ? <MonthBreakdown {...breakdown} isEarnings={isEarnings} className="max-w-[calc(100cqw-4.5rem)]" /> : null;
          }}
        />
        </div>
      </div>
      {/* Sitting inside the card rather than floating over it, so it drops the
          tooltip's lift shadow. */}
      {coarsePointer && readout && <MonthBreakdown {...readout} isEarnings={isEarnings} className="mt-4 bg-[var(--surface-subtle)] shadow-none" />}
    </> : <p className="py-20 text-center text-sm text-[var(--muted-foreground)]">No worked shifts in this six-month period.</p>}</CardContent>
  </Card>;
}

/**
 * A greeting by first name in the viewer's own zone ("Good afternoon,
 * Sandeep."), then today's date there. The week's range moved into the week
 * card, beside the figures it bounds. With no name (the demo), the greeting
 * stands alone.
 */
function DashboardHeading({ data }: { data: DashboardData }) {
  const { stamp } = useDisplay();
  const { timeZone } = data.viewer;
  const now = new Date(data.snapshotAt);
  const firstName = data.viewer.name?.trim().split(/\s+/)[0];
  const greeting = greetingForDate(now, timeZone);

  return <Reveal>
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3 sm:items-end">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-semibold tracking-[-0.025em] sm:text-[1.75rem]">{firstName ? `${greeting}, ${firstName}.` : `${greeting}.`}</h1>
        <p className="mt-1 text-xs leading-6 text-[var(--muted-foreground)]" title={`Times shown in ${timeZone}`}>{stamp(now, timeZone, "EEEE, MMMM d")}</p>
      </div>
      {data.isDemo && <Badge variant="muted" className="mt-1.5 shrink-0 rounded-xl px-3 py-1.5 sm:mt-0">Sample data</Badge>}
    </div>
  </Reveal>;
}

function FirstRun() {
  return <Reveal delay={0.05}>
    <Card className="overflow-hidden border-[color-mix(in_srgb,var(--primary)_28%,var(--border))] bg-[linear-gradient(135deg,color-mix(in_srgb,var(--primary)_12%,var(--card)),var(--card)_60%)]">
      <CardHeader>
        <CardTitle>Three steps to your first forecast</CardTitle>
        <CardDescription className="mt-2">Nothing is tracked yet. This takes about a minute.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-6 md:grid-cols-3 md:gap-0">
          {FIRST_RUN_STEPS.map((step, index) => {
            return <li key={step.href} className="flex flex-col md:border-l md:px-6 md:first:border-l-0 md:first:pl-0 md:last:pr-0">
              <span className="mb-2 text-sm font-semibold text-[var(--primary)]">Step {index + 1}</span>
              <p className="font-display text-lg font-semibold">{step.title}</p>
              <p className="mt-2 flex-1 text-sm leading-6 text-[var(--muted-foreground)]">{step.body}</p>
              <Link href={step.href} className={cn(buttonVariants({ size: "sm", variant: index === 0 ? "default" : "outline" }), "mt-4")}>{step.cta}<ArrowRight className="size-4" /></Link>
            </li>;
          })}
        </ol>
      </CardContent>
    </Card>
  </Reveal>;
}
