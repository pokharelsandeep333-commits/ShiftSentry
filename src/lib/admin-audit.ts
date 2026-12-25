/**
 * How audit events read in the admin area and in its CSV download. The action
 * codes are the stored values (`audit_events.action`); everything here is
 * presentation, so an unknown code from an older or newer build still shows,
 * as itself.
 */
export const AUDIT_ACTIONS: Record<string, string> = {
  "account.disabled": "Account disabled",
  "account.enabled": "Account enabled",
  "account.password_reset_requested": "Password reset sent",
  "account.sessions_revoked": "Signed out everywhere",
  "account.note_added": "Support note added",
  "account.note_deleted": "Support note deleted",
  "account.deleted_by_admin": "Account deleted",
  "game.room_ended": "Game room ended",
  "game.player_removed": "Player removed from game",
  "game.name_reset": "Game name reset",
  "announcement.posted": "Announcement posted",
  "announcement.cleared": "Announcement cleared",
  "public_design.current": "Previous public design chosen",
  "public_design.new": "New public design chosen",
  "audit.exported": "Audit log downloaded",
};

/** Days the retention job keeps audit rows (`AUDIT_RETENTION_DAYS`); the log can show no further back. */
export const AUDIT_WINDOW_DAYS = 30 as const;

export function auditActionLabel(action: string) {
  return AUDIT_ACTIONS[action] ?? action;
}

/** The CSV helpers moved to `csv.ts` so the timesheet export shares them. */
export { csvCell, csvRow } from "@/lib/csv";

export const AUDIT_PAGE_SIZE = 50;
export const AUDIT_DAY_OPTIONS = [1, 7, 30] as const;

export type AuditFilters = { action: string; actor: string; target: string; days: (typeof AUDIT_DAY_OPTIONS)[number]; page: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function firstValue(value: FormDataEntryValue | string | string[] | null | undefined) {
  if (Array.isArray(value)) return value[0] ?? "";
  return typeof value === "string" ? value : "";
}

/**
 * The audit log's filters, from the URL or from the download form's fields.
 * `action` must be a known code, `actor` a uuid, `days` one of the offered
 * windows (never past the 30 days kept); anything else means "no filter".
 */
export function readAuditFilters(get: (name: string) => FormDataEntryValue | string | string[] | null | undefined): AuditFilters {
  const action = firstValue(get("action"));
  const actor = firstValue(get("actor"));
  const days = Number(firstValue(get("days")));
  const page = Number.parseInt(firstValue(get("page")), 10);
  return {
    // hasOwn, not `in`: `"toString" in AUDIT_ACTIONS` is true through the prototype.
    action: Object.hasOwn(AUDIT_ACTIONS, action) ? action : "",
    actor: UUID.test(actor) ? actor.toLowerCase() : "",
    target: firstValue(get("target")).trim().slice(0, 100),
    days: (AUDIT_DAY_OPTIONS as readonly number[]).includes(days) ? days as AuditFilters["days"] : AUDIT_WINDOW_DAYS,
    page: Number.isFinite(page) && page >= 1 ? Math.min(page, 10_000) : 1,
  };
}

/** The log URL with some filters changed; defaults are left out. A filter change goes back to page 1. */
export function auditHref(filters: AuditFilters, change: Partial<AuditFilters>) {
  const next = { ...filters, page: 1, ...change };
  const params = new URLSearchParams();
  if (next.action) params.set("action", next.action);
  if (next.actor) params.set("actor", next.actor);
  if (next.target) params.set("target", next.target);
  if (next.days !== AUDIT_WINDOW_DAYS) params.set("days", String(next.days));
  if (next.page > 1) params.set("page", String(next.page));
  const query = params.toString();
  return query ? `/admin/audit?${query}` : "/admin/audit";
}
