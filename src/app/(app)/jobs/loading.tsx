import type { CSSProperties } from "react";
import styles from "@/components/jobs/job-slips.module.css";
import { Skeleton } from "@/components/ui/skeleton";

/** Pay slips under their headers, matching the jobs list. */
export default function Loading() {
  return <div aria-busy="true" aria-live="polite">
    <span className="sr-only">Loading jobs</span>
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div className="flex h-6 items-center"><Skeleton className="h-4 w-56 max-w-full" /></div>
      <Skeleton className="h-11 w-28 shrink-0 rounded-xl" />
    </div>
    <div className={styles.list}><div className={styles.slips}>
      {[0, 1, 2].map((job) => <div key={job} className={styles.job} style={{ "--job": "var(--border)" } as CSSProperties}>
        <div className={styles.head}><Skeleton className="size-12 shrink-0 rounded-xl" /><Skeleton className="h-6 w-36 max-w-full" /></div>
        <div className={styles.shade} style={{ animation: "none" }}><div className={styles.paper}>
          <div className={styles.part}><Skeleton className="h-4 w-20" /><Skeleton className="mt-2 h-9 w-36" /><Skeleton className="mt-2.5 h-4 w-40" /></div>
          {[0, 1].map((part) => <div key={part} className={styles.part}><div className={styles.line}><Skeleton className="h-4 w-20" /><Skeleton className="h-5 w-16" /></div><div className={styles.line}><Skeleton className="h-4 w-28" /><Skeleton className="h-4 w-14" /></div></div>)}
          <div className={styles.part}><div className={styles.line}><Skeleton className="h-4 w-16" /><Skeleton className="h-4 w-20" /></div></div>
        </div></div>
      </div>)}
    </div></div>
  </div>;
}
