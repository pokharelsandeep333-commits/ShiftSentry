import { Check as Tick, Database, GitCommitHorizontal, KeyRound, ServerCog, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ADMIN_INTROS } from "@/components/admin/intros";
import { Badge } from "@/components/ui/badge";
import { CheckAgain } from "@/components/admin/check-again";
import type { Check, SystemHealth } from "@/lib/admin-health";
import styles from "./admin.module.css";

function uptime(seconds: number) {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  return days ? `${days}d ${hours}h` : hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function CheckCell({ icon: Icon, title, check }: { icon: LucideIcon; title: string; check: Check }) {
  return <li>
    <span aria-hidden="true" data-tone={check.ok ? "good" : "danger"} className={styles.icon}><Icon /></span>
    <span className="min-w-0 flex-1">
      <span className="block text-[0.9375rem] font-semibold">{title}<span className="sr-only">: {check.ok ? "Healthy" : "Problem"}</span></span>
      <span className={`${styles.small} block`}>{check.detail}</span>
    </span>
    {!check.ok ? <Badge variant="danger">Problem</Badge> : check.ms !== null && <span className={styles.figure}>{check.ms}<small>ms</small></span>}
  </li>;
}

/** Live checks from this server, measured when the page loads: the answer first, then each check. `/admin/health` runs them. */
export function HealthView({ health }: { health: SystemHealth }) {
  const app: Check = { ok: true, ms: null, detail: `Up ${uptime(health.uptimeSeconds)}` };
  const failing = [health.database, health.auth, health.retention].filter((check) => !check.ok).length;

  return <div className={styles.page}>
    <PageHeader {...ADMIN_INTROS.health} />
    <section aria-label="Checks" className={`${styles.card} ${styles.flush}`}>
      <div className={styles.verdict}>
        <span aria-hidden="true" data-tone={failing ? "danger" : "good"} className={styles.icon}>{failing ? <TriangleAlert /> : <Tick />}</span>
        <div className="min-w-0 flex-1 basis-56">
          <h2>{failing ? `${failing} check${failing === 1 ? " needs" : "s need"} a look` : "Everything is working"}</h2>
          <p className={`${styles.sub} mt-1`}>{failing ? "The failing check says what stopped answering." : "The app, the database, sign-in and the daily cleanup all passed."}</p>
        </div>
        <CheckAgain />
      </div>
      <ul className={styles.checks}>
        <CheckCell icon={ServerCog} title="App server" check={app} />
        <CheckCell icon={Database} title="Database" check={health.database} />
        <CheckCell icon={KeyRound} title="Supabase Auth" check={health.auth} />
        <CheckCell icon={Trash2} title="Audit log cleanup" check={health.retention} />
      </ul>
      <div className={styles.commit}>
        <span aria-hidden="true" className={styles.icon}><GitCommitHorizontal /></span>
        <p className="min-w-0 text-[0.9375rem] font-semibold">Running commit<span className="block break-all font-mono text-xs font-normal leading-5 text-[var(--muted-foreground)]">{health.commit ?? "Not set (local build)"}</span></p>
      </div>
    </section>
  </div>;
}
