import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, FileSpreadsheet } from "lucide-react";
import { PageIntro } from "@/components/page-header";
import { PayPeriodsTabs } from "@/components/pay-periods/pay-periods-tabs";
import { buttonVariants } from "@/components/ui/button";
import { IntentLink } from "@/components/ui/intent-link";
import type { Display } from "@/lib/display-preferences";
import { formatCents } from "@/lib/earnings";
import type { PayOverview } from "@/lib/pay-history";
import { PAY_WEEKS_STEP, payDate, type PayRow } from "@/lib/pay-overview";
import { daysBetween, lastDayOf } from "@/lib/pay-period";
import { timesheetHref } from "@/lib/timesheet";
import { cn } from "@/lib/utils";

const inDays = (days: number) => days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
const timesheet = ({ job, period }: PayRow) => timesheetHref("/pay-periods/timesheet", { job: job.id, start: period.start, scope: "job" });
const money = ({ period }: PayRow) => period.worked.minutes > 0 ? "text-[var(--success-ink)]" : "text-[var(--muted-foreground)]";

function listHref(jobId: string | null, weeks = PAY_WEEKS_STEP) {
  const params = new URLSearchParams();
  if (jobId) params.set("job", jobId);
  if (weeks > PAY_WEEKS_STEP) params.set("weeks", String(weeks));
  return `/pay-periods${params.size ? `?${params}` : ""}`;
}

/**
 * Every job's paychecks on one page: what each pays next, then all of them,
 * latest payday first. Estimates from the shifts' own pay snapshots; nothing
 * about a period is stored, so changing a job's schedule regroups this list
 * without changing any amount.
 */
export function PayOverviewView({ display, data }: { display: Display; data: PayOverview }) {
  const { jobs, jobId, next, rows, olderWeeks, today } = data;
  if (!jobs.length) return <>
    <PayPeriodsTabs current="periods" />
    <div className="premium-card flex flex-col items-start gap-3 rounded-2xl border p-6">
      <p className="font-medium">No pay schedule yet. The Report tab still totals every job by month.</p>
      <Link href="/jobs" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--primary)] sm:min-h-8">Add one to a job<ArrowUpRight aria-hidden="true" className="size-4" /></Link>
    </div>
  </>;

  const timesheetButton = (className?: string) => <IntentLink href={timesheetHref("/pay-periods/timesheet", { job: jobId ?? jobs[0].id, start: today, scope: jobId ? "job" : "all" })} className={cn(buttonVariants({ variant: "outline" }), className)}><FileSpreadsheet aria-hidden="true" className="size-4" />Timesheet</IntentLink>;

  return <>
    {/* On a phone the paychecks come first, so Timesheet sits beside the switch. */}
    <div className="hidden sm:block">
      <PageIntro description="What each job should pay you next, and every paycheck before it. Estimates after tax and deductions." actions={timesheetButton()} />
    </div>
    <div className="flex-wrap items-center justify-between gap-x-3 max-sm:flex">
      <PayPeriodsTabs current="periods" />
      {timesheetButton("mb-5 sm:hidden")}
    </div>

    <section aria-labelledby="next-paychecks">
      <h2 id="next-paychecks" className="mb-3 font-display text-lg font-semibold tracking-tight">Next paychecks</h2>
      <ul className={cn("grid gap-3 sm:grid-cols-2 sm:gap-4", next.length >= 3 && "xl:grid-cols-3")}>
        {next.map((row) => <li key={row.job.id} className="min-w-0"><NextPaycheck display={display} row={row} today={today} /></li>)}
      </ul>
    </section>

    <section aria-labelledby="all-paychecks" className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 id="all-paychecks" className="font-display text-lg font-semibold tracking-tight">All paychecks</h2>
        {jobs.length > 1 && <nav aria-label="Filter paychecks by job" className="flex min-w-0 flex-wrap gap-2">
          {[{ id: null, name: "All jobs", color: null }, ...jobs].map((entry) => {
            const active = entry.id === jobId;
            return <IntentLink key={entry.id ?? "all"} href={listHref(entry.id)} aria-current={active ? "true" : undefined} scroll={false} className={cn(
              "press inline-flex min-h-11 max-w-full items-center gap-2 whitespace-nowrap rounded-full border px-3 text-xs font-semibold outline-none focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:min-h-9",
              active ? "border-[color-mix(in_srgb,var(--primary)_35%,var(--border))] bg-[var(--primary-soft)] text-[var(--primary-ink)]" : "bg-[var(--card)] text-[var(--muted-foreground)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]",
            )}>{entry.color && <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: entry.color }} />}<span className="truncate">{entry.name}</span></IntentLink>;
          })}
        </nav>}
      </div>
      <div className="overflow-hidden rounded-2xl border bg-[var(--card)]">
        {!rows.length && <p className="px-5 py-6 text-sm text-[var(--muted-foreground)] sm:px-6">{olderWeeks ? "No paychecks in these weeks. There are older ones." : "No paychecks yet. They show up here once this job has a shift."}</p>}
        {byYear(rows, today).map((group, index) => <div key={group.year ?? "now"} className={cn(index > 0 && "border-t")}>
          {group.year && <h3 className="border-b bg-[var(--surface-subtle)] px-5 py-2 text-xs font-semibold tabular-nums text-[var(--muted-foreground)] sm:px-6">{group.year}</h3>}
          <ul className="divide-y">{group.rows.map((row) => <li key={`${row.job.id} ${row.period.start}`}><Paycheck display={display} row={row} /></li>)}</ul>
        </div>)}
        {olderWeeks && <div className="border-t p-3 text-center">
          <IntentLink href={listHref(jobId, olderWeeks)} scroll={false} className="press inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-[var(--primary)] outline-none transition-colors hover:bg-[var(--primary-soft)] focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:min-h-9">Load older</IntentLink>
        </div>}
      </div>
    </section>
  </>;
}

/** Paydays this year and next need no heading; each year before does. */
function byYear(rows: PayRow[], today: string) {
  const thisYear = today.slice(0, 4);
  const groups: { year: string | null; rows: PayRow[] }[] = [];
  for (const row of rows) {
    const paid = payDate(row).slice(0, 4);
    const year = paid < thisYear ? paid : null;
    const last = groups.at(-1);
    if (last?.year === year) last.rows.push(row);
    else groups.push({ year, rows: [row] });
  }
  return groups;
}

/** One job's next paycheck: a tile from sm, one line on a phone. */
function NextPaycheck({ display, row, today }: { display: Display; row: PayRow; today: string }) {
  const { job, period } = row;
  const date = payDate(row);
  return <IntentLink href={timesheet(row)} style={{ "--job": job.color } as CSSProperties} className="press grid h-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-2xl border bg-[var(--card)] px-5 py-4 outline-none hover:border-[color-mix(in_srgb,var(--job)_45%,var(--border))] focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:flex sm:flex-col sm:items-stretch sm:py-5">
    <span className="flex min-w-0 items-center gap-2 text-sm font-semibold"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-[var(--job)]" /><span className="min-w-0 wrap-anywhere">{job.name}</span></span>
    <span className="row-span-2 text-right sm:mb-4 sm:mt-3 sm:text-left">
      <span className={cn("block font-display text-2xl font-semibold tabular-nums tracking-tight sm:text-[1.75rem] sm:leading-9", money(row))}>{formatCents(period.worked.netCents)}</span>
      {period.scheduled.minutes > 0
        ? <span className="block text-[13px] tabular-nums text-[var(--muted-foreground)]">+{formatCents(period.scheduled.netCents)} still planned</span>
        : <span className="hidden text-[13px] tabular-nums text-[var(--muted-foreground)] sm:block">{period.worked.minutes > 0 ? `${display.formatMinutes(period.worked.minutes)} worked` : "Nothing worked yet"}</span>}
    </span>
    <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-[13px] text-[var(--muted-foreground)] sm:mt-auto sm:border-t sm:pt-3 sm:text-sm">
      {period.payday
        ? <><span className="font-medium text-[var(--foreground)]">{display.formatPayDay(date, true)}</span><span>{inDays(daysBetween(today, date))}</span></>
        : <span>Period ends {display.formatPayDay(lastDayOf(period), true)}</span>}
    </span>
  </IntentLink>;
}

function Paycheck({ display, row }: { display: Display; row: PayRow }) {
  const { job, period } = row;
  const hours = display.formatMinutes(period.worked.minutes);
  return <IntentLink href={timesheet(row)} title="Open this period's timesheet" className="grid grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-4 px-5 py-3.5 outline-none transition-colors hover:bg-[var(--surface-subtle)] focus-visible:bg-[var(--surface-subtle)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)] sm:grid-cols-[7.5rem_minmax(0,1.2fr)_minmax(0,1fr)_5rem_7.5rem_1rem] sm:px-6">
    <span className="hidden text-sm tabular-nums sm:block">{period.payday ? display.formatPayDay(period.payday, true) : <span className="text-[var(--muted-foreground)]">No payday set</span>}</span>
    <span className="flex min-w-0 items-center gap-2 text-sm font-semibold"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: job.color }} /><span className="min-w-0 wrap-anywhere">{job.name}</span></span>
    <span className="hidden text-sm tabular-nums text-[var(--muted-foreground)] sm:block">{display.formatPayPeriod(period)}</span>
    <span className="hidden text-right text-sm tabular-nums text-[var(--muted-foreground)] sm:block">{hours}</span>
    <span className={cn("row-span-2 text-right font-display text-base font-semibold tabular-nums sm:row-span-1", money(row))}>
      {formatCents(period.worked.netCents)}
      {period.scheduled.minutes > 0
        ? <span className="block font-sans text-xs font-normal text-[var(--muted-foreground)]">+{formatCents(period.scheduled.netCents)} planned</span>
        : period.isCurrent && <span className="block font-sans text-xs font-normal text-[var(--muted-foreground)]">so far</span>}
    </span>
    <ChevronRight aria-hidden="true" className="row-span-2 size-4 text-[var(--muted-foreground)] sm:row-span-1" />
    <span className="mt-0.5 pl-[1.125rem] text-xs tabular-nums text-[var(--muted-foreground)] sm:hidden">{period.payday ? `Payday ${display.formatPayDay(period.payday)}` : display.formatPayPeriod(period)}, {hours}</span>
  </IntentLink>;
}
