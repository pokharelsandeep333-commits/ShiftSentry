import Link from "next/link";
import { Dices, Download, KeyRound, LogOut, Megaphone, MegaphoneOff, NotebookPen, NotebookText, Palette, ShieldCheck, Trash2, UserCheck, UserMinus, UserX, type LucideIcon } from "lucide-react";
import { auditActionLabel } from "@/lib/admin-audit";
import type { AuditRow } from "@/lib/admin-audit-server";
import type { Display } from "@/lib/display-preferences";
import styles from "./admin.module.css";

/** An icon for each stored action, colored only where the act took something away or gave it back. */
const LOOK: Record<string, { icon: LucideIcon; tone?: "danger" | "warning" | "good" }> = {
  "account.disabled": { icon: UserX, tone: "warning" },
  "account.enabled": { icon: UserCheck, tone: "good" },
  "account.password_reset_requested": { icon: KeyRound },
  "account.sessions_revoked": { icon: LogOut },
  "account.note_added": { icon: NotebookPen },
  "account.note_deleted": { icon: NotebookText },
  "account.deleted_by_admin": { icon: Trash2, tone: "danger" },
  "game.room_ended": { icon: Dices },
  "game.player_removed": { icon: UserMinus },
  "game.name_reset": { icon: Dices },
  "announcement.posted": { icon: Megaphone },
  "announcement.cleared": { icon: MegaphoneOff },
  "public_design.current": { icon: Palette },
  "public_design.new": { icon: Palette },
  "audit.exported": { icon: Download },
};

/**
 * Audit events as rows: what was done, to whom, by whom and when, in the
 * viewing admin's zone and formats. A target that still exists links to its
 * page. `now` adds the day to the time, for a list that is not grouped by day;
 * `about` leaves the target out, for a list about one account.
 */
export function AuditRows({ rows, timeZone, display, now, about = false, className }: { rows: AuditRow[]; timeZone: string; display: Display; now?: Date; about?: boolean; className?: string }) {
  const day = (date: Date) => display.stamp(date, timeZone, "yyyy-MM-dd");
  return <ol className={className}>
    {rows.map((row) => {
      const { icon: Icon, tone } = LOOK[row.action] ?? { icon: ShieldCheck };
      return <li key={row.id} className={styles.event}>
        <span aria-hidden="true" data-tone={tone} className={styles.icon}><Icon /></span>
        <span className="min-w-0">
          <b>{auditActionLabel(row.action)}</b>
          {row.target && !about && <>{" "}{row.targetUserId && row.target !== "a deleted account"
            ? <Link href={`/admin/users/${row.targetUserId}`}>{row.target}</Link>
            : <span className="text-[var(--muted-foreground)]">{row.target}</span>}</>}
          <span className={`${styles.small} block wrap-anywhere`}>by {row.actor ?? "System"}</span>
        </span>
        <time dateTime={row.createdAt.toISOString()}>{display.stamp(row.createdAt, timeZone, !now || day(now) === day(row.createdAt) ? "h:mm a" : "MMM d, h:mm a")}</time>
      </li>;
    })}
  </ol>;
}

/** The same rows under the day each happened on; the day stays in view beside them. */
export function AuditDays({ rows, timeZone, display, now }: { rows: AuditRow[]; timeZone: string; display: Display; now: Date }) {
  const day = (date: Date) => display.stamp(date, timeZone, "yyyy-MM-dd");
  const today = day(now);
  const yesterday = day(new Date(now.getTime() - 86_400_000));
  const days: { key: string; rows: AuditRow[] }[] = [];
  for (const row of rows) {
    const key = day(row.createdAt);
    if (days.at(-1)?.key !== key) days.push({ key, rows: [] });
    days[days.length - 1].rows.push(row);
  }
  return <>{days.map(({ key, rows: own }) => {
    const near = key === today ? "Today" : key === yesterday ? "Yesterday" : null;
    const date = display.dayLabel(key, "MMM d");
    return <section key={key} aria-label={near ?? date} className={styles.group}>
      <div className={styles.groupHead}><h2>{near ?? date}</h2><p className={styles.small}>{near ? date : display.dayLabel(key, "EEEE")}</p></div>
      <AuditRows rows={own} timeZone={timeZone} display={display} className={styles.rows} />
    </section>;
  })}</>;
}
