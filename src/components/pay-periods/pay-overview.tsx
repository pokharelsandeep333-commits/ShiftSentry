import type { CSSProperties } from "react";
import { ChevronRight, FileSpreadsheet } from "lucide-react";
import { EmptyPage, FirstJobOrShift, FirstStepTile } from "@/components/first-step";
import { PayPeriodsTabs } from "@/components/pay-periods/pay-periods-tabs";
import { Paychecks } from "@/components/pay-periods/paychecks";
import { buttonVariants } from "@/components/ui/button";
import { IntentLink, PickLink } from "@/components/ui/intent-link";
import type { Display } from "@/lib/display-preferences";
import { formatCents } from "@/lib/earnings";
import { guideHref } from "@/lib/page-guides";
import type { PayOverview } from "@/lib/pay-history";
import { PAY_WEEKS_STEP, payDate, payMonths, type PayRow } from "@/lib/pay-overview";
import { timesheetHref } from "@/lib/timesheet";
import { cn } from "@/lib/utils";
import { DateTile } from "./date-tile";
import { payTone, timesheetFor } from "./pay-row";
import styles from "./pay-periods.module.css";

function listHref(jobId: string | null, weeks = PAY_WEEKS_STEP) {
  const params = new URLSearchParams();
  if (jobId) params.set("job", jobId);
  if (weeks > PAY_WEEKS_STEP) params.set("weeks", String(weeks));
  return `/pay-periods${params.size ? `?${params}` : ""}`;
}

/**
 * Every job's paychecks on one page: the next one as a stub, which work pays
 * on which day, then all of them by the month they arrive in, latest first.
 * Estimates from the shifts' own pay snapshots; nothing about a period is
 * stored, so changing a job's schedule regroups this list without changing
 * any amount.
 */
export function PayOverviewView({ display, data }: { display: Display; data: PayOverview }) {
  const { jobs, jobId, next, all, rows, partlyListed, olderWeeks, today } = data;
  if (!jobs.length) return <>
    <PayPeriodsTabs current="periods" />
    <EmptyPage kind="paycheck" title="Your paychecks" note="What each pay period comes to, and the day it's paid. The Report tab totals your work by month either way.">
      {data.unscheduled
        ? <FirstStepTile icon="pay" color={data.unscheduled.color} title={`When does ${data.unscheduled.name} pay you?`} text="Pick the day its pay period starts and the day you're paid." href={guideHref(`/jobs/${data.unscheduled.id}/settings#pay-period`, "pay-period")} action="Set pay period" />
        : <FirstJobOrShift job={undefined} from="/" />}
    </EmptyPage>
  </>;

  return <div className={styles.page}>
    <div className="flex flex-wrap items-center justify-between gap-x-3">
      <PayPeriodsTabs current="periods" />
      <IntentLink href={timesheetHref("/pay-periods/timesheet", { job: jobId ?? jobs[0].id, start: today, scope: jobId ? "job" : "all" })} className={cn(buttonVariants({ variant: "outline" }), "mb-5")}><FileSpreadsheet aria-hidden="true" className="size-4" />Timesheet</IntentLink>
    </div>

    <Paychecks jobs={jobs} next={next} rows={all} today={today} />

    <section aria-labelledby="all-paychecks" className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 id="all-paychecks" className={styles.heading}>All paychecks</h2>
        {jobs.length > 1 && <nav aria-label="Filter paychecks by job" data-picks="chips" className="flex min-w-0 flex-wrap gap-2">
          {[{ id: null, name: "All jobs", color: null }, ...jobs].map((entry) => {
            const active = entry.id === jobId;
            return <PickLink key={entry.id ?? "all"} href={listHref(entry.id)} aria-current={active ? "true" : undefined} scroll={false} className={cn(
              "press inline-flex min-h-11 max-w-full items-center gap-2 whitespace-nowrap rounded-full border px-3 text-xs font-semibold outline-none focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:min-h-9",
              active ? "border-[color-mix(in_srgb,var(--primary)_35%,var(--border))] bg-[var(--primary-soft)] text-[var(--primary-ink)]" : "bg-[var(--card)] text-[var(--muted-foreground)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]",
            )}>{entry.color && <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: entry.color }} />}<span className="truncate">{entry.name}</span></PickLink>;
          })}
        </nav>}
      </div>
      <div data-waits>
        {!rows.length && <p className="rounded-2xl border bg-[var(--card)] px-5 py-6 text-sm text-[var(--muted-foreground)] sm:px-6">{olderWeeks ? "No paychecks in these weeks. There are older ones." : "No paychecks yet. They show up here once this job has a shift."}</p>}
        {payMonths(rows, partlyListed).map((group) => {
          const count = `${group.rows.length} paycheck${group.rows.length === 1 ? "" : "s"}`;
          return <section key={group.month} aria-labelledby={`paid-${group.month}`} className={styles.monthGroup}>
            <header className={styles.monthHead}>
              <h3 id={`paid-${group.month}`}>{display.dayLabel(`${group.month}-01`, group.month.slice(0, 4) === today.slice(0, 4) ? "MMMM" : "MMMM yyyy")}</h3>
              {/* A month with older paychecks still to load has no sum of its own yet. */}
              {group.whole && <p className={cn(styles.monthTotal, group.netCents > 0 ? "text-[var(--success-ink)]" : "text-[var(--muted-foreground)]")}>{formatCents(group.netCents)}</p>}
              <p className="text-sm text-[var(--muted-foreground)]">{group.whole ? count : `${count} shown`}</p>
            </header>
            <ul className={styles.monthRows}>{group.rows.map((row) => <li key={`${row.job.id} ${row.period.start}`}><Paycheck display={display} row={row} /></li>)}</ul>
          </section>;
        })}
      </div>
      {olderWeeks && <p className="text-center">
        <IntentLink href={listHref(jobId, olderWeeks)} scroll={false} className="press inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-[var(--primary)] outline-none transition-colors hover:bg-[var(--primary-soft)] focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:min-h-9">Load older</IntentLink>
      </p>}
    </section>
  </div>;
}

function Paycheck({ display, row }: { display: Display; row: PayRow }) {
  const { job, period } = row;
  return <IntentLink href={timesheetFor(row)} title="Open this period's timesheet" style={{ "--job": job.color } as CSSProperties} className={styles.paycheck}>
    <DateTile day={payDate(row)} over="EEE" />
    <span className="flex min-w-0 items-center gap-2 text-sm font-semibold"><i aria-hidden="true" className={styles.dot} /><span className="min-w-0 wrap-anywhere">{job.name}</span></span>
    <span className={styles.paycheckPeriod}>{display.formatPayPeriod(period)}{!period.payday && ", no payday set"}</span>
    <span className={styles.paycheckHours}>{display.formatMinutes(period.worked.minutes)}</span>
    <span className={styles.paycheckAmount}>
      <b className={cn("font-display text-base font-semibold tracking-tight", payTone(row))}>{formatCents(period.worked.netCents)}</b>
      {period.scheduled.minutes > 0
        ? <span className={styles.small}>+{formatCents(period.scheduled.netCents)} planned</span>
        : period.isCurrent && <span className={styles.small}>so far</span>}
    </span>
    <ChevronRight aria-hidden="true" className="size-4 text-[var(--muted-foreground)]" />
  </IntentLink>;
}
