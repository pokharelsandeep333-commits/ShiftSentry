import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, CalendarPlus, Wallet } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { withReturn } from "@/lib/return-path";
import { cn } from "@/lib/utils";
import styles from "./first-step.module.css";

const ICONS = { job: BriefcaseBusiness, shift: CalendarPlus, pay: Wallet };

/**
 * The one step that fills a page with nothing on it yet, drawn where the first
 * thing will be. `color` is the job's, once there is one.
 */
export function FirstStepTile({ icon = "job", title, text, href, action, color, className }: { icon?: keyof typeof ICONS; title: string; text: ReactNode; href: string; action: string; color?: string; className?: string }) {
  const Icon = ICONS[icon];
  return <div className={cn(styles.step, className)} style={color ? { "--tint": color } as CSSProperties : undefined}>
    <p className={styles.title}><span aria-hidden="true" className={styles.icon}><Icon /></span>{title}</p>
    <p className={styles.text}>{text}</p>
    <Link href={href} className={cn(buttonVariants(), "mt-4 h-11 w-full gap-2 sm:h-10")}>{action}<ArrowRight aria-hidden="true" className="size-4" /></Link>
  </div>;
}

/** The first job, and after it the first shift there. `from` is the page a saved shift goes back to. */
export function FirstJobOrShift({ job, from, className }: { job: { id: string; name: string; color: string } | undefined; from: string; className?: string }) {
  return job
    ? <FirstStepTile className={className} icon="shift" color={job.color} title="Your first shift" text={<>At <b>{job.name}</b>. Pick a day and drag your hours.</>} href={withReturn(`/shifts/new?jobId=${job.id}`, from)} action="Plan a shift" />
    : <FirstStepTile className={className} title="Your first job" text="Just a name and hourly rate." href="/jobs/new" action="Add a job" />;
}

/** The shape of rows to come: a dot or a date tile, a name and an amount, with nothing in them. */
export function RowsToCome({ kind, rows }: { kind: "paycheck" | "shift"; rows: number }) {
  return <ul aria-hidden="true" className={styles.rows} data-kind={kind}>
    {Array.from({ length: rows }, (_, index) => <li key={index}><i className={styles.mark} /><span><i style={{ width: `${[62, 48, 56][index % 3]}%` }} /><i style={{ width: `${[38, 46, 34][index % 3]}%` }} /></span><i className={styles.sum} /></li>)}
  </ul>;
}

/** A page with nothing on it yet, in the box its things will be in: what it is for, its next step, and the shape of what comes. */
export function EmptyPage({ title, note, kind, rows = 3, children }: { title: string; note: string; kind: "paycheck" | "shift"; rows?: number; children: ReactNode }) {
  return <section aria-labelledby="empty-page-title" className={styles.page}>
    <header><h2 id="empty-page-title">{title}</h2><p>{note}</p></header>
    <div className={styles.pageBody}>{children}<RowsToCome kind={kind} rows={rows} /></div>
  </section>;
}
