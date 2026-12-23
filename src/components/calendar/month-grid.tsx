import { useDisplay } from "@/components/display-provider";
import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { CalendarLink, calendarHref } from "@/components/calendar/calendar-link";
import { FitList } from "@/components/calendar/fit-list";
import { itemClass, itemStyle, shortTime } from "@/components/calendar/item-style";
import { ItemLink } from "@/components/calendar/shift-card";
import { SlotKeys } from "@/components/calendar/slot-keys";
import { itemsOnDay, type CalendarItem } from "@/lib/calendar-layout";
import { quickAddDayHref } from "@/lib/calendar-quick-add";
import { withReturn } from "@/lib/return-path";
import { cn } from "@/lib/utils";

const weekdayLabel = (day: string) => formatInTimeZone(`${day}T12:00:00.000Z`, "UTC", "EEE");

// An event's border comes out of its padding, so events and shifts are one height (FitList) and their text lines up.
// 24px in all, the smallest a pointer target may be.
const rowClass = { shift: "py-[4.5px]", event: "px-[5px] py-[3.5px]" };
// The amber ring goes inside the item here: outside, the cell cuts it off and it covers the items above and below.
// The thin card-coloured line keeps it readable on an amber job.
const clashClass = { shift: "ring-0 ring-offset-0 shadow-[inset_0_0_0_2px_var(--warning),inset_0_0_0_3px_var(--card)]", event: "ring-inset ring-offset-0" };

/**
 * Whole weeks around the month, stretched to the height the page gives it.
 * Each day lists as many items as its row holds (FitList), timed ones led by
 * their start, and "+N more" opens that day's week.
 *
 * The rest of a cell is an Add shift link for that day, under its contents:
 * the cell's own layer is `pointer-events-none`, so a click or tap on blank
 * space reaches the link and one on an item or the date still opens that. A
 * shift opens its card (ItemLink), and every form comes back to this month.
 * The day links are one tab stop (SlotKeys), on today or else the 1st.
 */
export function MonthGrid({ days, today, month, items, timeZone }: { days: string[]; today: string; month: string; items: CalendarItem[]; timeZone: string }) {
  const { is24, dayLabel } = useDisplay();
  const weeks = Math.ceil(days.length / 7);
  const stop = days.includes(today) ? today : `${month}-01`;
  return <SlotKeys className="grid h-full min-h-0 overflow-hidden rounded-2xl border bg-[var(--card)]" style={{ gridTemplateRows: `auto repeat(${weeks}, minmax(0, 1fr))` }}>
    <div className="grid grid-cols-7 border-b">{days.slice(0, 7).map((day, index) => <p key={day} className={cn("py-2 text-center text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--muted-foreground)]", index > 0 && "border-l")}>{weekdayLabel(day)}</p>)}</div>
    {Array.from({ length: weeks }, (_, week) => <div key={week} className={cn("grid min-h-0 grid-cols-7", week < weeks - 1 && "border-b")}>
      {days.slice(week * 7, week * 7 + 7).map((day, index) => {
        const dayItems = itemsOnDay(items, day, timeZone);
        const inMonth = day.slice(0, 7) === month;
        const isToday = day === today;
        const addHref = quickAddDayHref(day);
        // A neighbouring month's day would bring that month back instead.
        const from = calendarHref({ view: "month", date: inMonth ? day : `${month}-01` });
        return <div key={day} className={cn("relative flex min-h-0 min-w-0 flex-col overflow-hidden px-1 pb-1 pt-1", index > 0 && "border-l", !inMonth && "bg-[var(--surface-subtle)]")}>
          {addHref && <Link href={withReturn(addHref, from)} prefetch={false} data-slot data-col={index} data-row={week} tabIndex={day === stop ? 0 : -1} aria-label={`Add shift on ${dayLabel(day, "EEEE, MMMM d")}`} className="group absolute inset-0 flex items-end justify-end p-1.5 transition-colors hover:bg-[color-mix(in_srgb,var(--foreground)_4%,transparent)] focus-visible:z-20 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--primary)]">
            <span aria-hidden="true" className="rounded-md bg-[var(--card)] px-1.5 text-[11px] font-semibold leading-5 text-[var(--primary)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">+ Add</span>
          </Link>}
          <div className="pointer-events-none relative flex min-h-0 flex-1 flex-col [&_a]:pointer-events-auto [&_[title]]:pointer-events-auto">
          <CalendarLink view="week" date={day} aria-label={`${dayLabel(day, "EEEE, MMMM d")}${isToday ? ", today" : ""}, open week`} className={cn("mx-auto grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums transition-colors", isToday ? "bg-[var(--primary)] text-[var(--primary-foreground)]" : inMonth ? "hover:bg-[var(--surface-subtle)]" : "text-[var(--muted-foreground)] hover:bg-[var(--card)]")}>{Number(day.slice(8))}</CalendarLink>
          <FitList more={{ view: "week", date: day }}>
            {dayItems.map((item) => {
              const text = <span className="block truncate">{item.importJob ? "+ " : ""}{!item.allDay && <span className="font-normal">{shortTime(item.startsAt, timeZone, is24)} </span>}{item.title}</span>;
              const className = cn(itemClass(item), rowClass[item.kind], item.overlap && clashClass[item.kind]);
              return item.href || item.importHref
                ? <ItemLink key={item.key} item={item} from={from} title={item.importJob ? `Add as a ${item.importJob} shift` : item.title} className={cn(className, "transition-[filter] hover:brightness-[1.04]")} style={itemStyle(item)}>{text}</ItemLink>
                : <span key={item.key} title={item.title} className={className} style={itemStyle(item)}>{text}</span>;
            })}
          </FitList>
          </div>
        </div>;
      })}
    </div>)}
  </SlotKeys>;
}
