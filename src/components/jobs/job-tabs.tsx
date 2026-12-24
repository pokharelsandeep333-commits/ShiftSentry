import Link from "next/link";
import { cn } from "@/lib/utils";

/** The switch between a job's work and what it is set to. Two addresses, so each loads only what it shows and can be linked to. */
export function JobTabs({ id, current, className }: { id: string; current: "overview" | "settings"; className?: string }) {
  return <nav aria-label="Job view" className={cn("mb-5 inline-flex rounded-full border bg-[var(--card)]/60 p-0.5", className)}>
    {([["overview", "Overview", `/jobs/${id}`], ["settings", "Pay and settings", `/jobs/${id}/settings`]] as const).map(([key, label, href]) => <Link key={key} href={href} scroll={false} aria-current={current === key ? "page" : undefined} className={cn(
      "press inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold outline-none focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:min-h-8 sm:text-xs",
      current === key ? "bg-[var(--primary-soft)] text-[var(--primary-ink)]" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]",
    )}>{label}</Link>)}
  </nav>;
}
