import Link from "next/link";
import { Download, ScrollText } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { PremiumSelect } from "@/components/ui/premium-select";
import { AuditDays } from "@/components/admin/audit-list";
import { Pager } from "@/components/admin/pager";
import { AUDIT_ACTIONS, AUDIT_PAGE_SIZE, AUDIT_WINDOW_DAYS, auditHref, type AuditFilters } from "@/lib/admin-audit";
import type { AuditRow } from "@/lib/admin-audit-server";
import type { Display } from "@/lib/display-preferences";
import styles from "./admin.module.css";

const DAY_LABELS: Record<number, string> = { 1: "Last 24 hours", 7: "Last 7 days", 30: "Last 30 days" };

/**
 * The audit log: filters in the URL (a GET form, so a filtered view can be
 * shared), pages of 50 under the day each event happened on, and a CSV
 * download of exactly what is filtered. The download is a POST so a link or a
 * prefetch cannot trigger it, and it writes its own audit row.
 */
export function AuditView({ rows, total, filters, admins, timeZone, display, now }: { rows: AuditRow[]; total: number; filters: AuditFilters; admins: { id: string; email: string }[]; timeZone: string; display: Display; now: Date }) {
  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const from = total ? (filters.page - 1) * AUDIT_PAGE_SIZE + 1 : 0;
  const to = Math.min(total, filters.page * AUDIT_PAGE_SIZE);
  const filtered = Boolean(filters.action || filters.actor || filters.target || filters.days !== AUDIT_WINDOW_DAYS);

  return <div className={styles.page}>
    <PageHeader
      title="Audit log"
      description={`Every admin action on an account, kept for ${AUDIT_WINDOW_DAYS} days and then deleted by the daily cleanup. A downloaded CSV includes account emails and is outside that cleanup, so delete it when you are done.`}
      actions={<form method="post" action="/admin/audit/export">
        {filters.action && <input type="hidden" name="action" value={filters.action} />}
        {filters.actor && <input type="hidden" name="actor" value={filters.actor} />}
        {filters.target && <input type="hidden" name="target" value={filters.target} />}
        <input type="hidden" name="days" value={filters.days} />
        <Button type="submit" variant="outline" disabled={!total}><Download className="size-4" aria-hidden="true" />Download CSV</Button>
      </form>}
    />

    <form action="/admin/audit" className={`${styles.card} mb-5 grid gap-x-3 gap-y-4 sm:grid-cols-2 xl:grid-cols-[repeat(4,minmax(0,1fr))_auto] xl:items-end`}>
      <div className="field-label">
        <span id="audit-action">Action</span>
        <PremiumSelect name="action" labelledBy="audit-action" defaultValue={filters.action} options={[{ value: "", label: "Any action" }, ...Object.entries(AUDIT_ACTIONS).map(([value, label]) => ({ value, label }))]} />
      </div>
      <div className="field-label">
        <span id="audit-actor">Admin</span>
        <PremiumSelect name="actor" labelledBy="audit-actor" defaultValue={filters.actor} options={[{ value: "", label: "Any admin" }, ...admins.map((admin) => ({ value: admin.id, label: admin.email }))]} />
      </div>
      <label className="field-label">
        <span>Account email</span>
        <input name="target" type="search" defaultValue={filters.target} maxLength={100} placeholder="Any account" className="field-control font-normal" />
      </label>
      <div className="field-label">
        <span id="audit-days">When</span>
        <PremiumSelect name="days" labelledBy="audit-days" defaultValue={String(filters.days)} options={Object.entries(DAY_LABELS).map(([value, label]) => ({ value, label }))} />
      </div>
      <div className="flex gap-2 sm:col-span-2 xl:col-span-1">
        <Button type="submit" className="flex-1">Apply</Button>
        {filtered && <Link href="/admin/audit" className={buttonVariants({ variant: "outline" })}>Clear</Link>}
      </div>
    </form>

    {rows.length ? <AuditDays rows={rows} timeZone={timeZone} display={display} now={now} />
      : <div className={`${styles.card} ${styles.empty} mb-5`}><span aria-hidden="true" className={styles.icon}><ScrollText /></span>{filtered ? "No events match these filters." : "No admin activity recorded in the last 30 days."}</div>}

    <Pager
      position={total ? `${from}–${to} of ${total}` : "No events"}
      back={filters.page > 1 ? { href: auditHref(filters, { page: filters.page - 1 }), label: "Newer" } : null}
      onward={filters.page < pages ? { href: auditHref(filters, { page: filters.page + 1 }), label: "Older" } : null}
    />
  </div>;
}
