import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, BriefcaseBusiness } from "lucide-react";
import styles from "@/components/jobs/job-slips.module.css";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The jobs list with no active job: the first slip holds the step that fills
 * it, and the ones beside it only their shape. `again`: there are archived
 * jobs, so it is not the first.
 */
export function FirstJobSlip({ again }: { again: boolean }) {
  return <div className={styles.list}><div className={styles.slips}>
    <section aria-labelledby="first-job-title" className={styles.job} style={{ "--job": "var(--primary)" } as CSSProperties}>
      <span className={styles.head}>
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)]"><BriefcaseBusiness className="size-5" /></span>
        <h2 id="first-job-title" className="min-w-0 flex-1 font-display text-[1.1875rem] font-semibold leading-[1.22] tracking-[-0.03em]">{again ? "Add a job" : "Your first job"}</h2>
      </span>
      <div className={styles.shade}><div className={styles.paper}>
        <div className={styles.part}>
          <p className="text-pretty">Give it a name and an hourly rate. Its slip then shows what you keep an hour, each paycheck, and your week against its limit.</p>
          <Link href="/jobs/new" className={cn(buttonVariants(), "mb-1 mt-4 h-11 w-full gap-2 sm:h-10")}>Add a job<ArrowRight aria-hidden="true" className="size-4" /></Link>
        </div>
      </div></div>
    </section>
    {[1, 2].map((place) => <div key={place} aria-hidden="true" className={cn(styles.job, styles.toCome)} style={{ "--n": place, "--job": "var(--muted-foreground)" } as CSSProperties}>
      <span className={styles.head}><i className="size-12 shrink-0 !rounded-xl" /><i className="w-2/5" /></span>
      <div className={styles.shade}><div className={styles.paper}>
        <div className={styles.part}><i className="w-1/4" /><i className="mt-3 h-6 w-1/2" /></div>
        <div className={styles.part}><i className="w-3/5" /><i className="mt-3 w-2/5" /></div>
      </div></div>
    </div>)}
  </div></div>;
}
