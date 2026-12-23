import { useDisplay } from "@/components/display-provider";
import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { ChevronRight } from "lucide-react";
import { nextPaydayFor } from "@/lib/dashboard-insights";
import { daysBetween, type PayPeriodSummary } from "@/lib/pay-period";
import { cn } from "@/lib/utils";
import { Amount } from "./money-tone";
import styles from "./dashboard.module.css";

/** The next expected paycheck as one headline: when, and roughly how much.
 *  Which jobs it covers sit under it; the full split lives on the Pay periods
 *  card, which the link opens. */
export function PaydaySummary({ periods, snapshotAt, timeZone, onShowDetails }: { periods: PayPeriodSummary[]; snapshotAt: string; timeZone: string; onShowDetails?: () => void }) {
  const { formatPayDay } = useDisplay();
  const today = formatInTimeZone(snapshotAt, timeZone, "yyyy-MM-dd");
  const payday = nextPaydayFor(periods, today);
  const hasDates = periods.some((period) => period.current.payday !== null);

  const days = payday ? daysBetween(today, payday.date) : 0;
  // A period still running counts its planned shifts, which are not earned yet.
  const planned = payday && periods.some(({ jobId, current }) => current.payday === payday.date && current.scheduled.netCents > 0 && payday.jobs.some((job) => job.jobId === jobId));
  const when = days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;

  return <section aria-labelledby="next-payday-title" className={styles.payday}>
    <div className={styles.head}>
      <h2 id="next-payday-title" className={styles.title}>Payday</h2>
      {payday
        ? <a href={onShowDetails ? "#pay-periods" : "/pay-periods"} onClick={onShowDetails} aria-label="Pay-period details" className={styles.link}>Periods<ChevronRight aria-hidden="true" className="size-3.5" /></a>
        : <Link href="/jobs" className={styles.link}>{hasDates ? "Jobs" : "Set up"}<ChevronRight aria-hidden="true" className="size-3.5" /></Link>}
    </div>
    {payday
      ? <div className="my-auto pt-4">
        <p className={styles.sub}><span className="font-medium text-[var(--foreground)]">{formatPayDay(payday.date, true)}</span>, {when}</p>
        <p className={cn(styles.featureTime)} title="Estimated net, after tax and deductions"><Amount cents={payday.netCents} tone={planned ? "planned" : "earned"} /><span className="ml-1.5 font-sans text-xs tracking-normal text-[var(--muted-foreground)]">est.</span></p>
        <p className="mt-3 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem]">{payday.jobs.map((job) => <span key={job.jobId} className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className={styles.dot} style={{ background: job.jobColor }} /><span className="truncate font-medium">{job.jobName}</span></span>)}</p>
      </div>
      : <p className={cn(styles.sub, "mt-3")}>{hasDates ? "No pay due in an upcoming period." : "Add a payday to a job to see your next paycheck."}</p>}
  </section>;
}
