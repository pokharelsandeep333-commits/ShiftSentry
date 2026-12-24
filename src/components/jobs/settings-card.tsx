import type { ReactNode } from "react";
import styles from "@/components/jobs/job-settings.module.css";
import { cn } from "@/lib/utils";

/**
 * One card of a job's Pay and settings page. The id is the address other pages
 * link to (`#pay-period`), and `status` is where a save says how it went: in
 * the card that was changed.
 */
export function SettingsCard({ id, title, hint, status, danger = false, children }: { id: string; title: string; hint: ReactNode; status?: ReactNode; danger?: boolean; children?: ReactNode }) {
  return <section id={id} data-card tabIndex={-1} aria-labelledby={`${id}-title`} className={cn(styles.card, "outline-none")} style={danger ? { borderColor: "color-mix(in srgb, var(--danger) 35%, var(--border))" } : undefined}>
    <header className={children ? "mb-4.5" : undefined}>
      <div className="flex min-h-6 items-center justify-between gap-3">
        <h2 id={`${id}-title`} className="min-w-0 font-display text-[1.375rem] font-semibold leading-tight tracking-[-0.03em]">{title}</h2>
        {status}
      </div>
      <p className="mt-1 max-w-[90ch] text-pretty text-[13px] leading-5 text-[var(--muted-foreground)]">{hint}</p>
    </header>
    {children}
  </section>;
}
