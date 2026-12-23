import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { ItemLink } from "@/components/calendar/shift-card";
import { useDisplay } from "@/components/display-provider";
import { buttonVariants } from "@/components/ui/button";
import type { CalendarItem } from "@/lib/calendar-layout";
import { quickAddDayHref } from "@/lib/calendar-quick-add";
import { withReturn } from "@/lib/return-path";
import { cn } from "@/lib/utils";

const rowClass = "flex min-h-14 items-start gap-3 px-3.5 py-3";

/** `from`: the calendar as it is on screen, which every form opened here comes back to. */
export function AgendaList({ days, today, itemsByDay, timeZone, from, rangePending, googlePending }: {
  days: string[];
  today: string;
  itemsByDay: Map<string, CalendarItem[]>;
  timeZone: string;
  from: string;
  rangePending: boolean;
  googlePending: boolean;
}) {
  const { dayLabel, stamp } = useDisplay();
  const time = (iso: string, day: string) => stamp(iso, timeZone, stamp(iso, timeZone, "yyyy-MM-dd") === day ? "h:mm a" : "MMM d, h:mm a");
  return <div className="space-y-4">
    {days.map((day) => {
      const dayItems = itemsByDay.get(day) ?? [];
      const date = dayLabel(day, "EEEE, MMM d");
      return <section key={day}>
        <div className="mb-2 flex min-h-11 flex-wrap items-center justify-between gap-x-2">
          <h2 className={cn("min-w-0 flex-1 font-display text-lg font-semibold leading-tight", day === today && "text-[var(--primary)]")}>{day === today && <span className="sr-only">Today, </span>}{date}</h2>
          <Link href={withReturn(quickAddDayHref(day) ?? "/shifts/new", from)} prefetch={false} aria-label={`Add shift on ${date}`}
            className={buttonVariants({ variant: "outline", className: "shrink-0 gap-1.5 rounded-full px-3 text-[var(--primary)] shadow-none" })}><Plus aria-hidden="true" className="size-4" />Add shift</Link>
        </div>
        {dayItems.length ? <ul className="divide-y rounded-2xl border bg-[var(--card)]">
          {dayItems.map((item) => {
            const opens = Boolean(item.href ?? item.importHref);
            const body = <>
              <span aria-hidden="true" className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", item.kind === "event" && "border-2")} style={item.kind === "shift" ? { backgroundColor: item.color } : { borderColor: item.color }} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold leading-snug wrap-anywhere">{item.title}</span>
                <span className="mt-0.5 block text-sm text-[var(--muted-foreground)]">{item.allDay ? "All day" : `${time(item.startsAt, day)} to ${time(item.endsAt, day)}`}</span>
                <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted-foreground)]">
                  <span>{item.kind === "event" ? "Google Calendar" : item.alsoInGoogle ? "Shift · In Google Calendar" : "Shift"}</span>
                  {item.overlap && <span className="rounded-md bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] px-1.5 py-0.5 font-semibold text-[color-mix(in_srgb,var(--warning)_62%,var(--foreground))]">Overlap</span>}
                </span>
                {item.importJob && <span className="mt-1 block text-sm font-semibold text-[var(--primary)] wrap-anywhere">Add as {item.importJob} shift</span>}
              </span>
              {opens && <ChevronRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-[var(--muted-foreground)]" />}
            </>;
            return <li key={item.key} className="first:rounded-t-2xl last:rounded-b-2xl">
              {opens ? <ItemLink item={item} from={from} className={cn(rowClass, "rounded-[inherit] hover:bg-[var(--surface-subtle)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--primary)]")}>{body}</ItemLink>
                : <div className={rowClass}>{body}</div>}
            </li>;
          })}
        </ul> : <p className="rounded-2xl border bg-[var(--card)] px-4 py-4 text-sm text-[var(--muted-foreground)]">{rangePending ? "Loading schedule…" : googlePending ? "Checking for Google Calendar events…" : "Nothing scheduled on this day."}</p>}
      </section>;
    })}
  </div>;
}
