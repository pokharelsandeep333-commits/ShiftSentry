"use client";

import { createContext, useContext, type ComponentProps, type MouseEvent } from "react";
import Link from "next/link";
import type { CalendarView } from "@/lib/calendar-range";

export type CalendarTarget = { view: CalendarView; date: string };
export const calendarHref = (target: CalendarTarget) => `/calendar?view=${target.view}&date=${target.date}`;

/** Set by `CalendarBoard`: moves the page to a range at once and lets the server catch up. */
const CalendarNavigate = createContext<((target: CalendarTarget) => void) | null>(null);
export const CalendarNavigateProvider = CalendarNavigate.Provider;

/**
 * A link to another range of the calendar. Inside `CalendarBoard` a plain
 * click draws the new range straight away (title, grid and whatever shifts are
 * already known) instead of waiting for the server; outside it, or with a
 * modifier key or a middle click, it is an ordinary link. The href is always
 * real, so a new tab, a copied link and no-JS all still work.
 *
 * `dateOnClick` is for Today: the date is worked out when the link is pressed,
 * because the page may have been open since yesterday.
 */
export function CalendarLink({ view, date, dateOnClick, onClick, ...props }: Omit<ComponentProps<typeof Link>, "href"> & CalendarTarget & { dateOnClick?: () => string }) {
  const navigate = useContext(CalendarNavigate);
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (!navigate || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate({ view, date: dateOnClick?.() ?? date });
  }
  return <Link {...props} href={calendarHref({ view, date })} prefetch={false} onClick={handleClick} />;
}
