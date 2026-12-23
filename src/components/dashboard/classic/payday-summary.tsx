import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PaycheckSplit, usePaychecks } from "@/components/dashboard/dashboard-shared";
import { formatCents } from "@/lib/earnings";
import type { PayPeriodSummary } from "@/lib/pay-period";
import { cn } from "@/lib/utils";
import { moneyText } from "./money-tone";
import styles from "./dashboard.module.css";

/** Green once it is all earned; grey while some of it is still to come. */
const tone = ({ netCents, toComeCents }: { netCents: number; toComeCents: number }) => toComeCents > 0 ? "text-[var(--muted-foreground)]" : moneyText(netCents);

/** Every paycheck still to come: the next one as the headline, the rest listed
 *  under it by date. One row a job and period, never summed, since each job
 *  pays on its own. The Pay periods card, which the link opens, has the detail. */
export function PaydaySummary({ periods, snapshotAt, timeZone, onShowDetails }: { periods: PayPeriodSummary[]; snapshotAt: string; timeZone: string; onShowDetails?: () => void }) {
  const { next, later, hiddenCount, showAll, hasDates, emptyNote } = usePaychecks(periods, snapshotAt, timeZone);

  return <section aria-labelledby="next-payday-title" className={styles.payday}>
    <div className="flex items-center justify-between gap-3">
      <h2 id="next-payday-title" className="font-display text-base font-semibold">Payday</h2>
      {next
        ? <a href={onShowDetails ? "#pay-periods" : "/pay-periods"} onClick={onShowDetails} className="-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-semibold text-[var(--primary)] transition-colors hover:bg-[var(--primary-soft)] sm:min-h-8"><span className="sr-only">Pay </span>Periods<ArrowUpRight aria-hidden="true" className="size-3.5" /></a>
        : <Link href="/jobs" className="-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-semibold text-[var(--primary)] transition-colors hover:bg-[var(--primary-soft)] sm:min-h-8">{hasDates ? "Jobs" : "Set up"}<ArrowUpRight aria-hidden="true" className="size-3.5" /></Link>}
    </div>
    {next
      ? <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1">
        <p className="font-semibold">{next.date} <span className="whitespace-nowrap text-xs font-normal text-[var(--muted-foreground)]">{next.when}</span></p>
        <p className={cn("text-right font-display text-2xl font-semibold tracking-[-0.02em] tabular-nums", tone(next))} title="Estimated take-home, after tax and deductions">{formatCents(next.netCents)}<span className="ml-1 font-sans text-xs font-medium tracking-normal text-[var(--muted-foreground)]">est.</span></p>
        <p className="flex min-w-0 items-center gap-2 text-sm"><span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: next.jobColor }} /><span className="min-w-0 [overflow-wrap:anywhere]">{next.jobName}</span></p>
        <p className="text-right text-xs tabular-nums text-[var(--muted-foreground)]"><PaycheckSplit {...next} /></p>
      </div>
      : <p className="mt-1 text-sm text-[var(--muted-foreground)]">{emptyNote}</p>}
    {later.length > 0 && <ul aria-label="Later paychecks" className="mt-3 divide-y border-t">
      {later.map((paycheck) => <li key={paycheck.key} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 py-2.5 text-sm tabular-nums last:pb-0">
        <span aria-hidden="true" className="size-2 rounded-full" style={{ background: paycheck.jobColor }} />
        <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{paycheck.jobName}</span>
        <span className={cn("font-semibold", tone(paycheck))}>{formatCents(paycheck.netCents)}</span>
        <span className="col-span-2 col-start-2 flex flex-wrap justify-between gap-x-3 text-xs text-[var(--muted-foreground)]"><span>{paycheck.date}</span><PaycheckSplit {...paycheck} /></span>
      </li>)}
    </ul>}
    {hiddenCount > 0 && <button type="button" onClick={showAll} className="-ml-2 mt-2 inline-flex min-h-11 items-center rounded-full px-2 text-xs font-semibold text-[var(--primary)] outline-none transition-colors hover:bg-[var(--primary-soft)] focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:min-h-8">Show {hiddenCount} more</button>}
  </section>;
}
