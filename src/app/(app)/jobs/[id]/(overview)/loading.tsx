import { JobHeadingSkeleton } from "@/components/jobs/job-form-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

function Panel({ rows }: { rows: number }) {
  return <div className="overflow-hidden rounded-2xl border bg-[var(--card)]">
    <div className="flex min-h-14 items-center px-5 sm:px-6"><Skeleton className="h-5 w-28" /></div>
    {Array.from({ length: rows }, (_, row) => <div key={row} className="flex items-center justify-between gap-4 border-t px-5 py-3.5 sm:px-6"><Skeleton className="h-4 w-36" /><Skeleton className="h-4 w-16" /></div>)}
  </div>;
}

/** The heading and tabs, the two figures and the shifts, with the side panels beside them on a wide screen. */
export default function Loading() {
  return <div aria-busy="true" aria-live="polite">
    <span className="sr-only">Loading job</span>
    <JobHeadingSkeleton />
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(19rem,1fr)] xl:gap-5">
      <div className="grid gap-4 xl:gap-5">
        <div className="grid overflow-hidden rounded-2xl border bg-[var(--card)] max-sm:divide-y sm:grid-cols-2 sm:divide-x">{[0, 1].map((figure) => <div key={figure} className="px-5 py-5 sm:px-6"><Skeleton className="h-4 w-24" /><Skeleton className="mt-3 h-8 w-28" /><Skeleton className="mt-3 h-3.5 w-40" /></div>)}</div>
        <Panel rows={6} />
      </div>
      <div className="grid gap-4 xl:gap-5"><Panel rows={2} /><Panel rows={4} /></div>
    </div>
  </div>;
}
