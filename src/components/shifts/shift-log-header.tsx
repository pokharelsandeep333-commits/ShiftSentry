import { IntentLink } from "@/components/ui/intent-link";
import type { Display } from "@/lib/display-preferences";
import Link from "next/link";
import { Plus, TriangleAlert } from "lucide-react";
import { PageIntro } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { isFiltered, shiftLogHref, type ShiftFilters, type ShiftShow } from "@/lib/shift-log";
import type { SyncIssue } from "@/lib/google-sync-plan";
import { cn } from "@/lib/utils";

const SHOWS: { value: ShiftShow; label: string }[] = [
  { value: "all", label: "All" },
  { value: "upcoming", label: "Upcoming" },
  { value: "worked", label: "Worked" },
];

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return <IntentLink href={href} aria-current={active ? "true" : undefined} scroll={false} className={cn(
    "press inline-flex min-h-11 sm:min-h-9 min-w-0 max-w-full items-center gap-2 whitespace-nowrap rounded-full border px-3 text-xs font-semibold outline-none focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)]",
    active ? "border-[color-mix(in_srgb,var(--primary)_35%,var(--border))] bg-[var(--primary-soft)] text-[var(--primary-ink)]" : "bg-[var(--card)]/60 text-[var(--muted-foreground)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]",
  )}>{children}</IntentLink>;
}

/**
 * The log's heading, with Add shift beside it, and the filters. Add shift
 * lives here rather than in the shell header (owner's call, 2026-12-13), and
 * there is no Expand all (same day): each week opens on its own. Filters are links
 * that rewrite the address (`?show=`, `?job=`), so a filtered view survives a
 * refresh, a save (which comes back to them) and the back button. The job
 * chips are the active jobs, in their colours.
 *
 * On a phone the sentence goes, so this week starts higher, and Add shift sits
 * at the end of the heading's own row. The shell draws that row (`PageTitle` in
 * app-shell.tsx): 40px tall, then 12px of page padding, so a 44px button starts
 * 54px up.
 */
export function ShiftLogHeader({ weeks, filters, jobs, addHref }: { weeks: number; filters: ShiftFilters; jobs: { id: string; name: string; color: string }[]; addHref: string }) {
  return <>
    <div className="hidden sm:block">
      <PageIntro
        description="Everything you have worked or scheduled, week by week. Open a shift to change it."
        actions={<Link href={addHref} className={buttonVariants()}><Plus className="size-4" aria-hidden="true" />Add shift</Link>}
      />
    </div>
    <Link href={addHref} className={cn(buttonVariants(), "-mt-[54px] mb-2.5 ml-auto flex w-fit sm:hidden")}><Plus className="size-4" aria-hidden="true" />Add shift</Link>
    {/* Wraps at every width: the sideways scroller it used on phones hid
        every job past the first one or two (owner's call, 2026-11-22). The
        divider only shows from sm, where the row rarely wraps. */}
    {jobs.length > 0 && <nav aria-label="Filter shifts" className="mb-4 flex flex-wrap items-center gap-2 sm:mb-5">
      <span className="shift-segment shrink-0">
        {SHOWS.map((show) => <IntentLink key={show.value} href={shiftLogHref(weeks, { ...filters, show: show.value })} aria-current={filters.show === show.value ? "true" : undefined} scroll={false}>{show.label}</IntentLink>)}
      </span>
      {jobs.length > 1 && <>
        <span aria-hidden="true" className="mx-1 hidden h-5 w-px shrink-0 bg-[var(--border)] sm:block" />
        <Chip href={shiftLogHref(weeks, { ...filters, job: "" })} active={!filters.job}>All jobs</Chip>
        {jobs.map((job) => <Chip key={job.id} href={shiftLogHref(weeks, { ...filters, job: job.id })} active={filters.job === job.id}>
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: job.color }} />
          <span className="truncate">{job.name}</span>
        </Chip>)}
      </>}
      {isFiltered(filters) && <span className="ml-auto flex shrink-0 items-center gap-1">
        <IntentLink href={shiftLogHref(weeks, { show: "all", job: "" })} scroll={false} className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-semibold text-[var(--primary)] transition-colors sm:min-h-9 hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]">Clear filters</IntentLink>
      </span>}
    </nav>}
  </>;
}

/**
 * Google sync's refusals, where the shifts are. The same list the Calendar
 * page shows: each is the user's own job, times and the reason the database
 * gave. Every sync replaces it, so it clears itself once the cause is fixed.
 */
export function SyncIssuesNotice({ display, issues, timeZone }: { display: Display; issues: SyncIssue[]; timeZone: string }) {
  if (!issues.length) return null;
  return <details className="group mb-5 rounded-2xl border border-[color-mix(in_srgb,var(--warning)_40%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_8%,var(--card))] px-4 py-3 text-sm">
    <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2.5 font-semibold [&::-webkit-details-marker]:hidden">
      <TriangleAlert className="size-4 shrink-0 text-[var(--warning)]" aria-hidden="true" />
      <span className="flex-1">Google sync couldn&apos;t add {issues.length === 1 ? "1 event as a shift" : `${issues.length} events as shifts`}</span>
      <span className="text-xs font-medium text-[var(--muted-foreground)] group-open:hidden">Show</span>
    </summary>
    <ul className="mt-2 grid gap-1.5 pb-1 text-[var(--muted-foreground)]">
      {issues.map((issue, index) => <li key={index} className="break-words"><span className="font-medium text-[var(--foreground)]">{issue.jobName}</span> · {display.stamp(issue.startsAt, timeZone, "EEE, MMM d, h:mm a")} · {issue.reason}</li>)}
    </ul>
    <p className="pb-1 text-xs text-[var(--muted-foreground)]">Fix the limit or overlap, or add the shift yourself. The list updates on the next sync.</p>
  </details>;
}
