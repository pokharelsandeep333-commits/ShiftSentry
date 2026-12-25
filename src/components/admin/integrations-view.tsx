import type { CSSProperties } from "react";
import { CalendarDays } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import type { GoogleHealth } from "@/lib/admin-integrations";
import type { Display } from "@/lib/display-preferences";
import styles from "./admin.module.css";

const FEATURE: Record<GoogleHealth["feature"], { badge: React.ReactNode; text: string }> = {
  on: { badge: <Badge variant="success">On</Badge>, text: "Users can connect a calendar, see their events and sync shifts." },
  off: { badge: <Badge variant="muted">Off</Badge>, text: "GOOGLE_CALENDAR_ENABLED is not true, so every Google page and route returns 404." },
  misconfigured: { badge: <Badge variant="danger">Misconfigured</Badge>, text: "The flag is on but the client id, client secret or 32-byte encryption key is missing or invalid, so Google stays off. Check the server's environment." },
};

/** Google Calendar across all accounts, as counts and reasons. `/admin/integrations` loads it. */
export function IntegrationsView({ google, timeZone, display }: { google: GoogleHealth; timeZone: string; display: Display }) {
  const { active, needsReconnect } = google.connections;
  const total = active + needsReconnect;
  const most = Math.max(1, ...google.issues.map((issue) => issue.count));
  const feature = FEATURE[google.feature];

  return <div className={styles.page}>
    <PageHeader title="Integrations" description="How connected services are doing across all accounts. Counts and reasons only: no event titles, job names or times." />

    <div className={styles.stack}>
      <section aria-labelledby="google-title" className={`${styles.card} ${styles.flush}`}>
        <div className="flex items-center gap-3.5 border-b px-5 py-4 sm:px-6">
          <span aria-hidden="true" data-tone="accent" className={styles.icon}><CalendarDays /></span>
          <div className="min-w-0">
            <h2 id="google-title" className={`${styles.title} flex flex-wrap items-center gap-x-2.5 gap-y-1`}>Google Calendar {feature.badge}</h2>
            <p className={`${styles.sub} wrap-anywhere`}>{feature.text}</p>
          </div>
        </div>
        <div className={styles.google}>
          <div className="p-5 sm:p-6">
            <p className="flex items-baseline gap-2.5 text-sm text-[var(--muted-foreground)]"><span className={`${styles.figure} text-[2.75rem] text-[var(--foreground)]`}>{total}</span>connected account{total === 1 ? "" : "s"}</p>
            <div aria-hidden="true" className={styles.split}>
              {total === 0 && <i style={{ flexGrow: 1 }} />}
              {active > 0 && <i data-tone="accent" style={{ flexGrow: active }} />}
              {needsReconnect > 0 && <i data-tone="warning" style={{ flexGrow: needsReconnect }} />}
            </div>
            <p className={styles.key}>
              <span data-tone="accent"><b>{active}</b> working</span>
              <span data-tone="warning"><b>{needsReconnect}</b> need{needsReconnect === 1 ? "s" : ""} reconnecting, access revoked or expired</span>
            </p>
          </div>
          <div className={styles.cells}>
            <p className={`${styles.small} flex flex-col justify-center`}><span className={`${styles.figure} text-[var(--foreground)]`}>{google.syncingJobs}</span><span>Active jobs syncing shifts</span></p>
            <p className={`${styles.small} flex flex-col justify-center`}><span className={`${styles.figure} text-[var(--foreground)]`}>{google.accountsWithIssues}</span><span>Accounts with sync issues</span></p>
          </div>
        </div>
      </section>

      <section aria-labelledby="issues-title" className={styles.card}>
        <h2 id="issues-title" className={styles.title}>Sync issues by reason</h2>
        <p className={`${styles.sub} mt-1 max-w-3xl`}>Events that sync could not turn into shifts or update, for example because the shift would break a weekly limit, overlap another shift or run over 24 hours. Each account sees its own on its Calendar page, and every sync replaces the list.</p>
        {google.issues.length ? <ul className={styles.shares}>
          {google.issues.map((issue, index) => <li key={issue.reason} className={styles.share}>
            <b className="first-letter:uppercase wrap-anywhere">{issue.reason}</b>
            <span className={styles.figure}>{issue.count}</span>
            <span aria-hidden="true" className={styles.meter}><i data-tone="warning" style={{ width: `${issue.count / most * 100}%`, "--i": index } as CSSProperties} /></span>
            <span className={styles.small} style={{ gridColumn: "1 / -1" }}>Latest {display.stamp(issue.latest, timeZone, "MMM d, h:mm a")}</span>
          </li>)}
        </ul> : <p className="mt-5 rounded-xl bg-[var(--surface-subtle)] px-4 py-6 text-center text-sm text-[var(--muted-foreground)]">No sync issues right now.</p>}
      </section>
    </div>
  </div>;
}
