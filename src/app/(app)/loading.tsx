"use client";

import { ViewTransition } from "react";
import { usePathname } from "next/navigation";
import { AdminSkeleton, CalendarSkeleton, DashboardSkeleton, GameSkeleton, GenericSkeleton, PayPeriodsSkeleton } from "@/components/route-skeletons";

const section = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/**
 * The one loading boundary above every signed-in page, drawn in the shape of
 * the page being opened (route-skeletons.tsx). A client component so it can
 * read the destination's path: the fallback renders in the navigation's new
 * tree, so `usePathname()` already names where the click is going.
 *
 * It sits above the page segment, keyed by the top-level folder rather than
 * the full URL, which is why a change of search params alone (the calendar's
 * `?date=`, the pay periods' `?job=`) never shows it.
 */
export default function Loading() {
  const pathname = usePathname();
  const label = section(pathname, "/calendar") ? "Loading calendar" : section(pathname, "/pay-periods") ? "Loading pay periods" : section(pathname, "/game") ? "Loading game" : section(pathname, "/admin") ? "Loading admin" : pathname === "/" ? "Loading overview" : "Loading";
  const body = pathname === "/" ? <DashboardSkeleton />
    : section(pathname, "/calendar") ? <CalendarSkeleton />
    : section(pathname, "/pay-periods") ? <PayPeriodsSkeleton />
    : section(pathname, "/game") ? <GameSkeleton />
    : section(pathname, "/admin") ? <AdminSkeleton />
    : <GenericSkeleton />;
  // The skeleton dissolves as the page arrives (`.skeleton-out`, globals.css).
  return <ViewTransition exit="skeleton-out" default="none"><div aria-busy="true" aria-live="polite">
    <span className="sr-only">{label}</span>
    {body}
  </div></ViewTransition>;
}
