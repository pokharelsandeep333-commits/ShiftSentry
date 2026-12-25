import { FirstJobOrShift } from "@/components/first-step";
import type { JobSummary } from "@/lib/types";
import card from "./dashboard.module.css";
import styles from "./first-look.module.css";

/** Up next before there is anything to come: the place of the next shift, holding the one step that fills the page. */
export function FirstStep({ job }: { job: JobSummary | undefined }) {
  return <section data-first-step aria-labelledby="next-shift-title" className={card.card}>
    <h2 id="next-shift-title" className={card.title}>Up next</h2>
    <FirstJobOrShift job={job} from="/" className="mt-4" />
  </section>;
}

/** This week's line before it has a step: only the way it will climb, no amounts. */
export function ClimbToCome() {
  const line = "M0,94 L190,94 L230,76 L470,76 L515,54 L760,54 L805,30 L1000,30";
  return <><path d={`${line} L1000,94 Z`} className={styles.climbArea} /><path d={line} className={styles.climbLine} vectorEffect="non-scaling-stroke" /></>;
}

/** Six months of bars to come, under their real names. */
export function MonthsToCome({ labels }: { labels: string[] }) {
  return <div className={styles.months}>
    {labels.map((label, index) => <span key={label}><i aria-hidden="true" style={{ height: `${[26, 38, 34, 52, 60, 78][index % 6]}%`, animationDelay: `${index * 60}ms` }} />{label}</span>)}
  </div>;
}
