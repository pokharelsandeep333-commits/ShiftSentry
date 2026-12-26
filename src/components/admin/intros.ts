import { AUDIT_WINDOW_DAYS } from "@/lib/admin-audit";

/**
 * The name and sentence at the top of each admin page, by its address. The
 * pages and their loading skeleton both read them here, so the skeleton keeps
 * exactly the room the page needs. The overview is named by the app's shell.
 */
export const ADMIN_INTROS = {
  overview: { description: "Totals across every account. Nothing on this page shows one person's data." },
  users: { title: "Users", description: "Find an account to see its status and act on it. Account pages show counts, not anyone's shifts." },
  games: { title: "Games", description: "Live Imposter rooms. Reset a name or remove a player who breaks the Terms' acceptable-use rules, or end a room. Every action is in the audit log." },
  design: { title: "Site design", description: "The landing page, sign-in, legal pages, guides, About and the account email pages change together. Visitors see your choice the next time they open one." },
  announcements: { title: "Announcements", description: "A short notice at the top of every signed-in page, for planned maintenance or a known problem. One at a time." },
  integrations: { title: "Integrations", description: "How connected services are doing across all accounts. Counts and reasons only: no event titles, job names or times." },
  audit: { title: "Audit log", description: `Every admin action on an account, kept for ${AUDIT_WINDOW_DAYS} days and then deleted by the daily cleanup. A downloaded CSV includes account emails and is outside that cleanup, so delete it when you are done.` },
  health: { title: "Health", description: "Checked from this server when the page loaded." },
} as const;

export type AdminSection = keyof typeof ADMIN_INTROS;
