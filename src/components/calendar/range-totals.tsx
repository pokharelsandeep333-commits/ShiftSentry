"use client";

import { useNow } from "@/components/calendar/use-today";
import { useDisplay } from "@/components/display-provider";
import type { CalendarShiftInput } from "@/lib/calendar-layout";
import type { CalendarRange } from "@/lib/calendar-range";
import { calendarTotals } from "@/lib/calendar-totals";
import { formatCents } from "@/lib/earnings";
import { cn } from "@/lib/utils";

/**
 * The hours and pay of the week or month on screen, beside its dates: earned
 * in green, still to come in gray, as on the Shifts page. It keeps time, so a
 * shift moves to earned when it starts. Nothing while the range is loading,
 * and nothing for a range without shifts.
 */
export function RangeTotals({ shifts, range, timeZone, serverNow, className }: { shifts: CalendarShiftInput[] | null; range: CalendarRange; timeZone: string; serverNow: number; className?: string }) {
  const { formatMinutes } = useDisplay();
  const now = useNow(serverNow);
  const totals = shifts && calendarTotals(shifts, range, timeZone, new Date(now));
  if (!totals) return null;
  return <p className={cn("flex-wrap items-baseline gap-x-2 text-sm leading-5 tabular-nums text-[var(--muted-foreground)]", className)}>
    <span className="sr-only">This {range.view}:</span>
    <span className="font-semibold text-[var(--foreground)]">{formatMinutes(totals.minutes)}</span>
    {totals.earned !== null && <span className="font-semibold text-[var(--success-ink)]">{formatCents(totals.earned)}<span className="sr-only"> earned</span></span>}
    {totals.planned !== null && <span className="whitespace-nowrap">{formatCents(totals.planned)} to come</span>}
  </p>;
}
