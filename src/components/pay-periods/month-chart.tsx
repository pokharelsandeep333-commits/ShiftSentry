import type { Display } from "@/lib/display-preferences";
import { niceAxisTicks } from "@/lib/chart-ticks";
import { formatCents } from "@/lib/earnings";
import { monthName, type EarningsReport, type ReportAmount } from "@/lib/earnings-report";
import { cn } from "@/lib/utils";

/**
 * Take-home by month, each bar split by job in that job's own colour, the best
 * paid job at the foot. The year's months from the first worked one to the
 * last, so a summer job is not a corner of an empty year. Drawn as plain boxes
 * on the server. The table under it holds every number, which is why nothing
 * here is only in the colours or only on hover. With no pay at all it shows
 * hours instead.
 */
export function MonthChart({ display, report }: { display: Display; report: EarningsReport }) {
  const paid = report.total.earnings.netCents > 0;
  const value = (amount: ReportAmount) => paid ? Math.max(0, amount.earnings.netCents) : amount.minutes;
  const worded = (amount: ReportAmount) => paid ? formatCents(amount.earnings.netCents) : display.formatMinutes(amount.minutes);
  const worked = report.months.map((month) => month.minutes > 0);
  const months = report.months.slice(worked.indexOf(true), worked.lastIndexOf(true) + 1);
  const ticks = niceAxisTicks(Math.max(...months.map(value)), paid ? 100 : 60);
  const top = ticks[ticks.length - 1];
  const order = new Map(report.jobs.map((job, index) => [job.id, index]));
  const what = paid ? "Take-home" : "Hours";

  return <figure className="px-5 pb-4 pt-4 sm:px-6 print:hidden">
    <figcaption className="mb-5">
      <span className="sr-only">{what} by month in {report.year}. The table below has the same figures.</span>
      {report.jobs.length > 1 && <span className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-[var(--muted-foreground)]">
        {report.jobs.map((job) => <span key={job.id} className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: job.color }} /><span className="wrap-anywhere">{job.name}</span></span>)}
      </span>}
    </figcaption>
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
      <div aria-hidden="true" className="relative h-48 text-right text-xs leading-none tabular-nums text-[var(--muted-foreground)]">
        {/* The widest label holds the column open; the rest are placed on their lines. */}
        <span className="invisible">{tickLabel(top, paid)}</span>
        {ticks.map((tick) => <span key={tick} className="absolute right-0 translate-y-1/2" style={{ bottom: `${tick / top * 100}%` }}>{tickLabel(tick, paid)}</span>)}
      </div>
      <div className="relative">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-48">
          {ticks.map((tick) => <span key={tick} className="absolute inset-x-0 h-px translate-y-1/2 bg-[var(--border)]" style={{ bottom: `${tick / top * 100}%` }} />)}
        </div>
        <ol className="relative flex">
          {months.map((month, index) => {
            const name = monthName(month.key);
            const parts = month.jobs.filter((job) => value(job) > 0).sort((a, b) => order.get(b.id)! - order.get(a.id)!);
            return <li key={month.key} className="relative min-w-0 flex-1 text-center">
              <span className="sr-only">{name}: {worded(month)}</span>
              <span aria-hidden="true" className="mx-auto flex h-48 w-3/5 max-w-12 flex-col justify-end">
                {/* The bar's height is the month's total; the gaps between jobs come out of it. */}
                <span className="flex flex-col gap-0.5 overflow-hidden rounded-t transition-opacity [li:hover_&]:opacity-85" style={{ height: `${value(month) / top * 100}%` }}>
                  {parts.map((job) => <span key={job.id} className="min-h-0 basis-0" style={{ flexGrow: value(job), background: job.color }} />)}
                </span>
              </span>
              <span aria-hidden="true" className="block pt-2 text-xs text-[var(--muted-foreground)]">{name.slice(0, 3)}</span>
              {parts.length > 0 && <span aria-hidden="true" className={cn("pointer-events-none absolute top-0 z-10 hidden w-max max-w-60 rounded-xl border bg-[var(--card)] px-3 py-2.5 text-left text-xs shadow-lg shadow-black/10 [li:hover_&]:block", index < months.length / 2 ? "left-4/5" : "right-4/5")}>
                <span className="flex justify-between gap-5 font-semibold"><span>{name}</span><span className="tabular-nums">{worded(month)}</span></span>
                {report.jobs.length > 1 && [...parts].reverse().map((job) => <span key={job.id} className="mt-1.5 flex items-center justify-between gap-5 text-[var(--muted-foreground)]"><span className="flex min-w-0 items-center gap-1.5"><span className="size-2 shrink-0 rounded-full" style={{ background: job.color }} /><span className="truncate">{job.name}</span></span><span className="tabular-nums">{worded(job)}</span></span>)}
              </span>}
            </li>;
          })}
        </ol>
      </div>
    </div>
  </figure>;
}

/** Whole dollars or whole hours: `niceAxisTicks` never lands between them. */
function tickLabel(tick: number, paid: boolean) {
  return paid ? `$${(tick / 100).toLocaleString("en-US")}` : `${tick / 60}h`;
}
