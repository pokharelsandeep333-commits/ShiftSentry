import type { CSSProperties } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import styles from "@/components/jobs/job-slips.module.css";
import { JobAvatar, formatPercent, takeHomePerHourCents, withheldBasisPoints } from "@/components/jobs/job-summary";
import { JobWeekLine, type JobClock } from "@/components/jobs/job-week-line";
import type { Display } from "@/lib/display-preferences";
import { formatCents } from "@/lib/earnings";
import { paydayLine, type JobCardPeriod, type JobCardStats } from "@/lib/job-card-stats";
import { describePaySchedule, lastDayOf, payScheduleFromColumns, type JobPayColumns } from "@/lib/pay-period";
import { cn } from "@/lib/utils";

export type CardJob = JobPayColumns & {
  id: string;
  name: string;
  color: string;
  weekly_limit_minutes: number | null;
  hourly_rate_cents: number;
  tax_rate_basis_points: number;
  job_deductions: { name: string; rate_basis_points: number }[];
};

const money = "font-display text-lg leading-none font-semibold tracking-[-0.035em]";

/**
 * One active job on the jobs list: a pay slip under a header in the job's
 * color, as a single link to its Pay and settings (nothing inside is
 * interactive). The slip says what an hour leaves, this pay period so far, the
 * next payday, and this week against the job's own limit. When the page could
 * not read the shifts it says what the job is set to instead. `clock` is the
 * running timer, on the one card whose job it is for.
 */
export function JobCard({ display, job, stats, clock = null }: { display: Display; job: CardJob; stats?: JobCardStats; clock?: JobClock | null }) {
  const withheld = withheldBasisPoints(job);
  return <Link href={`/jobs/${job.id}/settings`} className={styles.job} style={{ "--job": job.color } as CSSProperties}>
    <span className={styles.head}>
      <JobAvatar name={job.name} color={job.color} size="lg" />
      <span className="line-clamp-2 min-w-0 flex-1 font-display text-[1.1875rem] font-semibold leading-[1.22] tracking-[-0.03em] wrap-anywhere" title={job.name}>{job.name}</span>
      <ChevronRight className={cn(styles.arrow, "size-5")} aria-hidden="true" />
    </span>
    <span className={styles.shade}><span className={styles.paper}>
      <span className={styles.part}>
        <span className={cn(styles.quiet, "block")}>You keep</span>
        <span className="flex flex-wrap items-baseline gap-x-2"><span className={cn(styles.hour, "font-display font-semibold")}>{formatCents(takeHomePerHourCents(job))}</span><span className={cn(styles.quiet, "text-[15px] font-medium")}>an hour</span></span>
        <span className={cn(styles.quiet, "mt-1 block")}>{withheld ? `${formatCents(job.hourly_rate_cents)} before ${formatPercent(withheld)} ${job.job_deductions.length ? "tax and deductions" : "tax"}` : "Nothing taken off"}</span>
      </span>
      {stats ? <>
        {stats.period ? <Period display={display} period={stats.period} /> : <span className={styles.part}><SetTo label="Pay period" value="Not set" /></span>}
        <span className={styles.part}><JobWeekLine week={stats.week} clock={clock} /></span>
      </> : <Settings display={display} job={job} />}
    </span></span>
  </Link>;
}

function Period({ display, period }: { display: Display; period: JobCardPeriod }) {
  const { title, date, when } = paydayLine(period);
  const day = display.formatPayDay(date, true);
  return <>
    <span className={styles.part}>
      <span className={styles.line}><span className={styles.quiet}>This period</span><span className={cn(money, period.workedMinutes > 0 ? "text-[var(--success-ink)]" : styles.quiet)}>{formatCents(period.netCents)}</span></span>
      <span className={cn(styles.line, styles.quiet)}><span><span className="whitespace-nowrap">{display.formatPayDay(period.start)} –</span> <span className="whitespace-nowrap">{display.formatPayDay(lastDayOf(period))}</span></span><span className="shrink-0">{display.formatMinutes(period.workedMinutes)} worked</span></span>
    </span>
    <span className={styles.part}>
      <span className={styles.line}><span className={styles.quiet}>{title}</span>{period.paydayNetCents !== null ? <span className={cn(money, "text-[var(--success-ink)]")}>{formatCents(period.paydayNetCents)}</span> : <span className="font-semibold">{day}</span>}</span>
      <span className={cn(styles.line, styles.quiet)}><span>{period.paydayNetCents !== null ? day : period.payday && "For this period"}</span><span className="shrink-0">{when}</span></span>
    </span>
  </>;
}

/** What the job is set to, for when its shifts could not be read. */
function Settings({ display, job }: { display: Display; job: CardJob }) {
  const schedule = payScheduleFromColumns(job);
  return <span className={styles.part}>
    <SetTo label="Paid" value={schedule ? describePaySchedule(schedule) : "Not set"} />
    <SetTo label="Weekly limit" value={job.weekly_limit_minutes ? display.formatMinutes(job.weekly_limit_minutes) : "None"} />
  </span>;
}

function SetTo({ label, value }: { label: string; value: string }) {
  return <span className={styles.line}><span className={cn(styles.quiet, "shrink-0")}>{label}</span><span className="text-right font-semibold">{value}</span></span>;
}
