"use client";

import { useDisplay } from "@/components/display-provider";
import { DashboardGrid } from "./dashboard-grid";
import { dashboardRows } from "@/lib/display-preferences";
import { layoutWidths, type DashboardOptions } from "@/lib/dashboard-options";
import { useId, type CSSProperties } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { formatInTimeZone } from "date-fns-tz";
import { ArrowRight, ChevronDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { NextShiftCard } from "@/components/dashboard/next-shift-card";
import { WeekCard } from "@/components/dashboard/week-card";
import { useLiveWeekJobs } from "@/components/use-live-week";
import { ShiftClock } from "@/components/shifts/shift-clock";
import { PayClimb } from "@/components/dashboard/pay-climb";
import { PaydaySummary } from "@/components/dashboard/payday-summary";
import { RecentShifts } from "@/components/dashboard/recent-shifts";
import { Amount, earnedTone } from "@/components/dashboard/money-tone";
import { ClassicDashboardSkeleton } from "@/components/dashboard/classic/dashboard-skeleton";
import { FIRST_RUN_STEPS, breakdownFor, payPeriodsPreference, useClockAnchor, useEarningsRange, useHistory, usePayPeriodsOpen, weekRangeLabel, withheld, type DashboardRange, type DashboardViewProps, type HistoryMetric, type MonthBreakdownData } from "@/components/dashboard/dashboard-shared";
import { PremiumSelect } from "@/components/ui/premium-select";
import { formatCents } from "@/lib/earnings";
import { greetingForDate } from "@/lib/greeting";
import { daysBetween, type PayPeriodSummary } from "@/lib/pay-period";
import { cn } from "@/lib/utils";
import type { DashboardData, DashboardTotals, MonthlyJobAllocation, PeriodJobTotal } from "@/lib/types";
import styles from "./dashboard.module.css";

// The previous design, only for viewers who chose it, so nobody else loads it.
const ClassicDashboardView = dynamic(() => import("@/components/dashboard/classic/dashboard-view").then((module) => module.ClassicDashboardView), {
  loading: () => <ClassicDashboardSkeleton />,
});

// Recharts is the largest chunk in the build and this chart is its only user
// on the overview, so it loads after hydration rather than with the page (see
// history-bar-chart.tsx). The chart box keeps its size while it arrives.
const HistoryBarChart = dynamic(() => import("@/components/dashboard/history-bar-chart"), { ssr: false });

/** Overview in the design chosen in Settings. In that pane's preview the
 *  choice being edited wins over the saved one. */
export function DashboardView(props: DashboardViewProps) {
  const { dashboardOptions } = useDisplay();
  const { design } = props.preview?.options ?? dashboardOptions;
  return design === "classic" ? <ClassicDashboardView {...props} /> : <CurrentDashboardView {...props} bold={design === "bold"} />;
}

/** Clean and Bold: one page, and Bold inks the cap and pay cards. */
function CurrentDashboardView({ data, timer = null, clock, preview, bold }: DashboardViewProps & { bold: boolean }) {
  const root = cn(styles.root, bold && styles.bold);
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
  if (!timer && !data.isDemo && data.jobs.length === 0 && !live.jobs.some((job) => job.usedMinutes + job.scheduledMinutes > 0)) return <div className={root}><DashboardHeading data={data} /><FirstRun /></div>;

  const upcomingShifts = data.weekDays.flatMap((day) => day.shifts)
    .filter((shift) => Date.parse(shift.startsAt) > Date.parse(data.snapshotAt));
  const rangeLabel = weekRangeLabel(data.viewer, data.snapshotAt, display);
  const capCard = <WeekCard
    jobs={live.jobs}
    days={data.weekDays}
    limits={data.jobs}
    snapshotAt={data.snapshotAt}
    workedMinutes={data.weekCap.workedMinutes + live.workedDelta}
    limitMinutes={data.globalLimitMinutes}
    activeBreakLabel={data.activeBreakLabel}
    rangeLabel={rangeLabel}
    upcomingCount={new Set(upcomingShifts.map((shift) => shift.id)).size}
    detail={options.capDetail}
  />;
  const clockCard = clock && <div id="clock" className={cn("scroll-mt-24", styles.clock)}>
    <ShiftClock timer={clock.timer} jobs={data.jobs} initialJobId={clock.initialJobId} timeZone={data.viewer.timeZone} weekStartsOn={data.viewer.weekStartsOn} snapshotAt={data.snapshotAt} />
  </div>;
  if (!data.hasAnyShift && data.jobs.length > 0 && !timer) {
    const job = data.jobs[0];
    return <div className={root}>
      <DashboardHeading data={data} />
      {cards.includes("cap") && capCard}
      <section className="premium-card mt-5 flex flex-wrap items-center justify-between gap-4 p-[var(--gutter)]">
        <div className="min-w-0">
          <h2 className={cn(styles.title, "break-words")}>{job.name} is ready</h2>
          <p className="mt-1 text-sm text-[var(--muted-foreground)]">Choose a date and time to see how your shift fits this week.</p>
        </div>
        <Link href={`/shifts/new?jobId=${encodeURIComponent(job.id)}`} className={buttonVariants()}>Plan your first shift<ArrowRight aria-hidden="true" className="size-4" /></Link>
      </section>
      {cards.includes("clock") && <div className="mt-5">{clockCard}</div>}
    </div>;
  }
  const widths = layoutWidths(options);
  const rows = dashboardRows(cards, data.payPeriods.length > 0, !!clock && (!!timer || data.jobs.length > 0), !!timer, widths);
  const content = {
    cap: capCard,
    climb: <PayClimb steps={data.payClimb} days={data.weekDays} jobs={cards.includes("cap") && options.capDetail !== "compact" ? [] : data.jobs} weekStartsAt={data.weekStartsAt} weekEndsAt={data.weekEndsAt} snapshotAt={data.snapshotAt} timeZone={data.viewer.timeZone} rangeLabel={rangeLabel} remainingShiftCount={data.weekForecast.remainingShiftCount} />,
    next: <NextShiftCard current={data.currentShift} upcoming={data.upcomingShifts} timeZone={data.viewer.timeZone} snapshotAt={data.snapshotAt} count={options.nextCount} />,
    payday: <PaydaySummary periods={data.payPeriods} snapshotAt={data.snapshotAt} timeZone={data.viewer.timeZone}
      onShowDetails={cards.includes("periods") ? () => payPeriodsPreference.write("open") : undefined} />,
    earnings: <EarningsCard key={options.earningsDefault} totals={data.totals} periods={data.payPeriods} openingRange={options.earningsDefault} preview={previewing} comparison={{ ...data.weekComparison, throughLabel: display.stamp(data.snapshotAt, data.viewer.timeZone, "EEEE, h:mm a") }} />,
    history: <HistoryChart allocation={data.monthlyJobAllocation} />,
    periods: <PayPeriodsCard periods={data.payPeriods} today={formatInTimeZone(data.snapshotAt, data.viewer.timeZone, "yyyy-MM-dd")} />,
    recent: <RecentShifts shifts={data.recentShifts.slice(0, options.recentCount ?? 5)} timeZone={data.viewer.timeZone} />,
    clock: clockCard,
  };
  if (preview) return <div className={root}>{preview.render(content)}</div>;
  return <div className={root}>
    <DashboardHeading data={data} />
    {rows.length ? <DashboardGrid rows={rows} content={content} widths={widths} />
      : <Link className={buttonVariants({ variant: "outline" })} href="/settings#dashboard">Choose dashboard cards</Link>}
  </div>;
}

function EarningsCard({ totals, comparison, periods, openingRange = "remember", preview }: { totals: DashboardTotals; comparison: DashboardData["weekComparison"]; periods: PayPeriodSummary[]; openingRange?: DashboardOptions["earningsDefault"]; preview: boolean }) {
  const { formatMinutes } = useDisplay();
  const pickerId = useId();
  const { monthOptions, period, preset, worked, custom, summary, description, rangeOptions, pickerKey, netCents, choosePreset, changeRange, setPeriodJob } = useEarningsRange({ totals, periods, openingRange, preview });

  const minutes = worked?.minutes ?? summary.minutes;
  const showComparison = preset === "week";
  return <section aria-labelledby={`${pickerId}-title`} className={cn("premium-card @container", styles.card)}>
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 id={`${pickerId}-title`} className={styles.title}>Earnings</h2>
      <div className="w-full @min-[20rem]:w-44 @min-[20rem]:shrink-0">
        <span id={`${pickerId}-range`} className="sr-only">Earnings period</span>
        <PremiumSelect key={pickerKey} name="earnings-range" labelledBy={`${pickerId}-range`} defaultValue={preset} options={rangeOptions} onValueChange={(value) => choosePreset(value as DashboardRange)} />
      </div>
    </div>
    <p className={cn(styles.sub, "mt-2")}>{description}</p>
    {worked && periods.length > 1 && <div className="mt-4">
      <p id={`${pickerId}-job`} className="mb-1.5 text-[0.8125rem] font-medium">Pay period job</p>
      <PremiumSelect name="earnings-job" labelledBy={`${pickerId}-job`} defaultValue={period.jobId} options={periods.map(({ jobId, jobName }) => ({ value: jobId, label: jobName }))} onValueChange={setPeriodJob} />
    </div>}
    {preset === "custom" && custom && <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <div>
        <p id={`${pickerId}-from`} className="mb-1.5 text-[0.8125rem] font-medium text-[var(--muted-foreground)]">From</p>
        <PremiumSelect name="earnings-range-from" labelledBy={`${pickerId}-from`} defaultValue={custom.from} options={monthOptions} onValueChange={(value) => changeRange({ preset, custom: { from: value, to: custom.to } })} />
      </div>
      <div>
        <p id={`${pickerId}-to`} className="mb-1.5 text-[0.8125rem] font-medium text-[var(--muted-foreground)]">To</p>
        <PremiumSelect name="earnings-range-to" labelledBy={`${pickerId}-to`} defaultValue={custom.to} options={monthOptions} onValueChange={(value) => changeRange({ preset, custom: { from: custom.from, to: value } })} />
      </div>
    </div>}
    {/* Net is the answer, so it is the one large figure, with hours beside it.
        Gross, tax and deductions explain it, so they read as one receipt line. */}
    <dl className={styles.earningsHero}>
      <div><dt>Net earned</dt><dd className={styles.earningsNet}><Amount cents={netCents} tone="earned" /></dd>
        {showComparison && <Change now={netCents} before={comparison.previous.earnings.netCents} format={formatCents} />}
      </div>
      <div><dt>Hours worked</dt><dd className={styles.figureSide}>{formatMinutes(minutes)}</dd>
        {showComparison && <Change now={minutes} before={comparison.previous.minutes} format={formatMinutes} />}
      </div>
    </dl>
    {showComparison && <p className="mt-3 text-xs text-[var(--muted-foreground)]">Compared with last week through {comparison.throughLabel}</p>}
    <dl className={styles.receipt}>
      <div><dt>Gross</dt><dd>{formatCents(worked?.grossCents ?? summary.earnings.grossCents)}</dd></div>
      {worked ? <div><dt>Tax and deductions</dt><dd>{withheld(worked.grossCents - worked.netCents)}</dd></div> : <>
        <div><dt>Tax</dt><dd>{withheld(summary.earnings.taxCents)}</dd></div>
        <div><dt>Deductions</dt><dd>{withheld(summary.earnings.deductionCents)}</dd></div>
      </>}
    </dl>
    {!worked && <JobSplit jobs={summary.jobs} total={netCents} />}
  </section>;
}

/** How a figure moved against the same stretch of last week. */
function Change({ now, before, format }: { now: number; before: number; format: (value: number) => string }) {
  const change = now - before;
  return <dd className={styles.change}>
    <b className={change > 0 ? styles.earned : undefined}>{change === 0 ? "No change" : `${change > 0 ? "+" : "−"}${format(Math.abs(change))}`}</b> from {format(before)}
  </dd>;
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

  return <section id="pay-periods" className="premium-card scroll-mt-5 overflow-hidden">
    {/* The whole header is the toggle, not just the chevron. */}
    <h2>
      <button type="button" onClick={toggle} aria-expanded={open} aria-controls={contentId} className={cn(styles.periodsToggle, "group")}>
        <span className={styles.title}>Pay periods</span>
        <ChevronDown aria-hidden="true" className={cn("size-4 text-[var(--muted-foreground)] transition-[rotate,color] duration-[var(--dur-morph)] ease-[var(--ease-out)] group-hover:text-[var(--foreground)]", !open && "-rotate-90")} />
      </button>
    </h2>
    <div id={contentId} inert={!open} className={cn("card-collapse", open && "is-open", canAnimate && "can-animate")}>
      <div>
        <div className="px-[var(--gutter)] pb-3"><div className={styles.list}>
          <div aria-hidden="true" className={cn(styles.listHead, styles.periodHead)}><span>Job</span><span>Period</span><span>Progress</span><span className={styles.end}>Worked</span><span className={styles.end}>Planned</span><span className={styles.end}>So far</span><span className={styles.end}>Payday</span></div>
          <ul className={styles.rows}>{periods.map((period) => <PayPeriodRow key={period.jobId} period={period} today={today} />)}</ul>
        </div></div>
      </div>
    </div>
  </section>;
}

function PayPeriodRow({ period, today }: { period: PayPeriodSummary; today: string }) {
  const { formatMinutes, formatPayDay, formatPayPeriod } = useDisplay();
  const { current } = period;
  const days = current.payday ? daysBetween(today, current.payday) : null;
  const when = days === null ? null : days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `in ${days} days`;
  // `end` is the first day after the period.
  const length = Math.max(1, daysBetween(current.start, current.end));
  const day = Math.min(length, Math.max(1, daysBetween(current.start, today) + 1));
  const payday = current.payday ? formatPayDay(current.payday, true) : "Not set";

  return <li><Link href={`/pay-periods?job=${encodeURIComponent(period.jobId)}`} aria-label={`${period.jobName}: ${formatCents(current.worked.netCents)} so far. All pay periods`} className={styles.periodRow}>
    <span className="flex min-w-0 items-center gap-2.5"><span aria-hidden="true" className={styles.dot} style={{ background: period.jobColor }} /><span className={cn(styles.rowName, "truncate")} title={period.jobName}>{period.jobName}</span></span>
    <span className={cn(styles.wide, "text-[var(--muted-foreground)]")} title={period.scheduleLabel}>{formatPayPeriod(current)}</span>
    <span className={cn(styles.wide)}><span className={styles.progress} style={{ "--at": `${(day / length) * 100}%` } as CSSProperties}><i />Day {day} of {length}</span></span>
    <span className={cn(styles.wide, styles.end)}>{formatMinutes(current.worked.minutes)}</span>
    <span className={cn(styles.wide, styles.end, "text-[var(--muted-foreground)]")} title="Planned shifts left in this period, after tax and deductions">{current.scheduled.netCents > 0 ? `+${formatCents(current.scheduled.netCents)}` : "–"}</span>
    <span className={cn(styles.end, "font-semibold", earnedTone(current.worked.netCents))}>{formatCents(current.worked.netCents)}</span>
    <span className={cn(styles.wide, styles.end)}>{payday}{when && <span className="block text-xs text-[var(--muted-foreground)]">{when}</span>}</span>
    <span className={cn(styles.narrow, "min-w-0 pl-[18px] text-xs leading-5 text-[var(--muted-foreground)]")}>{formatPayPeriod(current)}, day {day} of {length}<br />Payday {payday}{when && `, ${when.toLowerCase()}`}</span>
    <span className={cn(styles.narrow, styles.end, "text-xs leading-5 text-[var(--muted-foreground)]")}>{formatMinutes(current.worked.minutes)}<br />{current.scheduled.netCents > 0 && `+${formatCents(current.scheduled.netCents)} planned`}</span>
  </Link></li>;
}

/** Each job's share of the period's net: one bar, then the jobs largest first. */
function JobSplit({ jobs, total }: { jobs: PeriodJobTotal[]; total: number }) {
  const { formatMinutes } = useDisplay();
  if (!jobs.length) return <p className={cn(styles.sub, "mt-5")}>No worked shifts in this period.</p>;
  const ordered = [...jobs].sort((left, right) => right.netCents - left.netCents);
  return <div className="mt-5">
    <h3 className="mb-3 text-sm font-semibold">By job</h3>
    {total > 0 && <div aria-hidden="true" className={styles.split}>
      {ordered.filter((job) => job.netCents > 0).map((job) => <span key={job.id} style={{ width: `${(job.netCents / total) * 100}%`, background: job.color }} />)}
    </div>}
    <ul className={styles.jobRows}>
      {ordered.map((job) => <li key={job.id}>
        <span aria-hidden="true" className={styles.dot} style={{ background: job.color }} />
        <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{job.name}</span>
        <span className="whitespace-nowrap text-xs text-[var(--muted-foreground)]">{formatMinutes(job.minutes)}{total > 0 && `, ${Math.round((job.netCents / total) * 100)}%`}</span>
        <span className="whitespace-nowrap font-semibold">{formatCents(job.netCents)}</span>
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
  return <div className={cn("min-w-44 rounded-[10px] border bg-[var(--card)] p-3 text-[0.8125rem] shadow-[0_12px_28px_-8px_rgb(16_24_40/0.18)]", className)}>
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
  return <div role="group" aria-label="Show" className="inline-flex shrink-0 rounded-[10px] bg-[var(--surface-subtle)] p-[3px]">
    {(["earnings", "hours"] as const).map((option) => <button key={option} type="button" aria-pressed={value === option} onClick={() => onChange(option)} className={cn(
      "press min-h-11 rounded-[8px] px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:min-h-8",
      value === option ? "bg-[var(--card)] text-[var(--foreground)] shadow-[0_1px_2px_rgb(16_24_40/0.12)]" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]",
    )}>{option === "earnings" ? "Earnings" : "Hours"}</button>)}
  </div>;
}

/**
 * The last six months by job, as earnings or as hours: one chart with a
 * switch, where there used to be two identical charts a screen apart. The
 * choice is remembered per device; the first paint is earnings.
 */
function HistoryChart({ allocation }: { allocation: MonthlyJobAllocation }) {
  const { formatMinutes } = useDisplay();
  const { metric, setMetric, isEarnings, coarsePointer, months, chartData, ticks, readout, pinnedMonthKey, pinMonthAt, monthTotal } = useHistory(allocation, true);
  const title = "Last six months";

  const total = months.reduce((sum, month) => sum + monthTotal(month), 0);
  // The month in progress would drag the average down, so it is left out once
  // there is a finished month to average.
  const finished = months.length > 1 ? months.slice(0, -1) : months;
  const average = finished.length ? Math.round(finished.reduce((sum, month) => sum + monthTotal(month), 0) / finished.length) : 0;
  const best = months.reduce<(typeof months)[number] | null>((top, month) => (!top || monthTotal(month) > monthTotal(top) ? month : top), null);
  const show = (value: number) => isEarnings ? <Amount cents={value} /> : formatMinutes(Math.round(value / 60) * 60);

  return <section aria-labelledby="history-title" className={cn("premium-card", styles.card)}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="history-title" className={styles.title}>{title}</h2>
      <MetricSwitch value={metric} onChange={setMetric} />
    </div>
    <p className={cn(styles.sub, "mt-2")}>{isEarnings ? "Net pay" : "Hours worked"} by job. {coarsePointer ? "Tap" : "Hover"} a month for its breakdown.</p>
    {allocation.series.length && months.length ? <>
      <dl className={styles.stats}>
        <div><dt>Total</dt><dd className={styles.figureSide}>{show(total)}</dd></div>
        <div><dt>Average a month</dt><dd className={styles.figureSide}>{show(average)}</dd></div>
        {best && <div><dt>Best month, {best.label}</dt><dd className={styles.figureSide}>{show(monthTotal(best))}</dd></div>}
      </dl>
      {/* Each entry wraps as a unit rather than mid-name, so a legend that needs
          two lines still reads as a list of jobs. */}
      <div className="mb-2 mt-5 flex flex-wrap gap-x-4 gap-y-2" aria-label={`${title} legend`}>{allocation.series.map((series) => <span key={series.key} className="flex min-w-0 max-w-full items-center gap-2 text-xs text-[var(--muted-foreground)]"><i className={styles.dot} style={{ background: series.color }} /><span className="truncate" title={series.name}>{series.name}</span></span>)}{average > 0 && <span className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]"><i className="w-4 border-t-[1.5px] border-dashed border-[var(--muted-foreground)]" />Monthly average</span>}</div>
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
          average={average}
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
    </> : <p className="py-20 text-center text-sm text-[var(--muted-foreground)]">No worked shifts in this six-month period.</p>}
  </section>;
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

  return <div className="mb-5 flex flex-wrap items-end justify-between gap-3 sm:mb-6">
    <div className="min-w-0">
      <h1 className="font-display text-[1.625rem] font-medium leading-tight tracking-[-0.03em] sm:text-[1.875rem]">{firstName ? `${greeting}, ${firstName}.` : `${greeting}.`}</h1>
      <p className="mt-1.5 text-[0.8125rem] text-[var(--muted-foreground)]" title={`Times shown in ${timeZone}`}>{stamp(now, timeZone, "EEEE, MMMM d")}</p>
    </div>
    {data.isDemo && <span className="text-[0.8125rem] text-[var(--muted-foreground)]">Sample data</span>}
  </div>;
}

function FirstRun() {
  return <section aria-labelledby="first-run-title" className={cn("premium-card", styles.card)}>
    <h2 id="first-run-title" className={styles.title}>Three steps to your first forecast</h2>
    <p className={cn(styles.sub, "mt-1")}>Nothing is tracked yet. This takes about a minute.</p>
    <ol className="mt-6 grid gap-6 md:grid-cols-3 md:gap-0">
      {FIRST_RUN_STEPS.map((step, index) => <li key={step.href} className="flex flex-col border-t pt-6 first:border-t-0 first:pt-0 md:border-l md:border-t-0 md:px-6 md:pt-0 md:first:border-l-0 md:first:pl-0 md:last:pr-0">
        <p className="text-base font-semibold">{index + 1}. {step.title}</p>
        <p className={cn(styles.sub, "mt-2 flex-1")}>{step.body}</p>
        <Link href={step.href} className={cn(buttonVariants({ size: "sm", variant: index === 0 ? "default" : "outline" }), "mt-4 self-start")}>{step.cta}<ArrowRight aria-hidden="true" className="size-4" /></Link>
      </li>)}
    </ol>
  </section>;
}
