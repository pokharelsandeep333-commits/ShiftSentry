import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AgendaList } from "@/components/calendar/agenda-list";
import { CalendarLink, calendarHref, type CalendarTarget } from "@/components/calendar/calendar-link";
import { SlotKeys } from "@/components/calendar/slot-keys";
import { useDisplay } from "@/components/display-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { itemsOnDay, type CalendarItem } from "@/lib/calendar-layout";
import { localToday, type CalendarRange } from "@/lib/calendar-range";
import { cn } from "@/lib/utils";

const rangeArrow = buttonVariants({ variant: "ghost", size: "icon", className: "size-11 rounded-xl" });

export function MobileCalendar({ range, items, timeZone, weekStartsOn, navigate, rangePending, googlePending }: {
  range: CalendarRange;
  items: CalendarItem[];
  timeZone: string;
  weekStartsOn: number;
  navigate: (target: CalendarTarget) => void;
  rangePending: boolean;
  googlePending: boolean;
}) {
  const { dayLabel, date_format } = useDisplay();
  const { anchor, days, month, today, view } = range;
  const itemsByDay = useMemo(() => new Map(days.map((day) => [day, itemsOnDay(items, day, timeZone)])), [days, items, timeZone]);
  const [fullAgendaAt, setFullAgendaAt] = useState<string | null>(null);
  const [focused, setFocused] = useState<{ anchor: string; date: string } | null>(null);
  const agendaKey = `${view}:${anchor}`;
  const fullAgenda = fullAgendaAt === agendaKey;
  const focusDay = focused?.anchor === agendaKey && days.includes(focused.date) ? focused.date : anchor;
  const agendaDays = fullAgenda
    ? days.filter((day) => (view === "week" || day.startsWith(month)) && (day === anchor || itemsByDay.get(day)?.length))
    : [anchor];
  const sameMonth = days[0].slice(0, 7) === days[6].slice(0, 7);
  const sameYear = days[0].slice(0, 4) === days[6].slice(0, 4);
  const label = view === "month" ? range.label
    : date_format === "named" ? `${dayLabel(days[0], sameYear ? "MMM d" : "MMM d, yyyy")} to ${dayLabel(days[6], sameMonth ? "d" : sameYear ? "MMM d" : "MMM d, yyyy")}`
    : `${dayLabel(days[0])} to ${dayLabel(days[6])}`;

  return <>
    <section aria-label={view === "week" ? "Week dates" : "Month dates"} className="rounded-2xl border bg-[var(--card)] max-[359px]:-mx-3">
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 px-2 pt-1.5">
        <CalendarLink view={view} date={range.prev} aria-label={`Previous ${view}`} className={rangeArrow}><ChevronLeft aria-hidden="true" className="size-5" /></CalendarLink>
        <DateField id="calendar-jump" value={anchor} today={today} weekStartsOn={weekStartsOn} min="1900-01-01" max="2200-12-31" rangeLabel={label} ariaLabel={`Jump to a date, ${label}`} onChange={(date) => navigate({ view, date })} />
        <CalendarLink view={view} date={range.next} aria-label={`Next ${view}`} className={rangeArrow}><ChevronRight aria-hidden="true" className="size-5" /></CalendarLink>
      </div>
      <div className="px-2 pb-2 max-[359px]:px-0">
        <div aria-hidden="true" className="grid grid-cols-7 pt-2 pb-1 text-center text-xs font-medium text-[var(--muted-foreground)]">
          {days.slice(0, 7).map((day) => <span key={day}>{dayLabel(day, "EEE")}</span>)}
        </div>
        <SlotKeys className="grid grid-cols-7" onSlotFocus={(slot) => setFocused({ anchor: agendaKey, date: slot.dataset.day! })}>
          {days.map((day, index) => {
            const selected = day === anchor;
            const isToday = day === today;
            const outside = view === "month" && !day.startsWith(month);
            const scheduled = itemsByDay.get(day) ?? [];
            const count = scheduled.length;
            return <CalendarLink key={day} view={view} date={day} data-day={day} data-slot data-col={index % 7} data-row={Math.floor(index / 7)}
              tabIndex={day === focusDay ? 0 : -1} aria-current={selected ? "date" : undefined}
              aria-label={`${dayLabel(day, "EEEE, MMMM d, yyyy")}${isToday ? ", today" : ""}, ${count ? `${count} scheduled` : rangePending || googlePending ? "schedule loading" : "nothing scheduled"}`}
              className={cn("group flex min-h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl py-1 transition-colors hover:bg-[var(--surface-subtle)] focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--primary)]", selected && "bg-[var(--primary-soft)] hover:bg-[var(--primary-soft)]")}>
              <span className={cn("grid size-7 place-items-center rounded-full text-sm font-semibold tabular-nums", selected ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : isToday ? "text-[var(--primary)] ring-1 ring-inset ring-[var(--primary)]" : outside && "text-[var(--muted-foreground)]")}>{Number(day.slice(8))}</span>
              <span aria-hidden="true" className="flex h-2 items-center gap-0.5">
                {scheduled.slice(0, 3).map((item) => <span key={item.key} className={cn("size-1.5 shrink-0 rounded-full", item.kind === "event" && "border")} style={item.kind === "shift" ? { backgroundColor: item.color } : { borderColor: item.color }} />)}
              </span>
            </CalendarLink>;
          })}
        </SlotKeys>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 border-t px-2 py-0.5">
        <CalendarLink view={view} date={today} dateOnClick={() => localToday(timeZone)} className={buttonVariants({ variant: "ghost", className: "px-3 text-[var(--primary)]" })}>Today</CalendarLink>
        <Button type="button" variant="ghost" aria-pressed={fullAgenda} aria-controls="mobile-calendar-agenda" className={cn("px-3", fullAgenda ? "bg-[var(--primary-soft)] text-[var(--primary-ink)]" : "text-[var(--muted-foreground)]")} onClick={() => setFullAgendaAt(fullAgenda ? null : agendaKey)}>Full {view} agenda</Button>
      </div>
    </section>
    <div id="mobile-calendar-agenda" aria-busy={rangePending || googlePending || undefined}>
      <AgendaList days={agendaDays} today={today} itemsByDay={itemsByDay} timeZone={timeZone} from={calendarHref({ view, date: anchor })} rangePending={rangePending} googlePending={googlePending} />
    </div>
  </>;
}
