import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Search, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { ADMIN_INTROS } from "@/components/admin/intros";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PickLink } from "@/components/ui/intent-link";
import { Pager } from "@/components/admin/pager";
import { USERS_PAGE_SIZE, usersHref, type UserFilters } from "@/lib/admin-users";
import type { Display } from "@/lib/display-preferences";
import { accountInitials } from "@/lib/initials";
import styles from "./admin.module.css";

export type UserListRow = { id: string; email: string; displayName: string | null; role: "USER" | "ADMIN"; disabledAt: Date | null; deletionPendingAt: Date | null; createdAt: Date };

const STATUS_LABELS: Record<UserFilters["status"], string> = { all: "All", active: "Active", disabled: "Disabled", pending: "Deletion pending" };
const ROLE_LABELS: Record<UserFilters["role"], string> = { all: "Any role", admin: "Admins", user: "Users" };

function Filter({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return <PickLink href={href} aria-current={active ? "true" : undefined}>{children}</PickLink>;
}

/**
 * The users list: search, status and role filters, and pages of 25, newest
 * first under the month each account joined in. `/admin/users` loads the rows.
 */
export function UsersView({ users, total, filters, timeZone, display }: { users: UserListRow[]; total: number; filters: UserFilters; timeZone: string; display: Display }) {
  const pages = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE));
  const from = total ? (filters.page - 1) * USERS_PAGE_SIZE + 1 : 0;
  const to = Math.min(total, filters.page * USERS_PAGE_SIZE);
  const months: { key: string; users: UserListRow[] }[] = [];
  for (const user of users) {
    const key = display.stamp(user.createdAt, timeZone, "yyyy-MM");
    if (months.at(-1)?.key !== key) months.push({ key, users: [] });
    months[months.length - 1].users.push(user);
  }

  return <div className={styles.page}>
    <PageHeader {...ADMIN_INTROS.users} />

    <section aria-label="Find an account" className={`${styles.card} mb-5`}>
      {/* A plain GET form: the filters live in the URL, so a filtered list can be bookmarked or shared between admins. */}
      <form action="/admin/users" className="flex gap-2">
        {filters.status !== "all" && <input type="hidden" name="status" value={filters.status} />}
        {filters.role !== "all" && <input type="hidden" name="role" value={filters.role} />}
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Search by email or name</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--muted-foreground)]" aria-hidden="true" />
          <input name="q" type="search" defaultValue={filters.q} maxLength={100} placeholder="Search by email or name" className="field-control !pl-10" />
        </label>
        <Button type="submit" variant="outline">Search</Button>
      </form>
      <div className={styles.filters}>
        <div role="group" aria-label="Status" data-picks className={styles.switch}>{(Object.keys(STATUS_LABELS) as UserFilters["status"][]).map((status) => <Filter key={status} href={usersHref(filters, { status })} active={filters.status === status}>{STATUS_LABELS[status]}</Filter>)}</div>
        <div role="group" aria-label="Role" data-picks className={styles.switch}>{(Object.keys(ROLE_LABELS) as UserFilters["role"][]).map((role) => <Filter key={role} href={usersHref(filters, { role })} active={filters.role === role}>{ROLE_LABELS[role]}</Filter>)}</div>
      </div>
    </section>

    <div data-waits>{users.length ? months.map((month) => {
      const name = display.stamp(month.users[0].createdAt, timeZone, "MMMM");
      const year = month.key.slice(0, 4);
      return <section key={month.key} aria-label={`Joined in ${name} ${year}`} className={styles.group}>
        <div className={styles.groupHead}><h2>{name}</h2><p className={styles.small}>Joined in {year}</p></div>
        <ul className={styles.rows}>
          {month.users.map((user) => <li key={user.id}>
            <Link href={`/admin/users/${user.id}`} className={styles.person}>
              <span aria-hidden="true" data-tone={user.deletionPendingAt ? "warning" : user.disabledAt ? "danger" : undefined} className={styles.initials}>{accountInitials(user.displayName, user.email)}</span>
              <span className="min-w-0">
                <span className="block truncate text-[0.9375rem] font-semibold">{user.displayName || user.email}</span>
                <span className="block truncate text-sm text-[var(--muted-foreground)]">{user.displayName ? user.email : "No name set"}</span>
              </span>
              <span className="flex flex-wrap justify-end gap-1">
                {user.role === "ADMIN" && <Badge>Admin</Badge>}
                {user.deletionPendingAt ? <Badge variant="warning">Deletion pending</Badge> : user.disabledAt ? <Badge variant="danger">Disabled</Badge> : null}
              </span>
              <time dateTime={user.createdAt.toISOString()}><span className="sr-only">Joined </span>{display.stamp(user.createdAt, timeZone, "MMM d")}</time>
              <ChevronRight className={`${styles.go} size-4`} aria-hidden="true" />
            </Link>
          </li>)}
        </ul>
      </section>;
    }) : <div className={`${styles.card} ${styles.empty} mb-5`}><span aria-hidden="true" className={styles.icon}><UsersRound /></span>No accounts match.</div>}</div>

    <Pager
      position={total ? `${from}–${to} of ${total}` : "0 accounts"}
      back={filters.page > 1 ? { href: usersHref(filters, { page: filters.page - 1 }), label: "Previous" } : null}
      onward={filters.page < pages ? { href: usersHref(filters, { page: filters.page + 1 }), label: "Next" } : null}
    />
  </div>;
}
