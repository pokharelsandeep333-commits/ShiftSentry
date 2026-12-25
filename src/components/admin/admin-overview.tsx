import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CalendarX2, Check, ChevronRight, UserRoundX, UserX, type LucideIcon } from "lucide-react";
import { PageIntro } from "@/components/page-header";
import { AuditRows } from "@/components/admin/audit-list";
import { UsageTrends } from "@/components/admin/usage-trends";
import type { AuditRow } from "@/lib/admin-audit-server";
import type { UsageStats } from "@/lib/admin-stats";
import type { Display } from "@/lib/display-preferences";
import styles from "./admin.module.css";

function percent(part: number, whole: number) {
  return whole ? Math.round((part / whole) * 100) : 0;
}

/** One share of every account: the count, its percent, and a bar. `parts` split the bar where one share has two states. */
function Share({ label, count, whole, detail, parts, index }: { label: string; count: number; whole: number; detail?: ReactNode; parts?: { count: number; tone: string }[]; index: number }) {
  return <li className={styles.share}>
    <b>{label}</b>
    <span className={styles.figure}>{count}</span>
    <span aria-hidden="true" className={styles.meter}>
      {(parts ?? [{ count, tone: "accent" }]).filter((part) => part.count > 0).map((part) => <i key={part.tone} data-tone={part.tone} style={{ width: `${part.count / Math.max(1, whole) * 100}%`, "--i": index } as CSSProperties} />)}
    </span>
    <span className={styles.small} style={{ gridColumn: "1 / -1" }}>{percent(count, whole)}% of accounts{detail && <>. {detail}</>}</span>
  </li>;
}

/**
 * The admin overview: what needs a look first, then the two trends, how the
 * accounts are doing, and the latest admin activity. `/admin` loads the data;
 * this draws it. Totals only, never a row about one person.
 */
export function AdminOverview({ stats, recent, timeZone, display, now }: { stats: UsageStats; recent: AuditRow[]; timeZone: string; display: Display; now: Date }) {
  const { google, pendingDeletion, disabled } = stats;
  const attention: { count: number; label: string; href: string; tone: string; icon: LucideIcon }[] = [
    { count: pendingDeletion, label: pendingDeletion === 1 ? "account deletion is stuck pending" : "account deletions are stuck pending", href: "/admin/users?status=pending", tone: "danger", icon: UserRoundX },
    { count: google.needsReconnect, label: google.needsReconnect === 1 ? "Google Calendar connection needs reconnecting" : "Google Calendar connections need reconnecting", href: "/admin/integrations", tone: "warning", icon: CalendarX2 },
    { count: disabled, label: disabled === 1 ? "account is disabled" : "accounts are disabled", href: "/admin/users?status=disabled", tone: "warning", icon: UserX },
  ].filter((item) => item.count > 0);
  const notAccepted = stats.accounts - stats.acceptedCurrentTerms;

  return <div className={styles.page}>
    <PageIntro description="Totals across every account. Nothing on this page shows one person's data." />

    <div className={styles.stack}>
      <section aria-label="Needs attention" className={`${styles.card} ${styles.flush}`}>
        {attention.length ? <ul className={styles.attention}>
          {attention.map(({ count, label, href, tone, icon: Icon }) => <li key={href}><Link href={href}>
            <span aria-hidden="true" data-tone={tone} className={styles.icon}><Icon /></span>
            <span className={styles.figure}>{count}</span>
            <p>{label}</p>
            <ArrowRight aria-hidden="true" className={`${styles.go} size-4`} />
          </Link></li>)}
        </ul> : <p className={styles.clear}><span aria-hidden="true" data-tone="good" className={styles.icon}><Check /></span><span className={styles.sub}><b className="font-semibold text-[var(--foreground)]">All clear.</b> Nothing needs you right now.</span></p>}
      </section>

      <UsageTrends shifts={stats.shiftsByDay} signups={stats.signupsByWeek} />

      <div className={styles.halves}>
        <section aria-labelledby="accounts-title" className={styles.card}>
          <div className={styles.head}><h2 id="accounts-title" className={styles.title}>{stats.accounts} account{stats.accounts === 1 ? "" : "s"}</h2><Link href="/admin/users" className={styles.link}>All users<ChevronRight aria-hidden="true" /></Link></div>
          <ul className={styles.shares}>
            <Share index={0} label="Active this week" count={stats.activeThisWeek} whole={stats.accounts} detail="Added a shift in the last 7 days" />
            <Share index={1} label="On the current Terms" count={stats.acceptedCurrentTerms} whole={stats.accounts} detail={notAccepted > 0 ? "The rest are asked on their next visit; nothing for you to do" : undefined} />
            <Share index={2} label="Google Calendar connected" count={google.active + google.needsReconnect} whole={stats.accounts} parts={[{ count: google.active, tone: "accent" }, { count: google.needsReconnect, tone: "warning" }]} detail={google.needsReconnect ? `${google.needsReconnect} need${google.needsReconnect === 1 ? "s" : ""} reconnecting` : undefined} />
          </ul>
        </section>

        <section aria-labelledby="activity-title" className={styles.card}>
          <div className={styles.head}><h2 id="activity-title" className={styles.title}>Recent admin activity</h2><Link href="/admin/audit" className={styles.link}>Audit log<ChevronRight aria-hidden="true" /></Link></div>
          {recent.length ? <AuditRows rows={recent} timeZone={timeZone} display={display} now={now} className={styles.plain} /> : <p className={`${styles.sub} mt-3`}>No admin activity recorded in the last 30 days.</p>}
        </section>
      </div>
    </div>
  </div>;
}
