import type React from "react";
import Link from "next/link";
import { CalendarDays, ChevronRight, RefreshCw } from "lucide-react";
import { JobAvatar, formatPercent, takeHomePerHourCents, withheldBasisPoints } from "@/components/jobs/job-summary";
import { Card } from "@/components/ui/card";
import { formatCents } from "@/lib/earnings";
import { describePaySchedule, payScheduleFromColumns, type JobPayColumns } from "@/lib/pay-period";
import type { Display } from "@/lib/display-preferences";
import { paydayLabel, sparklinePoints, SPARKLINE_WEEKS, type JobCardStats } from "@/lib/job-card-stats";
import type { JobLimitRow } from "@/lib/week-meter";
import { cn } from "@/lib/utils";

export type CardJob = JobPayColumns & {
  id: string;
  name: string;
  color: string;
  weekly_limit_minutes: number | null;
  hourly_rate_cents: number;
  tax_rate_basis_points: number;
  google_sync: boolean;
  job_deductions: { name: string; rate_basis_points: number }[];
  shifts: { count: number }[];
};

function Figure({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 px-3 first:pl-0 last:pr-0">
    <dt className="truncate text-xs text-[var(--muted-foreground)]">{label}</dt>
    <dd className="mt-1 truncate text-[15px] font-semibold tabular-nums tracking-tight">{value}</dd>
  </div>;
}

/** The header meter's ladder: amber from 80% of the cap, coral at it. */
const TONE_TEXT = { calm: "text-[var(--foreground)]", warning: "text-[var(--warning-ink)]", danger: "text-[var(--danger-ink)]" } as const;
const TONE_FILL = { calm: "var(--job)", warning: "var(--warning)", danger: "var(--danger)" } as const;

/** A thin track with the job's colour (or the cap's warning tone) filled in. */
function Meter({ parts, label }: { parts: { width: number; fill: string; planned?: boolean }[]; label?: string }) {
  return <div className="flex h-1.5 overflow-hidden rounded-full bg-[var(--muted)]" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {parts.filter((part) => part.width > 0).map((part, index) => <span key={index} className="h-full transition-[width] duration-500" style={{ width: `${Math.min(100, part.width)}%`, background: part.fill, opacity: part.planned ? 0.4 : 1 }} />)}
  </div>;
}

function Sparkline({ minutes, display }: { minutes: number[]; display: Display }) {
  const width = 72;
  const height = 22;
  const points = sparklinePoints(minutes, width, height);
  const line = points.map(([x, y]) => `${x},${y}`).join(" ");
  const area = `${points[0][0]},${height} ${line} ${points[points.length - 1][0]},${height}`;
  const [lastX, lastY] = points[points.length - 1];
  const total = minutes.reduce((sum, value) => sum + value, 0);
  return <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="shrink-0 overflow-visible" role="img" aria-label={`Hours by week, last ${SPARKLINE_WEEKS} weeks: ${minutes.map((value) => display.formatMinutes(value)).join(", ")}`}>
    <title>{`${display.formatMinutes(total)} in the last ${SPARKLINE_WEEKS} weeks`}</title>
    <polygon points={area} fill="var(--job)" opacity={0.12} />
    <polyline points={line} fill="none" stroke="var(--job)" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
    <circle cx={lastX} cy={lastY} r={2.25} fill="var(--job)" />
  </svg>;
}

function WeekLine({ week, display }: { week: JobLimitRow; display: Display }) {
  const capped = week.limitMinutes !== null;
  return <div className="grid gap-1.5">
    <p className="flex items-baseline justify-between gap-2 text-xs">
      <span className="text-[var(--muted-foreground)]">This week</span>
      <span className="tabular-nums">
        <span className={cn("font-semibold", TONE_TEXT[week.tone])}>{display.formatMinutes(week.plannedMinutes)}</span>
        <span className="text-[var(--muted-foreground)]">{capped ? ` / ${display.formatMinutes(week.limitMinutes!)} cap` : " planned"}</span>
      </span>
    </p>
    {capped && <Meter
      label={`${week.percent}% of this job's weekly cap`}
      parts={[{ width: week.loggedWidth, fill: TONE_FILL[week.tone] }, { width: week.scheduledWidth, fill: TONE_FILL[week.tone], planned: true }]}
    />}
  </div>;
}

/**
 * One active job on the jobs list, as a single link to its page (nothing
 * inside is interactive). Bands, the same height on every card so a row of
 * cards lines up: the name (two lines at most, room for two kept), three
 * figures, what is happening now (this pay period and this week, when the
 * page could read them), and the pay schedule with the shift count and the
 * last weeks of hours. `shifts` is PostgREST's embedded count, a one-row array.
 * The job's colour runs along the top edge and tints the hover, so the cards
 * are told apart the way the charts tell the jobs apart.
 */
export function JobCard({ display, job, googleOn, stats }: { display: Display; job: CardJob; googleOn: boolean; stats?: JobCardStats }) {
  const schedule = payScheduleFromColumns(job);
  const deductions = job.job_deductions.length;
  const shifts = job.shifts[0]?.count ?? 0;
  const synced = googleOn && job.google_sync;
  const period = stats?.period ?? null;

  return <Link
    href={`/jobs/${job.id}`}
    className="press group block h-full rounded-[1.35rem] outline-none hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)]"
    style={{ "--job": job.color } as React.CSSProperties}
  >
    <Card className="relative flex h-full flex-col overflow-hidden p-5 group-hover:border-[color-mix(in_srgb,var(--job)_45%,var(--border))] group-hover:shadow-[0_14px_28px_-20px_var(--job)]">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1" style={{ background: "linear-gradient(90deg, var(--job), color-mix(in srgb, var(--job) 35%, transparent))" }} />
      <div className="flex items-start gap-3.5">
        <JobAvatar name={job.name} color={job.color} />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 min-h-12 break-words font-display text-[1.05rem] font-semibold leading-6 tracking-tight" title={job.name}>{job.name}</p>
        </div>
        <ChevronRight className="mt-0.5 size-5 shrink-0 text-[var(--muted-foreground)] transition-[translate,color] group-hover:translate-x-0.5 group-hover:text-[var(--job)]" aria-hidden="true" />
      </div>

      <dl className="mt-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,0.75fr)] divide-x border-y py-3.5">
        <Figure label="Rate/hr" value={formatCents(job.hourly_rate_cents)} />
        <Figure label="Take-home/hr" value={`≈ ${formatCents(takeHomePerHourCents(job))}`} />
        <Figure label={deductions ? "Withheld" : "Tax"} value={formatPercent(withheldBasisPoints(job))} />
      </dl>

      {stats && <div className="grid gap-3 border-b py-3.5">
        {period && <div className="grid gap-1.5">
          <p className="flex items-baseline justify-between gap-2 text-xs">
            <span className="text-[var(--muted-foreground)]">This period</span>
            <span className="font-medium text-[var(--foreground)]">{paydayLabel(period)}</span>
          </p>
          <p className="flex min-w-0 items-baseline gap-2 tabular-nums">
            <span className="text-[15px] font-semibold tracking-tight">{display.formatMinutes(period.workedMinutes)}</span>
            <span className="truncate text-sm text-[var(--muted-foreground)]">≈ <span className="font-semibold text-[var(--success-ink)]">{formatCents(period.netCents)}</span> take-home so far</span>
          </p>
          <Meter label={`Day ${Math.min(period.lengthDays, period.lengthDays - period.daysLeft + 1)} of ${period.lengthDays} in this pay period`} parts={[{ width: period.progressPercent, fill: "var(--job)" }]} />
        </div>}
        <WeekLine week={stats.week} display={display} />
      </div>}

      <div className="mt-3.5 grid flex-1 content-end gap-2 text-sm">
        <p className="flex min-w-0 items-center gap-2 text-[var(--muted-foreground)]">
          <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{schedule ? <>Paid <span className="text-[var(--foreground)]">{describePaySchedule(schedule).replace(/^./, (letter) => letter.toLowerCase())}</span></> : "No pay period set"}</span>
        </p>
        <div className="flex items-end justify-between gap-3">
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted-foreground)]">
            <span className="tabular-nums">{shifts} shift{shifts === 1 ? "" : "s"} logged</span>
            {job.weekly_limit_minutes && !stats ? <><span aria-hidden="true">·</span><span>{display.formatMinutes(job.weekly_limit_minutes)} a week max</span></> : null}
            {synced && <><span aria-hidden="true">·</span><span className="inline-flex items-center gap-1"><RefreshCw className="size-3 text-[var(--success)]" aria-hidden="true" />Google sync</span></>}
          </p>
          {stats && <Sparkline minutes={stats.weeklyMinutes} display={display} />}
        </div>
      </div>
    </Card>
  </Link>;
}
