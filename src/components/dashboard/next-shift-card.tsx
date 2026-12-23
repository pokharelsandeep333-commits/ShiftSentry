import { useDisplay } from "@/components/display-provider";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ChevronRight, Plus } from "lucide-react";
import type { ShiftSummary } from "@/lib/types";
import { addDays } from "@/lib/pay-period";
import { withReturn } from "@/lib/return-path";
import { cn } from "@/lib/utils";
import styles from "./dashboard.module.css";

const MINUTE = 60_000;

function useShiftLabels() {
  const { stamp, formatMinutes } = useDisplay();
  /** "Today", "Tomorrow", or the date, by the viewer's own calendar. */
  function dayLabel(iso: string, now: Date, timeZone: string, short = false) {
    const day = stamp(iso, timeZone, "yyyy-MM-dd");
    const today = stamp(now, timeZone, "yyyy-MM-dd");
    const tomorrow = addDays(today, 1);
    if (day === today) return "Today";
    if (day === tomorrow) return "Tomorrow";
    return stamp(iso, timeZone, short ? "EEE, MMM d" : "EEEE, MMM d");
  }

  /** How soon, to the minute while it is close and in days once it is not. */
  function startsIn(iso: string, now: Date) {
    const minutes = Math.max(1, Math.round((Date.parse(iso) - now.getTime()) / MINUTE));
    if (minutes < 60) return `in ${minutes} min`;
    if (minutes < 24 * 60) return `in ${formatMinutes(minutes - (minutes % 5))}`;
    const days = Math.round(minutes / (24 * 60));
    return `in ${days} day${days === 1 ? "" : "s"}`;
  }

  const time = (iso: string, timeZone: string) => stamp(iso, timeZone, "h:mm a");

  function length(shift: ShiftSummary) {
    return formatMinutes(Math.round((Date.parse(shift.endsAt) - Date.parse(shift.startsAt)) / MINUTE));
  }

  return { time, dayLabel, length, startsIn, formatMinutes };
}

/** The one shift that matters most right now, in its job colour. */
function Feature({ shift, live, now, timeZone }: { shift: ShiftSummary; live: boolean; now: Date; timeZone: string }) {
  const { time, dayLabel, length, startsIn, formatMinutes } = useShiftLabels();
  const start = Date.parse(shift.startsAt);
  const end = Date.parse(shift.endsAt);
  const elapsed = live ? Math.min(100, Math.max(0, ((now.getTime() - start) / (end - start)) * 100)) : 0;
  const left = Math.max(0, Math.round((end - now.getTime()) / MINUTE));

  return <Link href={withReturn(`/shifts/${shift.id}/edit`, "/")} aria-label={`${shift.jobName}, ${dayLabel(shift.startsAt, now, timeZone)} ${time(shift.startsAt, timeZone)} to ${time(shift.endsAt, timeZone)}. Open shift`} className={styles.feature} style={{ "--job": shift.jobColor } as CSSProperties}>
    <p className={styles.featureHead}>
      <span className="font-medium" suppressHydrationWarning>{dayLabel(shift.startsAt, now, timeZone)}</span>
      <span className={styles.featureQuiet} suppressHydrationWarning>{live ? `${formatMinutes(left)} to go` : startsIn(shift.startsAt, now)}</span>
    </p>
    <p className={styles.featureTime}><span className="whitespace-nowrap">{time(shift.startsAt, timeZone)}</span> <span className="text-[var(--muted-foreground)]">–</span> <span className="whitespace-nowrap">{time(shift.endsAt, timeZone)}</span></p>
    <p className="mt-3 flex min-w-0 items-center gap-2 text-[0.8125rem]">
      <span aria-hidden="true" className={styles.dot} style={{ background: shift.jobColor }} />
      <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{shift.jobName}</span>
      <span className={cn(styles.featureQuiet, "shrink-0")}>{length(shift)}</span>
    </p>
    {live && <span aria-hidden="true" className="mt-4 flex h-1 overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--foreground)_8%,transparent)]"><span className="h-full rounded-full" style={{ width: `${elapsed}%`, background: shift.jobColor }} /></span>}
  </Link>;
}

/**
 * What is next: the shift under way, or else the next one, featured; then the
 * few after it, reaching past this week so a Saturday night still shows the
 * Monday ahead.
 */
export function NextShiftCard({ current, upcoming, timeZone, snapshotAt, count = 4 }: { current: ShiftSummary | null; upcoming: ShiftSummary[]; timeZone: string; snapshotAt: string; count?: number }) {
  const { time, dayLabel, length } = useShiftLabels();
  const now = new Date(snapshotAt);
  const featured = current ?? upcoming[0] ?? null;
  const later = current ? upcoming.slice(0, count - 1) : upcoming.slice(1, count);

  return <section aria-labelledby="next-shift-title" className={styles.upNext}>
    <div className={styles.head}>
      <h2 id="next-shift-title" className={cn(styles.title, "flex items-center gap-2")}>
        {current && <span aria-hidden="true" className={cn(styles.dot, "bg-[var(--success)]")} />}
        {current ? "On shift now" : "Up next"}
      </h2>
      {featured && <Link href="/shifts?show=upcoming" className={styles.link}>All upcoming<ChevronRight aria-hidden="true" className="size-3.5" /></Link>}
    </div>
    <div className={styles.nextBody}>
      {featured
        ? <Feature shift={featured} live={Boolean(current)} now={now} timeZone={timeZone} />
        : <Link href={withReturn("/shifts/new", "/")} className="press flex min-h-20 items-center justify-center gap-2 rounded-[10px] border border-dashed text-sm font-medium text-[var(--muted-foreground)] transition-colors hover:border-[var(--primary)] hover:text-[var(--primary)]"><Plus aria-hidden="true" className="size-4" />Plan a shift</Link>}
      {later.length > 0 && <ul className={styles.later}>
        {later.map((shift) => <li key={shift.id}><Link href={withReturn(`/shifts/${shift.id}/edit`, "/")} className={styles.laterRow}>
          <span aria-hidden="true" className={styles.dot} style={{ background: shift.jobColor }} />
          <span className={cn(styles.laterName, "min-w-0 font-medium transition-colors [overflow-wrap:anywhere]")}>{shift.jobName}</span>
          <span className={styles.laterWhen} suppressHydrationWarning>{dayLabel(shift.startsAt, now, timeZone, true)}, {time(shift.startsAt, timeZone)}</span>
          <span className={styles.laterLen}>{length(shift)}</span>
        </Link></li>)}
      </ul>}
    </div>
  </section>;
}
