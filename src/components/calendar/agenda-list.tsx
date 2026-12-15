import { useDisplay } from "@/components/display-provider";
import Link from "next/link";
import { Plus } from "lucide-react";
import { itemsOnDay, type CalendarItem } from "@/lib/calendar-layout";
import { quickAddDayHref } from "@/lib/calendar-quick-add";
import { cn } from "@/lib/utils";

/**
 * The phone layout: the same items as a day-by-day list; empty days are
 * skipped. Each day heading carries an Add link for that date (quick add, the
 * phone's version of tapping an empty slot), and an empty selected day gets
 * its own card with one.
 */
export function AgendaList({ days, today, anchor, items, timeZone }: { days: string[]; anchor: string; today: string; items: CalendarItem[]; timeZone: string }) {
  const { stamp } = useDisplay();
  const time = (iso: string) => stamp(iso, timeZone, "h:mm a");
  const withItems = days.map((day) => ({ day, dayItems: itemsOnDay(items, day, timeZone) })).filter(({ dayItems }) => dayItems.length > 0);
  const emptyDay = !withItems.some(({ day }) => day === anchor);
  return <div className="space-y-5">
    {emptyDay && <section className="rounded-2xl border bg-[var(--card)] p-4">
      <h2 className="font-display text-base font-semibold">{stamp(`${anchor}T12:00:00Z`, "UTC", "EEEE, MMM d")}</h2>
      <p className="mt-1 text-sm text-[var(--muted-foreground)]">{withItems.length ? "Nothing scheduled on this day." : "Nothing scheduled in this range."}</p>
      <Link href={quickAddDayHref(anchor) ?? "/shifts/new"} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]">Plan a shift on this date</Link>
    </section>}
    {withItems.map(({ day, dayItems }) => <section key={day}>
      <div className="flex items-center justify-between gap-3">
        <h2 className={cn("text-sm font-semibold", day === today && "text-[var(--primary)]")}>{day === today ? "Today · " : ""}{stamp(`${day}T12:00:00.000Z`, "UTC", "EEEE, MMM d")}</h2>
        <Link href={quickAddDayHref(day) ?? "/shifts/new"} aria-label={`Add shift on ${stamp(`${day}T12:00:00.000Z`, "UTC", "EEEE, MMMM d")}`} className="-my-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-semibold text-[var(--primary)] transition-colors hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--primary)]"><Plus aria-hidden="true" className="size-4" strokeWidth={2.5} />Add</Link>
      </div>
      <ul className="mt-2 space-y-2">
        {dayItems.map((item) => {
          const body = <>
            <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", item.kind === "event" && "ring-2 ring-inset ring-[var(--card)]")} style={{ backgroundColor: item.color }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{item.title}</span>
              <span className="block text-sm text-[var(--muted-foreground)]">{item.allDay ? "All day" : `${time(item.startsAt)} – ${time(item.endsAt)}`}{item.kind === "event" ? " · Google Calendar" : item.alsoInGoogle ? " · also in Google Calendar" : ""}</span>
              {item.importJob && <span className="mt-1 block text-sm font-semibold text-[var(--primary)]">+ Add as {item.importJob} shift</span>}
            </span>
            {item.overlap && <span className="shrink-0 rounded-lg bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] px-2 py-0.5 text-xs font-semibold text-[color-mix(in_srgb,var(--warning)_62%,var(--foreground))]">Overlap</span>}
          </>;
          const target = item.href ?? item.importHref;
          return <li key={item.key}>{target
            ? <Link href={target} className="flex items-start gap-3 rounded-2xl border bg-[var(--card)] p-3 transition-colors hover:bg-[var(--surface-subtle)]">{body}</Link>
            : <div className="flex items-start gap-3 rounded-2xl border bg-[var(--card)] p-3">{body}</div>}</li>;
        })}
      </ul>
    </section>)}
  </div>;
}
