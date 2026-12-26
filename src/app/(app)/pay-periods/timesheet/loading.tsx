import { Skeleton, SkeletonWords } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const card = "premium-card mt-5 overflow-hidden rounded-2xl border bg-[var(--card)]";

/**
 * The timesheet while it loads: its heading, the three choices, the totals and
 * the first days. Pay periods shares the loading view above this folder, so
 * without one here a click on Timesheet changed nothing until the page came.
 */
export default function Loading() {
  return <div aria-busy="true" aria-live="polite">
    <span className="sr-only">Loading timesheet</span>
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div className="min-w-0">
        <p className="font-display text-[1.75rem] font-semibold leading-9 tracking-[-0.03em]"><SkeletonWords>Timesheet · Dec 21, 2026 – Jan 3, 2027</SkeletonWords></p>
        <p className="mt-1.5 max-w-2xl text-sm leading-6"><SkeletonWords>All active jobs · Dates follow the first job’s pay schedule.</SkeletonWords></p>
      </div>
      <div className="flex shrink-0 gap-2"><Skeleton className="h-11 w-[86px] rounded-xl" /><Skeleton className="h-11 w-[90px] rounded-xl" /></div>
    </div>
    <div className="mb-2 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
      <div><Skeleton className="mb-1.5 h-4 w-20" /><div className="flex flex-wrap gap-2"><Skeleton className="h-11 w-32 rounded-full sm:h-9" /><Skeleton className="h-11 w-28 rounded-full sm:h-9" /></div></div>
      <div><Skeleton className="mb-1.5 h-4 w-16" /><Skeleton className="h-11 w-full rounded-xl sm:h-9 sm:w-64" /></div>
      <div><Skeleton className="mb-1.5 h-4 w-20" /><Skeleton className="h-[50px] w-[200px] rounded-full sm:h-9" /></div>
    </div>
    <div className={card}>
      <div className="border-b px-5 py-3 sm:px-6"><Skeleton className="h-6 w-40" /></div>
      <div className="grid grid-cols-2 divide-x max-sm:[&>:last-child]:col-span-2 max-sm:[&>:last-child]:border-t sm:grid-cols-3">{["worked", "pay", "planned"].map((stat) => <div key={stat} className="h-[102px] px-5 py-4 sm:px-6"><Skeleton className="h-4 w-20" /><Skeleton className="mt-2 h-6 w-24" /><Skeleton className="mt-2 h-4 w-28 max-w-full" /></div>)}</div>
    </div>
    <div className={card}>
      <div className="border-b px-5 py-3 sm:px-6"><Skeleton className="h-6 w-28" /></div>
      {[0, 1, 2, 3, 4, 5].map((day) => <div key={day} className={cn("grid gap-3 px-5 py-3 sm:px-6", day > 0 && "border-t")}><Skeleton className="h-4 w-32" /><Skeleton className="h-4 w-full" /></div>)}
    </div>
  </div>;
}
