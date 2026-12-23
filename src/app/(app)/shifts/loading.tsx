import { Skeleton } from "@/components/ui/skeleton";

/** Mirrors the page (Add shift, filters, this week open, then a card of week rows) so nothing jumps when it arrives. */
export default function Loading() {
  return <div aria-busy="true" aria-live="polite">
    <span className="sr-only">Loading shifts</span>
    <div className="mb-6 hidden justify-between gap-4 sm:flex sm:items-center">
      <div className="flex h-6 items-center"><Skeleton className="h-4 w-[28rem] max-w-full" /></div>
      <Skeleton className="h-11 w-32 shrink-0 rounded-xl" />
    </div>
    {/* On the heading's row on a phone, where ShiftLogHeader puts the button. */}
    <Skeleton className="-mt-[54px] mb-2.5 ml-auto h-11 w-[115px] rounded-xl sm:hidden" />
    <div className="mb-4 flex flex-wrap gap-2 sm:mb-5"><Skeleton className="h-[52px] w-56 rounded-full sm:h-[38px]" /></div>

    <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)]">
      <div className="flex min-h-[76px] items-center gap-5 px-5">
        <div className="flex-1"><Skeleton className="h-5 w-32" /><Skeleton className="mt-2 h-3.5 w-24" /></div>
        <Skeleton className="h-5 w-16" />
        <Skeleton className="h-5 w-20" />
      </div>
      <div className="border-t border-[var(--border)] px-5 py-3">{[0, 1, 2].map((row) => <div key={row} className="flex items-center gap-4 py-2.5">
        <Skeleton className="h-[52px] w-12 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1"><Skeleton className="h-4 w-48 max-w-full" /><Skeleton className="mt-2 h-3.5 w-36 max-w-full" /></div>
        <Skeleton className="h-4 w-14 shrink-0" />
        <Skeleton className="h-4 w-16 shrink-0" />
      </div>)}</div>
    </div>

    <Skeleton className="mb-3 ml-1 mt-8 h-4 w-24" />
    <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)]">{[0, 1, 2, 3].map((week) => <div key={week} className="flex min-h-[58px] items-center gap-5 border-b border-[var(--border)] px-5 last:border-b-0">
      <div className="flex-1"><Skeleton className="h-4 w-32 max-w-full" /></div>
      <Skeleton className="h-4 w-12" />
      <Skeleton className="h-4 w-20" />
    </div>)}</div>
  </div>;
}
