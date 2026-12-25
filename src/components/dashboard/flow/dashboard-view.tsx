"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import classic from "@/components/dashboard/classic/dashboard.module.css";
import { NextShiftCard } from "@/components/dashboard/classic/next-shift-card";
import { WeekCard } from "@/components/dashboard/classic/week-card";
import { ArchivedJobsOnly, DashboardHeading, PaycheckSplit, useClockAnchor, usePaychecks, weekRangeLabel, type DashboardViewProps } from "@/components/dashboard/dashboard-shared";
import { useDisplay } from "@/components/display-provider";
import { RowsToCome } from "@/components/first-step";
import { ShiftClock } from "@/components/shifts/shift-clock";
import { buttonVariants } from "@/components/ui/button";
import { IntentLink } from "@/components/ui/intent-link";
import { useLiveWeekJobs } from "@/components/use-live-week";
import type { RecentCompletedShift } from "@/lib/dashboard-insights";
import { dashboardRows } from "@/lib/display-preferences";
import { formatCents } from "@/lib/earnings";
import type { PayPeriodSummary } from "@/lib/pay-period";
import { withReturn } from "@/lib/return-path";
import { withLiveMinutes } from "@/lib/shift-timer";
import { cn } from "@/lib/utils";
import { FlowCard, FlowGrid } from "./dashboard-grid";
import { LayoutGrid } from "@/components/dashboard/layout-grid";
import { arrangedCards } from "@/lib/dashboard-layout";
import { EarningsCard } from "./earnings-card";
import { HistoryCard } from "./history-card";
import { PayClimb } from "./pay-climb";
import { FirstStep } from "./first-look";
import styles from "./dashboard.module.css";

/**
 * Flow, the default Overview design: Classic's weekly limit card, then one column with the next shifts and
 * paydays beside it. Figures and remembered choices come from
 * `dashboard-shared.tsx`. An account with no shift yet gets the same page: Up
 * next holds its first step, and the empty cards the shape of what will fill them.
 */
export function FlowDashboardView({ data, timer = null, clock, preview }: DashboardViewProps) {
  const display = useDisplay();
  const cards = preview?.cards ?? display.cards;
  const options = preview?.options ?? display.dashboardOptions;
  useClockAnchor(Boolean(preview));
  const live = useLiveWeekJobs(data.weekCap.jobs, timer, data.snapshotAt, data.viewer.timeZone, data.viewer.weekStartsOn);
  if (!timer && !data.isDemo && data.jobs.length === 0 && data.hasAnyShift && !live.jobs.some((job) => job.usedMinutes + job.scheduledMinutes > 0)) return <><DashboardHeading data={data} /><ArchivedJobsOnly /></>;

  const { timeZone, weekStartsOn } = data.viewer;
  const rangeLabel = weekRangeLabel(data.viewer, data.snapshotAt, display);
  const upcoming = new Set(data.weekDays.flatMap((day) => day.shifts).filter((shift) => Date.parse(shift.startsAt) > Date.parse(data.snapshotAt)).map((shift) => shift.id));
  const content = {
    cap: <div className={classic.root}><WeekCard jobs={live.jobs} workedMinutes={data.weekCap.workedMinutes + live.workedDelta} limitMinutes={data.globalLimitMinutes} activeBreakLabel={data.activeBreakLabel} rangeLabel={rangeLabel} upcomingCount={upcoming.size} detail={options.capDetail} /></div>,
    climb: <PayClimb steps={data.payClimb} days={data.weekDays} jobs={withLiveMinutes(data.jobs, live.jobs)} weekStartsAt={data.weekStartsAt} weekEndsAt={data.weekEndsAt} snapshotAt={data.snapshotAt} timeZone={timeZone} rangeLabel={rangeLabel} remainingShiftCount={data.weekForecast.remainingShiftCount} />,
    next: !timer && !preview && !data.hasAnyShift ? <FirstStep job={data.jobs[0]} /> : <div className={cn(styles.card, styles.next)}><NextShiftCard current={data.currentShift} upcoming={data.upcomingShifts} timeZone={timeZone} snapshotAt={data.snapshotAt} count={options.nextCount} /></div>,
    payday: <PaydayCard noJob={data.jobs.length === 0} periods={data.payPeriods} snapshotAt={data.snapshotAt} timeZone={timeZone} />,
    earnings: <EarningsCard key={options.earningsDefault} data={data} openingRange={options.earningsDefault} preview={Boolean(preview)} timer={timer} />,
    history: <HistoryCard allocation={data.monthlyJobAllocation} />,
    periods: <PayPeriodsCard periods={data.payPeriods} />,
    recent: <RecentShifts shifts={data.recentShifts.slice(0, options.recentCount ?? 5)} timeZone={timeZone} />,
    clock: clock && <div id="clock" className={cn("scroll-mt-24", styles.clock)}>
      <ShiftClock timer={clock.timer} jobs={data.jobs} initialJobId={clock.initialJobId} timeZone={timeZone} weekStartsOn={weekStartsOn} snapshotAt={data.snapshotAt} />
    </div>,
  };
  if (preview) return <>{preview.render(content)}</>;
  const rows = dashboardRows(cards, data.payPeriods.length > 0, !!clock && (!!timer || data.jobs.length > 0), !!timer, options.widths, "flow");
  const arranged = arrangedCards(options.layout, rows);
  return <>
    <DashboardHeading data={data} />
    {arranged ? <LayoutGrid items={arranged} cards={rows.flat()} content={content} Card={FlowCard} keepSide />
      : rows.length ? <FlowGrid rows={rows} content={content} widths={options.widths} />
      : <Link className={buttonVariants({ variant: "outline" })} href="/settings#dashboard">Choose dashboard cards</Link>}
  </>;
}

/** Every paycheck still to come by date, the next one largest. One row a job and period, never summed. */
function PaydayCard({ noJob, periods, snapshotAt, timeZone }: { noJob: boolean; periods: PayPeriodSummary[]; snapshotAt: string; timeZone: string }) {
  const { next, later, hiddenCount, showAll, hasDates, emptyNote } = usePaychecks(periods, snapshotAt, timeZone);
  return <section aria-labelledby="next-payday-title" className={styles.card}>
    <div className={styles.head}>
      <h2 id="next-payday-title" className={styles.title}>Payday</h2>
      {next || hasDates
        ? <Link href="/pay-periods" className={styles.link}><span className="sr-only">Pay </span>Periods<ArrowUpRight aria-hidden="true" /></Link>
        : !noJob && <Link href="/jobs" className={styles.link}>Set up<ArrowUpRight aria-hidden="true" /></Link>}
    </div>
    {next ? <ul className={styles.paychecks}>
      {[next, ...later].map((paycheck) => <li key={paycheck.key}>
        <i aria-hidden="true" className={styles.dot} style={{ background: paycheck.jobColor }} />
        <span className="min-w-0"><b>{paycheck.date}</b> <span className={styles.when}>{paycheck.when}</span><small>{paycheck.jobName}</small></span>
        {/* Green once it is all earned, grey while some is still to come. */}
        <span className="text-right" title="Estimated take-home, after tax and deductions">
          <b className={cn(styles.paycheck, paycheck.toComeCents > 0 || paycheck.netCents <= 0 ? styles.plan : styles.money)}>{formatCents(paycheck.netCents)}</b>
          {paycheck.toComeCents > 0 && <small><PaycheckSplit earnedCents={paycheck.earnedCents} toComeCents={paycheck.toComeCents} /></small>}
        </span>
      </li>)}
    </ul> : <><p className={cn(styles.sub, "mt-1.5 mb-2")}>{noJob ? "Your next paychecks, by date." : emptyNote}</p>{!hasDates && <RowsToCome kind="paycheck" rows={2} />}</>}
    {hiddenCount > 0 && <button type="button" onClick={showAll} className={cn(styles.link, "mt-1")}>Show {hiddenCount} more</button>}
  </section>;
}

/** The pay period each job is in, side by side: earned so far, and what is still planned in it. Never summed. */
function PayPeriodsCard({ periods }: { periods: PayPeriodSummary[] }) {
  const { formatPayPeriod } = useDisplay();
  return <section id="pay-periods" aria-labelledby="pay-periods-title" className={cn(styles.card, "scroll-mt-5 overflow-hidden")}>
    <div className={styles.head}>
      <h2 id="pay-periods-title" className={styles.title}>Pay periods</h2>
      <Link href="/pay-periods" className={styles.link}>Open<span className="sr-only"> pay periods</span><ArrowUpRight aria-hidden="true" /></Link>
    </div>
    <ul className={styles.stubs}>
      {periods.map(({ jobId, jobName, jobColor, scheduleLabel, current }) => <li key={jobId}><IntentLink href={`/pay-periods?job=${encodeURIComponent(jobId)}`} title={scheduleLabel}>
        <span className="flex items-baseline gap-2 font-semibold"><i aria-hidden="true" className={styles.dot} style={{ background: jobColor }} /><span className="min-w-0 [overflow-wrap:anywhere]">{jobName}</span></span>
        <b className={current.worked.netCents > 0 ? styles.money : styles.plan}>{formatCents(current.worked.netCents)}</b>
        <span className={styles.sub}>{formatPayPeriod(current)}</span>
        {current.scheduled.netCents > 0 && <span className={cn(styles.sub, "tabular-nums")}>+{formatCents(current.scheduled.netCents)} planned</span>}
      </IntentLink></li>)}
    </ul>
  </section>;
}

/** The latest completed shifts, each one row: date, job and times, hours, then what it paid. */
function RecentShifts({ shifts, timeZone }: { shifts: RecentCompletedShift[]; timeZone: string }) {
  const { formatMinutes, stamp } = useDisplay();
  const dayOf = (iso: string) => formatInTimeZone(iso, timeZone, "yyyy-MM-dd");
  return <section aria-labelledby="recent-shifts-title" className={styles.card}>
    <div className={cn(styles.head, "mb-2")}>
      <h2 id="recent-shifts-title" className={styles.title}>Recent shifts</h2>
      {shifts.length > 0 && <Link href="/shifts?show=worked" className={styles.link}><span className="sr-only">Shift </span>Log<ArrowUpRight aria-hidden="true" /></Link>}
    </div>
    {shifts.length > 0 ? <ul>
      {shifts.map((shift) => {
        const clock = dayOf(shift.startsAt) === dayOf(shift.endsAt) ? "h:mm a" : "MMM d, h:mm a";
        return <li key={shift.id}><IntentLink href={withReturn(`/shifts/${shift.id}/edit`, "/")} className={styles.recent}>
          <time dateTime={shift.endsAt} className={styles.tile}><span>{stamp(shift.endsAt, timeZone, "MMM")}</span><b>{stamp(shift.endsAt, timeZone, "d")}</b></time>
          <span className="min-w-0">
            <span className="flex items-baseline gap-2 font-semibold"><i aria-hidden="true" className={styles.dot} style={{ background: shift.jobColor }} /><span className="min-w-0 [overflow-wrap:anywhere]">{shift.jobName}</span></span>
            <span className={cn(styles.sub, "block tabular-nums")}>{stamp(shift.endsAt, timeZone, "EEE")}, {stamp(shift.startsAt, timeZone, clock)} – {stamp(shift.endsAt, timeZone, clock)}</span>
          </span>
          <span className={styles.recentHours}>{formatMinutes(shift.minutes)}</span>
          <span className={cn("text-right tabular-nums", shift.netCents > 0 ? styles.money : styles.plan)}>{formatCents(shift.netCents)}<span className="sr-only"> take-home</span></span>
        </IntentLink></li>;
      })}
    </ul> : <><p className={cn(styles.sub, "-mt-1 mb-1")}>Shifts you finish land here, with what each one paid.</p><RowsToCome kind="shift" rows={3} /></>}
  </section>;
}
