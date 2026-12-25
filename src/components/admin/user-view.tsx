import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AccountActions } from "@/components/admin/account-actions";
import { AuditRows } from "@/components/admin/audit-list";
import { DeleteAccount } from "@/components/admin/delete-account";
import { SupportNotes } from "@/components/admin/support-notes";
import type { AuditRow } from "@/lib/admin-audit-server";
import type { Display } from "@/lib/display-preferences";
import { accountInitials } from "@/lib/initials";
import styles from "./admin.module.css";

export type AdminUserDetail = {
  id: string;
  email: string;
  displayName: string | null;
  role: "USER" | "ADMIN";
  disabledAt: Date | null;
  deletionPendingAt: Date | null;
  createdAt: Date;
  /** From Auth; null when the Auth lookup failed, so the page still renders. */
  lastSignInAt: Date | null;
  providers: string[] | null;
  acceptedVersion: string | null;
  currentVersion: string;
  google: "active" | "needs_reconnect" | null;
  counts: { jobs: number; shifts: number; weekNotes: number; rooms: number | null };
};

const PROVIDER_LABELS: Record<string, string> = { email: "Email and password", google: "Google", github: "GitHub" };

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

function Count({ label, value }: { label: string; value: number | null }) {
  return <p className={styles.small}><span className={`${styles.figure} text-[var(--foreground)]`}>{value ?? "–"}</span>{label}</p>;
}

function Section({ title, children, danger }: { title: string; children: ReactNode; danger?: boolean }) {
  return <section aria-label={title} className={`${styles.card} ${danger ? styles.dangerCard : ""}`}>
    <h2 className={`${styles.title} ${danger ? "text-[var(--danger-ink)]" : ""}`}>{title}</h2>
    {children}
  </section>;
}

/**
 * One account, as support sees it: facts about the account and counts of what
 * it holds, never the contents. No job names, shift times, notes or earnings:
 * support rarely needs them, and the Privacy Policy promises admins only
 * "account details and work summaries".
 *
 * The header wears the color of the account's state, and the record hangs from
 * it and stays in view beside the actions, as the pay stub does on a job's page.
 */
export function AdminUserView({ user, audit, notes, timeZone, isSelf, display, now }: { user: AdminUserDetail; audit: AuditRow[]; notes: { id: string; body: string; author: string | null; createdAt: Date }[]; timeZone: string; isSelf: boolean; display: Display; now: Date }) {
  const when = (date: Date) => display.stamp(date, timeZone, "MMM d, yyyy, h:mm a");
  const state = user.deletionPendingAt ? { tone: "warning", label: "Deletion pending" } as const : user.disabledAt ? { tone: "danger", label: "Disabled" } as const : { tone: "accent", label: "Active" } as const;

  return <div className={styles.page}>
    <Link href="/admin/users" className="-ml-2 mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-[var(--muted-foreground)] outline-none transition-colors hover:text-[var(--foreground)] focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:min-h-9"><ArrowLeft className="size-4" aria-hidden="true" />Users</Link>

    <header data-tone={state.tone} className={styles.banner}>
      <div className={styles.who}>
        <span aria-hidden="true" className={styles.face}>{accountInitials(user.displayName, user.email)}</span>
        <div className="min-w-0">
          <h1>{user.displayName || user.email}</h1>
          {user.displayName && <p>{user.email}</p>}
        </div>
      </div>
    </header>

    <div className={styles.account}>
      <aside aria-label="Account" className={styles.side}>
        <div data-tone={state.tone} className={styles.record}><div className={styles.paper}>
          <dl>
            <Fact label="Status"><Badge variant={state.tone === "accent" ? "success" : state.tone}>{state.label}</Badge></Fact>
            <Fact label="Role">{user.role === "ADMIN" ? <Badge>Admin</Badge> : "User"}</Fact>
            <Fact label="Joined">{when(user.createdAt)}</Fact>
            <Fact label="Last sign-in">{user.lastSignInAt ? when(user.lastSignInAt) : user.providers ? "Never" : "Unavailable"}</Fact>
            <Fact label="Signs in with">{user.providers ? user.providers.map((provider) => PROVIDER_LABELS[provider] ?? provider).join(", ") || "Unknown" : "Unavailable"}</Fact>
            <Fact label="Terms accepted">{user.acceptedVersion ? <>{user.acceptedVersion}{user.acceptedVersion !== user.currentVersion && <span className="ml-1.5 text-xs text-[var(--warning-ink)]">(not current)</span>}</> : "Not yet"}</Fact>
            <Fact label="Google Calendar">{user.google === "active" ? "Connected" : user.google === "needs_reconnect" ? <span className="text-[var(--warning-ink)]">Needs reconnecting</span> : "Not connected"}</Fact>
            {user.disabledAt && <Fact label="Disabled since">{when(user.disabledAt)}</Fact>}
            {user.deletionPendingAt && <Fact label="Deletion requested">{when(user.deletionPendingAt)}</Fact>}
          </dl>
          <div>
            <div className={styles.counts}>
              <Count label="Jobs" value={user.counts.jobs} />
              <Count label="Shifts" value={user.counts.shifts} />
              <Count label="Week notes" value={user.counts.weekNotes} />
              <Count label="Game rooms" value={user.counts.rooms} />
            </div>
            <p className="text-xs leading-5 text-[var(--muted-foreground)]">Counts only. What the jobs, shifts and notes say stays with the account holder.</p>
          </div>
        </div></div>
      </aside>

      <div className={styles.stack}>
        <Section title="Actions">
          {user.deletionPendingAt
            ? <p className={`${styles.sub} mt-2`}>This account is being deleted and is locked until that finishes. Don&apos;t unlock it. If it is stuck, finish the deletion below.</p>
            : <AccountActions userId={user.id} email={user.email} disabled={Boolean(user.disabledAt)} isSelf={isSelf} canResetPassword={user.providers === null || user.providers.includes("email")} />}
        </Section>

        <Section title="Support notes">
          <SupportNotes userId={user.id} notes={notes.map((note) => ({ id: note.id, body: note.body, author: note.author, createdAt: when(note.createdAt) }))} />
        </Section>

        <Section title="Admin activity on this account">
          {audit.length ? <AuditRows rows={audit} timeZone={timeZone} display={display} now={now} about className={styles.plain} /> : <p className={`${styles.sub} mt-2`}>No admin actions on this account in the last 30 days.</p>}
        </Section>

        {/* Not for yourself (Account and privacy is where you delete your own)
            and not for another admin, whose access comes from the allowlist. */}
        {!isSelf && user.role !== "ADMIN" && <Section danger title={user.deletionPendingAt ? "Finish deletion" : "Delete account"}>
          <DeleteAccount userId={user.id} email={user.email} finishing={Boolean(user.deletionPendingAt)} />
        </Section>}
      </div>
    </div>
  </div>;
}
