import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PaycheckSplit, usePaychecks } from "@/components/dashboard/dashboard-shared";
import type { PayPeriodSummary } from "@/lib/pay-period";
import { cn } from "@/lib/utils";
import { Amount } from "./money-tone";
import styles from "./dashboard.module.css";

/** Every paycheck still to come: the next one as the headline, the rest listed
 *  under it by date. One row a job and period, never summed, since each job
 *  pays on its own. The Pay periods card, which the link opens, has the detail. */
export function PaydaySummary({ periods, snapshotAt, timeZone, onShowDetails }: { periods: PayPeriodSummary[]; snapshotAt: string; timeZone: string; onShowDetails?: () => void }) {
  const { next, later, hiddenCount, showAll, hasDates, emptyNote } = usePaychecks(periods, snapshotAt, timeZone);

  return <section aria-labelledby="next-payday-title" className={styles.payday}>
    <div className={styles.head}>
      <h2 id="next-payday-title" className={styles.title}>Payday</h2>
      {next
        ? <a href={onShowDetails ? "#pay-periods" : "/pay-periods"} onClick={onShowDetails} className={styles.link}><span className="sr-only">Pay </span>Periods<ChevronRight aria-hidden="true" className="size-3.5" /></a>
        : <Link href="/jobs" className={styles.link}>{hasDates ? "Jobs" : "Set up"}<ChevronRight aria-hidden="true" className="size-3.5" /></Link>}
    </div>
    {next
      ? <div className={cn("pt-4", later.length === 0 && "my-auto")}>
        <p className={styles.sub}><span className="font-medium text-[var(--foreground)]">{next.date}</span>, {next.when}</p>
        <p className={styles.featureTime} title="Estimated take-home, after tax and deductions"><Amount cents={next.netCents} tone={next.toComeCents > 0 ? "planned" : "earned"} /><span className="ml-1.5 font-sans text-xs tracking-normal text-[var(--muted-foreground)]">est.</span></p>
        <p className="mt-3 flex min-w-0 items-baseline gap-2 text-[0.8125rem]"><span aria-hidden="true" className={styles.dot} style={{ background: next.jobColor }} /><span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{next.jobName}</span><span className="shrink-0 text-xs tabular-nums text-[var(--muted-foreground)]"><PaycheckSplit {...next} /></span></p>
      </div>
      : <p className={cn(styles.sub, "mt-3")}>{emptyNote}</p>}
    {later.length > 0 && <ul aria-label="Later paychecks" className={styles.paychecks}>
      {later.map((paycheck) => <li key={paycheck.key}>
        <span aria-hidden="true" className={styles.dot} style={{ background: paycheck.jobColor }} />
        <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{paycheck.jobName}</span>
        <span className="font-semibold"><Amount cents={paycheck.netCents} tone={paycheck.toComeCents > 0 ? "planned" : "earned"} /></span>
        <span className={styles.paycheckWhen}><span>{paycheck.date}</span><PaycheckSplit {...paycheck} /></span>
      </li>)}
    </ul>}
    {hiddenCount > 0 && <button type="button" onClick={showAll} className={cn(styles.link, styles.more)}>Show {hiddenCount} more</button>}
  </section>;
}
