import { useId } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { isClockOnly, useEarningsRange, withheld, type DashboardRange } from "@/components/dashboard/dashboard-shared";
import { useDisplay } from "@/components/display-provider";
import { PremiumSelect } from "@/components/ui/premium-select";
import type { DashboardOptions } from "@/lib/dashboard-options";
import { formatCents } from "@/lib/earnings";
import { shiftMonthKey } from "@/lib/earnings-range";
import type { LiveTimer } from "@/lib/shift-timer";
import type { DashboardData, PeriodTotals } from "@/lib/types";
import { cn } from "@/lib/utils";
import styles from "./dashboard.module.css";

const monthName = (key: string) => formatInTimeZone(`${key}-15T12:00:00Z`, "UTC", "MMMM");

/**
 * What the chosen stretch paid, beside how it got there, drawn as a receipt.
 * The switch has this week, last week and one more place, this month until the
 * viewer rests on it (or taps it, or opens it with the keys) and picks another
 * of the periods the other designs list.
 */
export function EarningsCard({ data, openingRange = "remember", preview, timer }: { data: DashboardData; openingRange?: DashboardOptions["earningsDefault"]; preview: boolean; timer: LiveTimer | null }) {
  const { formatMinutes } = useDisplay();
  const id = useId();
  const { totals, payPeriods: periods, weekComparison, earlier } = data;
  const clockRunning = isClockOnly(timer);
  const { monthOptions, period, preset, worked, custom, summary, description, rangeOptions, pickerKey, netCents, choosePreset, changeRange, setPeriodJob } = useEarningsRange({ totals, periods, openingRange, preview, clockRunning, lastWeek: earlier.lastWeek });
  const month = formatInTimeZone(data.snapshotAt, data.viewer.timeZone, "yyyy-MM");
  const others = rangeOptions.filter(({ value }) => value !== "week")
    .map((option) => option.value === "thisMonth" ? { ...option, short: monthName(month) } : option.value === "custom" && preset !== "custom" ? { ...option, short: "Custom" } : option)
    .sort((a, b) => Number(b.value === "thisMonth") - Number(a.value === "thisMonth"));
  const onOthers = others.some(({ value }) => value === preset);

  const before: Partial<Record<DashboardRange, [PeriodTotals, string]>> = {
    week: [weekComparison.previous, "last week by this time"],
    lastWeek: [earlier.weekBefore, "the week before"],
    thisMonth: [earlier.lastMonthByNow, `${monthName(shiftMonthKey(month, -1))} by this day`],
  };
  const [previous, than] = before[preset] ?? [];
  const change = previous?.minutes ? netCents - previous.earnings.netCents : null;
  const jobs = worked ? [] : [...summary.jobs].sort((left, right) => right.netCents - left.netCents);
  const taxed = jobs.filter((job) => job.taxCents > 0);

  return <section aria-labelledby={`${id}-title`} className={styles.card}>
    <div className={styles.head}>
      <h2 id={`${id}-title`} className={styles.title}>Earnings</h2>
      <div role="group" aria-labelledby={`${id}-range`} className={styles.switch}>
        <span id={`${id}-range`} className="sr-only">Earnings period</span>
        {([["week", "This week"], ["lastWeek", "Last week"]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={preset === value} onClick={() => choosePreset(value)} className={styles.segment}>{label}</button>)}
        {others.length > 0 && <PremiumSelect key={pickerKey} name="earnings-range" labelledBy={`${id}-range`} segment={{ pressed: onOthers }} className={cn(styles.segment, onOthers && styles.segmentOn)}
          defaultValue={onOthers ? preset : others[0].value} options={others} onValueChange={(value) => choosePreset(value as DashboardRange)} />}
      </div>
    </div>
    {(!before[preset] || (preset === "week" && clockRunning)) && <p className={cn(styles.sub, "mt-3")}>{description}</p>}
    {worked && periods.length > 1 && <div className="mt-4 sm:max-w-64">
      <p id={`${id}-job`} className="mb-1.5 text-[0.8125rem] font-medium">Pay period job</p>
      <PremiumSelect name="earnings-job" labelledBy={`${id}-job`} defaultValue={period.jobId} options={periods.map(({ jobId, jobName }) => ({ value: jobId, label: jobName }))} onValueChange={setPeriodJob} />
    </div>}
    {preset === "custom" && custom && <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {([["from", "From"], ["to", "To"]] as const).map(([end, label]) => <div key={end}>
        <p id={`${id}-${end}`} className="mb-1.5 text-[0.8125rem] font-medium text-[var(--muted-foreground)]">{label}</p>
        <PremiumSelect name={`earnings-range-${end}`} labelledBy={`${id}-${end}`} defaultValue={custom[end]} options={monthOptions} onValueChange={(value) => changeRange({ preset, custom: { ...custom, [end]: value } })} />
      </div>)}
    </div>}

    <div className={styles.earnBox}><div className={styles.earn}>
      <div className="min-w-0">
        <p className={styles.sub}>Take-home</p>
        <p className={cn(styles.earnAmount, netCents <= 0 && styles.quiet)}>{formatCents(netCents)}</p>
        <p className={styles.sub} title={preset === "week" ? `Last week through ${weekComparison.throughLabel}` : undefined}>
          <b className="font-semibold tabular-nums text-[var(--foreground)]">{formatMinutes(worked?.minutes ?? summary.minutes)}</b> worked{change !== null && (change === 0 ? `, the same as ${than}` : `, ${formatCents(Math.abs(change))} ${change > 0 ? "more" : "less"} than ${than}`)}
        </p>
        {netCents > 0 && jobs.length > 0 && <div aria-hidden="true" className={styles.split}>
          {jobs.filter((job) => job.netCents > 0).map((job) => <i key={job.id} style={{ flexGrow: job.netCents, background: job.color }} />)}
        </div>}
        {jobs.length > 0 && <ul className={styles.byJob} aria-label="By job">
          {jobs.map((job) => <li key={job.id}><i aria-hidden="true" className={styles.dot} style={{ background: job.color }} /><span className="min-w-0 [overflow-wrap:anywhere]">{job.name}</span><b>{formatCents(job.netCents)}</b></li>)}
        </ul>}
      </div>
      <dl className={styles.receipt}>
        <div><dt>Gross pay</dt><dd>{formatCents(worked?.grossCents ?? summary.earnings.grossCents)}</dd></div>
        {worked ? <div><dt>Tax and deductions</dt><dd>{withheld(worked.grossCents - worked.netCents)}</dd></div> : <>
          {jobs.length > 1 && taxed.length > 0
            ? taxed.map((job) => <div key={job.id}><dt>Tax, {job.name}</dt><dd>{withheld(job.taxCents)}</dd></div>)
            : <div><dt>Tax</dt><dd>{withheld(summary.earnings.taxCents)}</dd></div>}
          <div><dt>Deductions</dt><dd>{withheld(summary.earnings.deductionCents)}</dd></div>
        </>}
        <div className={styles.receiptTotal}><dt>You keep</dt><dd className={netCents > 0 ? styles.money : undefined}>{formatCents(netCents)}</dd></div>
      </dl>
    </div></div>
  </section>;
}
