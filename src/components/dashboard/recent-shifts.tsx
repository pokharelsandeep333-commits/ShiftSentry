import { useDisplay } from "@/components/display-provider";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { RecentCompletedShift } from "@/lib/dashboard-insights";
import { formatCents } from "@/lib/earnings";
import { withReturn } from "@/lib/return-path";
import { cn } from "@/lib/utils";
import styles from "./dashboard.module.css";

/** The latest completed shifts, each one row: date, job and times, then what it paid. */
export function RecentShifts({ shifts, timeZone }: { shifts: RecentCompletedShift[]; timeZone: string }) {
  const { formatMinutes, stamp } = useDisplay();
  return <section aria-labelledby="recent-shifts-title" className={cn("premium-card", styles.card)}>
    <div className={cn(styles.head, "mb-2")}>
      <h2 id="recent-shifts-title" className={styles.title}>Recent shifts</h2>
      <Link href="/shifts?show=worked" className={styles.link}>Shift log<ChevronRight aria-hidden="true" className="size-3.5" /></Link>
    </div>
    {shifts.length > 0 ? <ul className={styles.recentRows}>
      {shifts.map((shift) => {
        const overnight = stamp(shift.startsAt, timeZone, "yyyy-MM-dd") !== stamp(shift.endsAt, timeZone, "yyyy-MM-dd");
        const clock = overnight ? "MMM d, h:mm a" : "h:mm a";
        return <li key={shift.id}>
          <Link href={withReturn(`/shifts/${shift.id}/edit`, "/")} className={styles.recentRow} aria-label={`Open ${shift.jobName}, completed ${stamp(shift.endsAt, timeZone, "MMMM d")}, ${formatMinutes(shift.minutes)}, ${formatCents(shift.netCents)} net`}>
            <time dateTime={shift.endsAt} className={styles.dateTile}><span>{stamp(shift.endsAt, timeZone, "MMM")}</span><span>{stamp(shift.endsAt, timeZone, "d")}</span></time>
            <span className="min-w-0">
              <span className="flex min-w-0 items-center gap-2"><span aria-hidden="true" className={styles.dot} style={{ background: shift.jobColor }} /><span className={styles.recentName}>{shift.jobName}</span></span>
              <span className="mt-1 block text-xs text-[var(--muted-foreground)]">{stamp(shift.endsAt, timeZone, "EEE")} · {stamp(shift.startsAt, timeZone, clock)} – {stamp(shift.endsAt, timeZone, clock)}</span>
            </span>
            <span className={styles.recentHours}>{formatMinutes(shift.minutes)}</span>
            <span className={styles.recentNet}>{formatCents(shift.netCents)}</span>
          </Link>
        </li>;
      })}
    </ul> : <p className={cn(styles.sub, "pb-2")}>Completed shifts land here.</p>}
  </section>;
}
