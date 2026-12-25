"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, CalendarDays, Gamepad2, LayoutDashboard, Megaphone, Palette, ScrollText, Users } from "lucide-react";
import styles from "./admin.module.css";

const SECTIONS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/games", label: "Games", icon: Gamepad2 },
  { href: "/admin/integrations", label: "Integrations", icon: CalendarDays },
  { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
  { href: "/admin/design", label: "Site design", icon: Palette },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText },
  { href: "/admin/health", label: "Health", icon: Activity },
];

/**
 * The admin area's own menu, under the app's sidebar entry. A client component
 * only for the highlight: the admin layout is not re-rendered when you move
 * between its pages, so the active section has to come from the URL here. The
 * highlight is part of the active link, so it is right before any script runs;
 * a move plays it from where the last one was. The row scrolls sideways on a
 * phone rather than wrapping, and brings the section you are on into view.
 */
export function AdminNav() {
  const pathname = usePathname();
  const row = useRef<HTMLUListElement>(null);
  const last = useRef<{ x: number; width: number } | null>(null);
  const current = SECTIONS.find(({ href }) => (href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)))?.href;

  useLayoutEffect(() => {
    const link = row.current?.querySelector<HTMLElement>("[aria-current]");
    if (!link) return;
    const now = { x: link.offsetLeft, width: link.offsetWidth };
    const from = last.current;
    last.current = now;
    if (!from || from.x === now.x) return;
    link.querySelector("[data-lens]")?.animate([{ left: `${from.x - now.x}px`, width: `${from.width}px` }, { left: "0", width: `${now.width}px` }], { duration: 360, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
  }, [current]);

  useEffect(() => {
    const list = row.current;
    const link = list?.querySelector<HTMLElement>("[aria-current]");
    if (list && link) list.scrollLeft = link.offsetLeft - (list.clientWidth - link.offsetWidth) / 2;
  }, [current]);

  return <nav aria-label="Admin sections" className={styles.nav}>
    <ul ref={row} className={styles.sections}>
      {SECTIONS.map(({ href, label, icon: Icon }) => <li key={href}>
        <Link href={href} aria-current={current === href ? "page" : undefined} className={styles.section}>
          {current === href && <span data-lens="" aria-hidden="true" className={styles.lens} />}
          <Icon aria-hidden="true" />
          <span>{label}</span>
        </Link>
      </li>)}
    </ul>
  </nav>;
}
