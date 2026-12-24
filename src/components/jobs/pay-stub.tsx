"use client";

import { useDisplay } from "@/components/display-provider";
import { formatPercent } from "@/components/jobs/job-summary";
import { useCountTo } from "@/components/jobs/use-count-to";
import styles from "@/components/jobs/job-settings.module.css";
import { calculateEarnings, formatCents, type PaySnapshot } from "@/lib/earnings";
import { payPeriodFor, paydayFor, type PaySchedule } from "@/lib/pay-period";
import { cn } from "@/lib/utils";

/** The cards of the job page that the stub has a part for. */
export type StubPart = "pay" | "hours" | "pay-period";

/** With no weekly limit there is no full week to price, so the stub prices this many hours and says so. */
const SAMPLE_WEEK_MINUTES = 10 * 60;
/** More deductions than this are one line, or the stub outgrows a laptop screen. */
const DEDUCTION_LINES = 4;

const minus = (cents: number) => (cents ? `−${formatCents(cents)}` : formatCents(0));

function weekOf(pay: PaySnapshot, limitMinutes: number | null) {
  return calculateEarnings(limitMinutes ?? SAMPLE_WEEK_MINUTES, pay).netCents;
}

function Line({ label, value }: { label: string; value: string }) {
  return <span className="flex justify-between gap-3 py-px">
    <span className="min-w-0 wrap-anywhere text-[var(--muted-foreground)]">{label}</span>
    <span className="shrink-0 tabular-nums">{value}</span>
  </span>;
}

/**
 * What the job pays, as a pay stub that stays in view beside its settings and
 * follows them as they are typed. Each part is a button to the card it comes
 * from, and the card on screen lights its part.
 */
export function PayStub({ name, pay, limitMinutes, schedule, today, active, onGo }: {
  name: string;
  pay: PaySnapshot;
  limitMinutes: number | null;
  schedule: PaySchedule | null;
  today: string;
  active: StubPart | null;
  onGo: (part: StubPart) => void;
}) {
  const { formatMinutes, formatPayPeriod, formatPayDay } = useDisplay();
  const hour = calculateEarnings(60, pay);
  const kept = useCountTo(hour.netCents);
  const week = useCountTo(weekOf(pay, limitMinutes));
  const period = schedule ? payPeriodFor(today, schedule) : null;
  const payday = schedule && period ? paydayFor(period, schedule) : null;
  const cut = (basisPoints: number) => Math.round((hour.grossCents * basisPoints) / 10_000);
  const grouped = pay.deductions.length > DEDUCTION_LINES;
  const part = (id: StubPart) => ({ type: "button" as const, onClick: () => onGo(id), "data-active": active === id || undefined, className: styles.part });

  return <div className={styles.shade}>
    <div className={styles.paper}>
      <p className="flex items-center gap-2.5 px-4.5 pb-2.5 pt-3 text-sm font-semibold">
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-[var(--job)]" />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <span className="text-[13px] font-medium text-[var(--muted-foreground)]">Estimate</span>
      </p>
      <button {...part("pay")}>
        <span className={styles.partTitle}>One hour</span>
        <Line label="Hourly rate" value={formatCents(hour.grossCents)} />
        <Line label={`Tax ${formatPercent(pay.taxRateBasisPoints)}`} value={minus(hour.taxCents)} />
        {grouped
          ? <Line label={`${pay.deductions.length} deductions`} value={minus(hour.deductionCents)} />
          : pay.deductions.map((deduction, index) => <Line key={index} label={`${deduction.name} ${formatPercent(deduction.rateBasisPoints)}`} value={minus(cut(deduction.rateBasisPoints))} />)}
        <span className="mt-1.5 flex items-end justify-between gap-3 font-semibold">
          <span>You keep</span>
          <span className={cn(styles.money, "text-[2.375rem] leading-none")}>{formatCents(kept)}</span>
        </span>
      </button>
      <button {...part("hours")}>
        <span className={styles.partTitle}>{limitMinutes ? `A full week, ${formatMinutes(limitMinutes)}` : `A ${formatMinutes(SAMPLE_WEEK_MINUTES)} week, no limit set`}</span>
        <span className={cn(styles.money, "mt-0.5 block text-[1.5625rem] leading-tight")}>≈ {formatCents(week)}</span>
      </button>
      <button {...part("pay-period")}>
        <span className={styles.partTitle}>{period ? "This pay period" : "Pay period"}</span>
        <span className="block py-px tabular-nums text-[var(--muted-foreground)]">{period ? formatPayPeriod(period) : "No schedule yet"}</span>
        {payday && period && <span className="flex justify-between gap-3 py-px font-semibold"><span>Payday</span><span className="tabular-nums">{formatPayDay(payday, true)}</span></span>}
      </button>
    </div>
  </div>;
}
