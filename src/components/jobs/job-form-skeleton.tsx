import type { CSSProperties } from "react";
import styles from "@/components/jobs/job-settings.module.css";
import { Skeleton } from "@/components/ui/skeleton";

/** A job's page above its tabs' content, the same on both, so switching between them moves nothing. */
export function JobHeadingSkeleton() {
  return <>
    <Skeleton className="mb-6 mt-3 h-5 w-16 lg:hidden" />
    <div className="mb-5 flex items-center gap-3.5"><Skeleton className="size-10 shrink-0 rounded-[0.625rem]" /><div><Skeleton className="h-7 w-48" /><Skeleton className="mt-2 h-4 w-56" /></div></div>
    <Skeleton className="mb-5 h-12 w-60 rounded-full sm:h-9 sm:w-52" />
  </>;
}

function CardSkeleton({ fields }: { fields: number }) {
  return <div className={styles.card}>
    <Skeleton className="h-6 w-36" />
    <Skeleton className="mb-5 mt-2 h-4 w-72 max-w-full" />
    <div className={styles.pair}>{Array.from({ length: fields }, (_, field) => <div key={field}><Skeleton className="mb-2 h-4 w-28" /><Skeleton className="h-12 w-full rounded-xl" /></div>)}</div>
  </div>;
}

/** Pay and settings, and Add a job: the banner, the first cards and, where there is room, the pay stub beside them. `tabs` keeps the room of a saved job's tabs. */
export function JobCardsSkeleton({ label, tabs = false }: { label: string; tabs?: boolean }) {
  return <div aria-busy="true" aria-live="polite">
    <span className="sr-only">{label}</span>
    <div className={styles.page} style={{ "--job": "var(--border)" } as CSSProperties}>
      <Skeleton className="mb-6 mt-3 h-5 w-16 lg:hidden" />
      <div className={styles.banner}>
        <div className="flex min-h-13 items-center gap-3.5"><Skeleton className="size-12 shrink-0 rounded-xl" /><Skeleton className="h-8 w-56 max-w-full" /></div>
        {tabs && <Skeleton className="mt-4 h-12 w-60 rounded-full sm:h-9 sm:w-52" />}
      </div>
      <div className={styles.columns}>
        <div className={styles.cards}><CardSkeleton fields={2} /><CardSkeleton fields={2} /><CardSkeleton fields={2} /></div>
        <div className={styles.side}><div className="rounded-[1.125rem] border bg-[var(--card)] p-4.5">
          {[0, 1, 2].map((part) => <div key={part} className="grid gap-2 py-3"><Skeleton className="h-4 w-24" /><Skeleton className="h-4 w-full" /><Skeleton className="h-8 w-32" /></div>)}
        </div></div>
      </div>
    </div>
  </div>;
}
