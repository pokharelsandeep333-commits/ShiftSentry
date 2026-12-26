import type { CSSProperties } from "react";
import styles from "@/components/jobs/job-settings.module.css";
import { Skeleton, SkeletonWords } from "@/components/ui/skeleton";

/** Under "Add a job"; new-job.tsx shows it. */
export const NEW_JOB_INTRO = "Only the name and hourly rate are needed. You can change any of it later.";

function CardSkeleton({ fields }: { fields: number }) {
  return <div className={styles.card}>
    <Skeleton className="h-6 w-36" />
    <Skeleton className="mb-5 mt-2 h-4 w-72 max-w-full" />
    <div className={styles.pair}>{Array.from({ length: fields }, (_, field) => <div key={field}><Skeleton className="mb-2 h-4 w-28" /><Skeleton className="h-12 w-full rounded-xl" /></div>)}</div>
  </div>;
}

/** Pay and settings, and Add a job: the banner, the first cards and, where there is room, the pay stub beside them. `links` keeps the room of a saved job's links. */
export function JobCardsSkeleton({ label, links = false }: { label: string; links?: boolean }) {
  return <div aria-busy="true" aria-live="polite">
    <span className="sr-only">{label}</span>
    <div className={styles.page} style={{ "--job": "var(--border)" } as CSSProperties}>
      <Skeleton className="mb-6 mt-3 h-5 w-16 lg:hidden" />
      <div className={styles.banner}>
        <div className="flex min-h-13 items-center gap-3.5"><Skeleton className="size-12 shrink-0 rounded-xl" />{links ? <Skeleton className="h-8 w-56 max-w-full" />
          : <div className="min-w-0"><Skeleton className="h-[26px] w-36 lg:h-8" /><p className="mt-1.5 text-pretty text-sm leading-5"><SkeletonWords>{NEW_JOB_INTRO + " Show me how"}</SkeletonWords></p></div>}</div>
        {links && <div className="mt-4 flex gap-2"><Skeleton className="h-11 w-24 rounded-xl sm:h-10" /><Skeleton className="h-11 w-32 rounded-xl sm:h-10" /></div>}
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
