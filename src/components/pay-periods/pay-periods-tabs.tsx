import { PickLink } from "@/components/ui/intent-link";
import { cn } from "@/lib/utils";

export type PayPeriodsTab = "periods" | "report";

/**
 * The switch between one job's pay periods and the earnings report. Plain
 * links on one address (`?view=report`), so the `(app)` loading boundary,
 * keyed by the top segment, never flashes on a switch. The other view loads
 * in full as the pointer reaches its tab, so the switch is close to instant.
 */
export function PayPeriodsTabs({ current }: { current: PayPeriodsTab }) {
  return <nav aria-label="Pay periods view" data-picks className="mb-5 inline-flex rounded-full border bg-[var(--card)]/60 p-0.5 print:hidden">
    {([["periods", "Periods", "/pay-periods"], ["report", "Report", "/pay-periods?view=report"]] as const).map(([key, label, href]) => <PickLink key={key} full href={href} aria-current={current === key ? "page" : undefined} scroll={false} className={cn(
      "press inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold outline-none focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:min-h-8 sm:text-xs",
      current === key ? "bg-[var(--primary-soft)] text-[var(--primary-ink)]" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]",
    )}>{label}</PickLink>)}
  </nav>;
}
