import { PickLink } from "@/components/ui/intent-link";
import type { Display } from "@/lib/display-preferences";
import type { ReactNode } from "react";
import Link from "next/link";
import { Download, Play } from "lucide-react";
import { PageIntro } from "@/components/page-header";
import { MonthChart } from "@/components/pay-periods/month-chart";
import { PayPeriodsTabs } from "@/components/pay-periods/pay-periods-tabs";
import { PrintButton } from "@/components/pay-periods/timesheet-controls";
import { buttonVariants } from "@/components/ui/button";
import { formatCents } from "@/lib/earnings";
import { bestMonth, monthName, reportHref, type ReportAmount, type ReportJobAmount } from "@/lib/earnings-report";
import type { EarningsReportData } from "@/lib/earnings-report-data";
import { storyHref } from "@/lib/year-story-link";
import { cn } from "@/lib/utils";

// Shares the timesheet's print rules (`.timesheet` in globals.css), so Print
// gives the same clean page with no app shell.
const MONEY = "text-[var(--success-ink)]";
const CELL = "px-1.5 py-2.5 first:pl-5 last:pr-5 sm:px-3 sm:first:pl-6 sm:last:pr-6 print:px-2 print:py-1 print:first:pl-0 print:last:pr-0";
const HEAD = cn(CELL, "text-left text-xs font-semibold text-[var(--muted-foreground)]");
const NUM = "whitespace-nowrap text-right tabular-nums";
const WIDE = "hidden sm:table-cell print:table-cell";

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return <section aria-label={title} className={cn("timesheet-section premium-card mt-5 overflow-hidden rounded-2xl border bg-[var(--card)]", className)}>
    <h2 className="border-b px-5 py-3 font-display text-base font-semibold sm:px-6">{title}</h2>
    {children}
  </section>;
}

function Stat({ label, value, sub, money = false }: { label: string; value: string; sub?: string; money?: boolean }) {
  return <div className="min-w-0 px-5 py-4 sm:px-6 print:px-0 print:py-1">
    <p className="text-xs font-medium text-[var(--muted-foreground)]">{label}</p>
    <p className={cn("mt-1 font-display text-2xl font-semibold tabular-nums print:text-lg", money && MONEY)}>{value}</p>
    {sub && <p className="mt-0.5 text-xs tabular-nums text-[var(--muted-foreground)]">{sub}</p>}
  </div>;
}

function JobName({ job }: { job: ReportJobAmount }) {
  return <span className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className="timesheet-dot size-2 shrink-0 rounded-full" style={{ background: job.color }} /><span className="[overflow-wrap:anywhere]">{job.name}</span></span>;
}

/**
 * The earnings report: one year, month by month, every active job and the
 * total. Estimates from each shift's saved pay snapshot, worked time only.
 */
export function EarningsReportView({ display, data, viewerName, timeZone, generatedAt }: { display: Display; data: EarningsReportData; viewerName: string; timeZone: string; generatedAt: Date }) {
  const { formatMinutes, stamp } = display;
  const { years, report } = data;
  const hours = formatMinutes;
  const moneyCells = (amount: ReportAmount, className?: string) => <>
    <td className={cn(CELL, NUM, WIDE, className)}>{formatCents(amount.earnings.grossCents)}</td>
    <td className={cn(CELL, NUM, className, amount.minutes > 0 && MONEY)}>{formatCents(amount.earnings.netCents)}</td>
  </>;
  const multipleJobs = report.jobs.length > 1;
  const workedMonths = report.months.filter((month) => month.minutes > 0).length;
  const best = bestMonth(report.months);

  return <div className="timesheet">
    <header className="timesheet-print-header hidden">
      <div className="timesheet-print-title">
        <div><h1>Earnings report</h1><p>{report.year}</p></div>
        <p className="timesheet-print-brand">ShiftSentry</p>
      </div>
      <dl className="timesheet-print-meta">
        <div><dt>Prepared for</dt><dd>{viewerName}</dd></div>
        <div><dt>Jobs included</dt><dd>All active jobs</dd></div>
        <div><dt>Time zone</dt><dd>{timeZone}</dd></div>
      </dl>
    </header>
    <div className="print:hidden">
      <PageIntro
        description="Hours and estimated take-home by month for every active job, with or without a pay schedule."
        actions={<div className="flex flex-wrap gap-2">
          {report.total.minutes > 0 && <Link href={storyHref(report.year, "report")} className={buttonVariants({ variant: "outline" })}><Play aria-hidden="true" className="size-4 fill-current" />{report.year} story</Link>}
          <a href={reportHref("/pay-periods/report/export", report.year)} download className={buttonVariants({ variant: "outline" })}><Download aria-hidden="true" className="size-4" />CSV</a>
          <PrintButton />
        </div>}
      />
      <PayPeriodsTabs current="report" />
      {years.length > 1 && <div className="mb-2">
        <p id="report-year" className="mb-1.5 text-xs font-semibold text-[var(--muted-foreground)]">Year</p>
        <nav aria-labelledby="report-year" data-picks="chips" className="flex flex-wrap gap-2">
          {years.map((year) => {
            const active = year === report.year;
            return <PickLink key={year} href={reportHref("/pay-periods", year)} aria-current={active ? "true" : undefined} scroll={false} className={cn(
              "press inline-flex min-h-11 items-center rounded-full border px-3.5 text-xs font-semibold tabular-nums outline-none focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:min-h-9",
              active ? "border-[color-mix(in_srgb,var(--primary)_35%,var(--border))] bg-[var(--primary-soft)] text-[var(--primary-ink)]" : "bg-[var(--card)]/60 text-[var(--muted-foreground)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]",
            )}>{year}</PickLink>;
          })}
        </nav>
      </div>}
    </div>

    <div data-waits>
      <Section title={`${report.year} summary`} className="timesheet-summary">
        <div className="grid grid-cols-2 divide-x max-sm:[&>:nth-child(2)]:border-r-0 max-sm:[&>:last-child]:col-span-2 max-sm:[&>:last-child]:border-t sm:grid-cols-3 print:grid-cols-3 print:divide-x-0">
          <Stat label="Worked" value={formatMinutes(report.total.minutes)} sub={`${workedMonths} ${workedMonths === 1 ? "month" : "months"} with work`} />
          <Stat label="Take-home, estimated" value={formatCents(report.total.earnings.netCents)} sub={`${formatCents(report.total.earnings.grossCents)} gross`} money />
          <Stat label="Best month" value={best ? monthName(best.month.key) : "None yet"} sub={!best ? "No work yet" : best.by === "pay" ? `${formatCents(best.month.earnings.netCents)} take-home` : `${formatMinutes(best.month.minutes)} worked`} />
        </div>
      </Section>

      <Section title="By month">
        {report.total.minutes === 0
          ? <p className="px-5 py-6 text-sm text-[var(--muted-foreground)] sm:px-6 print:px-0">No worked shifts in {report.year}.</p>
          : <><MonthChart display={display} report={report} />
          <table className="w-full border-t text-sm">
            <thead><tr className="bg-[var(--surface-subtle)] print:bg-transparent">
              <th scope="col" className={HEAD}>Month</th>
              <th scope="col" className={cn(HEAD, NUM)}>Hours</th>
              <th scope="col" className={cn(HEAD, NUM, WIDE)}>Gross</th>
              <th scope="col" className={cn(HEAD, NUM)}>Take-home</th>
            </tr></thead>
            {report.months.filter((month) => month.minutes > 0).reverse().map((month) => <tbody key={month.key} className="timesheet-day">
              <tr className={cn("border-t", multipleJobs && "bg-[color-mix(in_srgb,var(--muted)_45%,var(--card))] print:bg-transparent")}>
                <th scope={multipleJobs ? "rowgroup" : "row"} className={cn(CELL, "text-left font-semibold")}>{monthName(month.key)}</th>
                <td className={cn(CELL, NUM, multipleJobs && "font-semibold")}>{hours(month.minutes)}</td>
                {moneyCells(month, multipleJobs ? "font-semibold" : undefined)}
              </tr>
              {multipleJobs && month.jobs.map((job) => <tr key={job.id} className="border-t border-dashed">
                <td className={cn(CELL, "pl-8 sm:pl-10")}><JobName job={job} /></td>
                <td className={cn(CELL, NUM)}>{hours(job.minutes)}</td>
                {moneyCells(job)}
              </tr>)}
            </tbody>)}
            <tfoot><tr className="border-t-2">
              <th scope="row" className={cn(CELL, "text-left font-semibold")}>{report.year} total</th>
              <td className={cn(CELL, NUM, "font-semibold")}>{formatMinutes(report.total.minutes)}</td>
              {moneyCells(report.total, "font-semibold")}
            </tr></tfoot>
          </table></>}
      </Section>

      {report.jobs.length > 0 && <Section title="By job">
        <table className="w-full text-sm">
          <thead><tr className="bg-[var(--surface-subtle)] print:bg-transparent">
            <th scope="col" className={HEAD}>Job</th>
            <th scope="col" className={cn(HEAD, NUM)}>Hours</th>
            <th scope="col" className={cn(HEAD, NUM, WIDE)}>Gross</th>
            <th scope="col" className={cn(HEAD, NUM)}>Take-home</th>
          </tr></thead>
          <tbody>{report.jobs.map((job) => <tr key={job.id} className="border-t">
            <td className={cn(CELL, "font-medium")}><JobName job={job} /></td>
            <td className={cn(CELL, NUM)}>{hours(job.minutes)}</td>
            {moneyCells(job)}
          </tr>)}</tbody>
        </table>
      </Section>}
    </div>

    <p className="timesheet-note mt-5 text-xs leading-5 text-[var(--muted-foreground)]">
      Calendar months in {timeZone}. Overnight shifts are split at midnight. Take-home estimates use each shift&apos;s saved rate, tax and deductions, for worked time only. Archived jobs are left out. Generated {stamp(generatedAt, timeZone, "MMM d, yyyy h:mm a")}.
    </p>
  </div>;
}
