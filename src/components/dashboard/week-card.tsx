import { useDisplay } from "@/components/display-provider";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { CSSProperties } from "react";
import { buildJobLimitRows, buildWeekMeter, limitPosition, type WeekMeter, type CapJob } from "@/lib/week-meter";
import type { WorkDay } from "@/lib/dashboard-insights";
import type { JobSummary } from "@/lib/types";
import { cn, splitMinutes } from "@/lib/utils";
import styles from "./dashboard.module.css";

export const TONE_TEXT = {
  calm: "text-[var(--foreground)]",
  warning: "text-[var(--warning-ink)]",
  danger: "text-[var(--danger-ink)]",
} as const;

const ink = (color: string) => ({ "--job": color }) as CSSProperties;

/** The overall limit, said once, where the eye lands first. */
function CapState({ meter }: { meter: WeekMeter }) {
  if (meter.limitMinutes === null) return <Link href="/settings#week" className={styles.link}>Set a weekly limit</Link>;
  return <span className={cn(styles.state, meter.tone === "calm" ? "text-[var(--muted-foreground)]" : TONE_TEXT[meter.tone])}>
    {meter.tone !== "calm" && <AlertTriangle aria-hidden="true" className="size-3.5" />}
    {meter.percent}% of limit
  </span>;
}

type WeekCardProps = { jobs: CapJob[]; days: WorkDay[]; limits: JobSummary[]; snapshotAt: string; workedMinutes: number; limitMinutes: number | null; activeBreakLabel: string | null; rangeLabel: string; shiftsAhead: number; detail?: "compact" | "standard" | "detailed" };

/** The week's hours: planned against the cap, then where they fall, day by day. */
export function WeekCard({ jobs, days, limits, snapshotAt, workedMinutes, limitMinutes, activeBreakLabel, rangeLabel, shiftsAhead, detail = "standard" }: WeekCardProps) {
  const { formatMinutes, decimal } = useDisplay();
  const meter = buildWeekMeter(jobs, limitMinutes);
  const archivedMinutes = jobs.reduce((sum, job) => job.archived ? sum + job.usedMinutes + job.scheduledMinutes : sum, 0);
  const planned = splitMinutes(meter.plannedMinutes);
  const scheduledMinutes = Math.max(0, meter.plannedMinutes - workedMinutes);
  const over = limitMinutes !== null && meter.plannedMinutes > limitMinutes;
  const tick = limitPosition(meter);
  const width = limitMinutes === null ? (meter.plannedMinutes > 0 ? 100 : 0) : Math.min(100, meter.percent);

  if (detail === "compact") return <section data-ink aria-label="Weekly limit" className={cn("premium-card", styles.compactCap)}>
    <h2 className={styles.title}>Weekly limit</h2>
    <p className={cn("text-sm font-semibold tabular-nums", TONE_TEXT[meter.tone])}>
      {limitMinutes === null ? `${formatMinutes(meter.plannedMinutes)} planned` : `${formatMinutes(Math.abs(limitMinutes - meter.plannedMinutes))} ${over ? "over limit" : "left this week"}`}
    </p>
    {limitMinutes === null && <CapState meter={meter} />}
  </section>;

  return <section data-ink aria-labelledby="week-card-title" className={cn("premium-card", styles.card)}>
    <div className={styles.head}>
      <h2 id="week-card-title" className={styles.title} title={rangeLabel}>Weekly limit</h2>
      <CapState meter={meter} />
    </div>
    {activeBreakLabel && limitMinutes !== null && <p className={cn(styles.sub, "mt-1 break-words")}><Link href="/settings#break-periods" className="font-semibold text-[var(--primary)]">{activeBreakLabel}</Link> · {formatMinutes(limitMinutes)} limit this week</p>}
    <div className={styles.capTop}>
      <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className={styles.figure}>{decimal ? formatMinutes(meter.plannedMinutes) : <>{planned.hours}<span className={styles.figureMinor}>h</span>{planned.minutes > 0 && <> {planned.minutes}<span className={styles.figureMinor}>m</span></>}</>}</span>
        <span className={styles.sub}>{limitMinutes === null ? "planned, no limit set" : `of ${formatMinutes(limitMinutes)}`}</span>
      </p>
      {limitMinutes !== null && <p className={cn("text-sm font-semibold tabular-nums", over && TONE_TEXT.danger)}>{formatMinutes(Math.abs(limitMinutes - meter.plannedMinutes))} <span className="font-normal text-[var(--muted-foreground)]">{over ? "over limit" : "remaining"}</span></p>}
    </div>
    <div className={styles.capBar} role="progressbar" aria-label="Weekly limit" aria-valuemin={0} aria-valuemax={100} aria-valuenow={width} aria-valuetext={`${formatMinutes(meter.plannedMinutes)} planned${limitMinutes === null ? ", no limit set" : ` of ${formatMinutes(limitMinutes)}`}`}>
      {meter.segments.map((segment) => <span key={`${segment.jobId}-${segment.scheduled}`} title={`${segment.name}: ${formatMinutes(segment.minutes)} ${segment.scheduled ? "scheduled" : "logged"}`} className={segment.scheduled ? styles.planned : styles.worked} style={{ ...ink(segment.color), width: `${segment.widthPercent}%` }} />)}
      {tick !== null && tick < 100 && <span aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-[var(--foreground)]" style={{ left: `${tick}%` }} />}
    </div>
    <p className={styles.key}>
      <span><i className={styles.worked} />{formatMinutes(workedMinutes)} logged</span>
      <span><i className={styles.planned} />{formatMinutes(scheduledMinutes)} scheduled{scheduledMinutes > 0 && shiftsAhead > 0 && <> in {shiftsAhead} shift{shiftsAhead === 1 ? "" : "s"}</>}</span>
    </p>
    {archivedMinutes > 0 && <p className={cn(styles.key)}>Includes {formatMinutes(archivedMinutes)} from archived jobs.</p>}
    <DayColumns days={days} snapshotAt={snapshotAt} />
    {detail === "detailed" && jobs.length > 0 && <dl className={styles.limits}>
      {jobs.map((job) => <div key={job.id} className={styles.limitRow}>
        <dt className="flex min-w-0 items-center gap-2 break-words"><span aria-hidden="true" className={styles.dot} style={{ background: job.color }} />{job.name}{job.archived && <span className="text-xs text-[var(--muted-foreground)]">(archived)</span>}</dt>
        <dd className="ml-auto tabular-nums">{formatMinutes(job.usedMinutes + job.scheduledMinutes)} planned</dd>
      </div>)}
    </dl>}
    <JobLimits jobs={limits} />
  </section>;
}

/** Hours per day, stacked by job: logged solid, scheduled hatched. */
function DayColumns({ days, snapshotAt }: { days: WorkDay[]; snapshotAt: string }) {
  const { formatMinutes } = useDisplay();
  const now = Date.parse(snapshotAt);
  // A four-hour day never fills the plot, so a light week still looks light.
  const top = Math.max(300, ...days.map((day) => day.workedMinutes + day.scheduledMinutes)) * 1.16;
  return <ol className={styles.daysPlot} aria-label="Hours by day">
    {days.map((day) => {
      const total = day.workedMinutes + day.scheduledMinutes;
      return <li key={day.date} className={styles.day}>
        <span className={styles.dayTrack} aria-hidden="true">
          {day.shifts.map((shift) => <span key={shift.id} title={`${shift.jobName}, ${formatMinutes(shift.minutes)}`} className={Date.parse(shift.startsAt) > now ? styles.planned : styles.worked} style={{ ...ink(shift.jobColor), height: `${(shift.minutes / top) * 100}%` }} />)}
          {total > 0 && <em>{formatMinutes(total)}</em>}
        </span>
        <span className={cn(styles.dayName, day.isToday && styles.dayToday)}><span>{day.weekday}</span><b>{day.dayNumber}</b></span>
        <span className="sr-only">{total ? `${formatMinutes(total)} planned` : "nothing planned"}</span>
      </li>;
    })}
  </ol>;
}

/** Jobs with a limit of their own. One nearing or past it takes the warning tone. */
export function JobLimits({ jobs }: { jobs: JobSummary[] }) {
  const { formatMinutes } = useDisplay();
  const rows = buildJobLimitRows(jobs.map((job) => ({ ...job, limitMinutes: job.weeklyLimitMinutes }))).filter((row) => row.limitMinutes !== null);
  if (rows.length === 0) return null;
  const warned = rows.some((row) => row.tone !== "calm");
  return <div className={styles.limits}>
    <ul aria-label="Weekly limits by job">
      {rows.map((row, index) => <li key={row.id} className={styles.limitRow}>
        <span className={styles.limitName}>
          {row.tone === "calm" ? <span aria-hidden="true" className={styles.dot} style={{ background: row.color }} /> : <AlertTriangle aria-hidden="true" className={cn("size-3.5 shrink-0", TONE_TEXT[row.tone])} />}
          <span className="min-w-0 [overflow-wrap:anywhere]">{row.name}</span>
        </span>
        <span className="whitespace-nowrap tabular-nums"><span className={cn("font-semibold", TONE_TEXT[row.tone])}>{formatMinutes(row.plannedMinutes)}</span><span className="text-[var(--muted-foreground)]"> of {formatMinutes(row.limitMinutes ?? 0)}</span></span>
        {warned && index === 0 && <Link href="/jobs" className={cn(styles.link, "ml-auto")}>Review limits</Link>}
      </li>)}
    </ul>
  </div>;
}
