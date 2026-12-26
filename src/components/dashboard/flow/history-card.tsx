import { useEffect, useRef, useState, type CSSProperties } from "react";
import { breakdownFor, MONTH_CHART, useHistory, type MonthBreakdownData } from "@/components/dashboard/dashboard-shared";
import { useDisplay } from "@/components/display-provider";
import { formatCents } from "@/lib/earnings";
import type { MonthlyJobAllocation } from "@/lib/types";
import { cn } from "@/lib/utils";
import styles from "./dashboard.module.css";
import { MonthsToCome } from "./first-look";

/**
 * The last six months by job, as earnings or hours. Plain boxes rather than
 * the chart library the other designs load. The bars grow the first time the
 * chart is on screen, and move to their new height when the measure changes.
 * A mouse or the Tab key shows a month's split over its bar; on a touch screen
 * a tap puts it under the chart.
 */
export function HistoryCard({ allocation }: { allocation: MonthlyJobAllocation }) {
  const { formatMinutes } = useDisplay();
  const { metric, setMetric, isEarnings, coarsePointer, months, ticks, readout, pinnedMonthKey, pinMonthAt } = useHistory(allocation, true);
  const chart = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !chart.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
    }, { threshold: 0.4 });
    observer.observe(chart.current);
    return () => observer.disconnect();
  }, [seen]);
  const top = ticks[ticks.length - 1] || 1;
  const format = (value: number) => isEarnings ? formatCents(value) : formatMinutes(value);
  const tickLabel = (tick: number) => isEarnings ? `$${(tick / 100).toLocaleString("en-US")}` : `${tick / 60}h`;

  return <section aria-labelledby="history-title" className={styles.card}>
    <div className={styles.head}>
      <h2 id="history-title" className={styles.title}>Last six months</h2>
      {allocation.series.length > 0 && <div role="group" aria-label="Show" className={styles.switch}>
        {(["earnings", "hours"] as const).map((option) => <button key={option} type="button" aria-pressed={metric === option} onClick={() => setMetric(option)} className={styles.segment}>{option === "earnings" ? "Earnings" : "Hours"}</button>)}
      </div>}
    </div>
    {allocation.series.length && months.length ? <>
      <ul className="mt-3 flex flex-wrap gap-x-[18px] gap-y-1.5 text-sm text-[var(--muted-foreground)]" aria-label="Jobs">
        {allocation.series.map((series) => <li key={series.key} className="flex min-w-0 items-center gap-2"><i aria-hidden="true" className={styles.dot} style={{ background: series.color }} /><span className="min-w-0 [overflow-wrap:anywhere]">{series.name}</span></li>)}
      </ul>
      <div ref={chart} {...MONTH_CHART} className={cn(styles.chart, seen && styles.chartSeen)}>
        <div aria-hidden="true" className={styles.axis}>
          <span>{tickLabel(top)}</span>
          {ticks.map((tick) => <span key={tick} style={{ bottom: `${tick / top * 100}%` }}>{tickLabel(tick)}</span>)}
        </div>
        <div className={styles.months}>
          <div aria-hidden="true" className={styles.lines}>{ticks.map((tick) => <i key={tick} style={{ bottom: `${tick / top * 100}%` }} />)}</div>
          {months.map((month, index) => {
            const breakdown = breakdownFor(allocation, month.key, isEarnings)!;
            const values = isEarnings ? month.netCents : month.loggedMinutes;
            return <button key={month.key} type="button" aria-label={`${month.label}: ${format(breakdown.total)}`} aria-pressed={coarsePointer ? pinnedMonthKey === month.key : undefined} onClick={coarsePointer ? () => pinMonthAt(index) : undefined} className={styles.month}>
              <span className={styles.bar} style={{ "--month": index } as CSSProperties}>
                {/* The first job sits at the foot of every bar. */}
                {[...allocation.series].reverse().filter((series) => (values[series.key] ?? 0) > 0).map((series) => <i key={series.key} style={{ height: `${values[series.key] / top * 100}%`, background: series.color }} />)}
              </span>
              <span>{month.label}</span>
              {!coarsePointer && <span className={cn(styles.tip, index > months.length / 2 && styles.tipLeft)}><Breakdown {...breakdown} format={format} /></span>}
            </button>;
          })}
        </div>
      </div>
      {coarsePointer && readout && <div className="mt-4 rounded-xl bg-[var(--surface-subtle)] p-3.5"><Breakdown {...readout} format={format} /></div>}
    </> : <><p className={cn(styles.sub, "mt-3")}>Each month you work adds a bar, split by job.</p><MonthsToCome labels={allocation.months.map((month) => month.label)} /></>}
  </section>;
}

/** Spans, so it can sit inside a month's button. */
function Breakdown({ label, rows, total, format }: MonthBreakdownData & { format: (value: number) => string }) {
  return <span className={styles.breakdown}>
    <span className="font-semibold"><span>{label}</span><span>{format(total)}</span></span>
    {rows.length ? rows.map((row) => <span key={row.key}><span className="flex min-w-0 items-center gap-2"><i aria-hidden="true" className={styles.dot} style={{ background: row.color }} /><span className="min-w-0 [overflow-wrap:anywhere]">{row.name}</span></span><span>{format(row.value)}</span></span>) : <span>Nothing worked this month.</span>}
  </span>;
}
