import { useDisplay } from "@/components/display-provider";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { RecentCompletedShift } from "@/lib/dashboard-insights";
import { formatCents } from "@/lib/earnings";
import { cn } from "@/lib/utils";
import styles from "./dashboard.module.css";

/** The latest completed shifts, each one row: date, job and times, then what it paid. */
export function RecentShifts({ shifts, timeZone }: { shifts: RecentCompletedShift[]; timeZone: string }) {
  const { formatMinutes, stamp } = useDisplay();
  return <section aria-labelledby="recent-shifts-title" className={cn("premium-card", styles.card)}>
    <div className={cn(styles.head, "mb-4")}>
      <h2 id="recent-shifts-title" className={styles.title}>Recent shifts</h2>
      <Link href="/shifts?show=worked" className={styles.link}>Shift log<ChevronRight aria-hidden="true" className="size-3.5" /></Link>
    </div>
    {shifts.length > 0 ? <div className={styles.list}>
      <div aria-hidden="true" className={cn(styles.listHead, styles.recentHead)}><span>Date</span><span>Job</span><span>Time</span><span className={styles.end}>Hours</span><span className={styles.end}>Net / hour</span><span className={styles.end}>Net pay</span></div>
      <ul className={styles.rows}>
        {shifts.map((shift) => {
          const overnight = stamp(shift.startsAt, timeZone, "yyyy-MM-dd") !== stamp(shift.endsAt, timeZone, "yyyy-MM-dd");
          const times = `${stamp(shift.endsAt, timeZone, "EEE")}, ${stamp(shift.startsAt, timeZone, overnight ? "MMM d, h:mm a" : "h:mm a")} – ${stamp(shift.endsAt, timeZone, overnight ? "MMM d, h:mm a" : "h:mm a")}`;
          return <li key={shift.id}>
            <Link href={`/shifts/${shift.id}/edit`} className={styles.recentRow} aria-label={`Open ${shift.jobName}, completed ${stamp(shift.endsAt, timeZone, "MMMM d")}, ${formatMinutes(shift.minutes)}, ${formatCents(shift.netCents)} net`}>
              <time dateTime={shift.endsAt} className={styles.dateTile}><span>{stamp(shift.endsAt, timeZone, "MMM")}</span><span>{stamp(shift.endsAt, timeZone, "d")}</span></time>
              <span className="flex min-w-0 items-center gap-2.5"><span aria-hidden="true" className={styles.dot} style={{ background: shift.jobColor }} /><span className={cn(styles.rowName, "truncate")} title={shift.jobName}>{shift.jobName}</span></span>
              <span className={cn(styles.wide, "truncate text-[var(--muted-foreground)]")}>{times}</span>
              <span className={cn(styles.wide, styles.end)}>{formatMinutes(shift.minutes)}</span>
              <span className={cn(styles.wide, styles.end, "text-[var(--muted-foreground)]")}>{shift.minutes > 0 ? formatCents(Math.round(shift.netCents * 60 / shift.minutes)) : "–"}</span>
              <span className={cn(styles.end, "font-semibold")}>{formatCents(shift.netCents)}</span>
              <span className={cn(styles.narrow, "truncate pl-[18px] text-xs text-[var(--muted-foreground)]")}>{times}</span>
              <span className={cn(styles.narrow, styles.end, "text-xs text-[var(--muted-foreground)]")}>{formatMinutes(shift.minutes)}</span>
            </Link>
          </li>;
        })}
      </ul>
    </div> : <p className={cn(styles.sub, "pb-2")}>Completed shifts land here.</p>}
  </section>;
}
