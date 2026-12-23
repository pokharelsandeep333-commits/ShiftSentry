"use client";

import { Children, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CalendarLink, type CalendarTarget } from "@/components/calendar/calendar-link";
import { itemsThatFit, type CellRoom } from "@/lib/calendar-layout";

/**
 * A month cell's items, as many as its height holds, then "+N more". Row height
 * follows the window (the month grid fills the screen), so the count cannot be
 * fixed on the server. Items are one line each, all the same height, so the
 * first one measures them all.
 *
 * What is kept is the measurement, not the count: a cell often starts empty and
 * gets its shifts or Google events later, and the count has to follow them.
 * Until an item has been measured every item is drawn and the cell clips them.
 * The layout effect measures before the browser paints, so nobody sees that.
 */
export function FitList({ children, more }: { children: ReactNode; more: CalendarTarget }) {
  const items = Children.toArray(children);
  const total = items.length;
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<CellRoom | null>(null);
  const fit = itemsThatFit(total, room);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => {
      const height = element.clientHeight;
      const measured = element.querySelector<HTMLElement>("[data-fit-item]")?.offsetHeight;
      // Nothing has a height while the grid is hidden (below `lg`).
      if (!height) return;
      setRoom((current) => {
        // Remembered, because a cell short enough to show no item has none to measure.
        const item = measured || current?.item;
        if (!item || (current?.height === height && current.item === item)) return current;
        return { height, item };
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [total]);

  return <div ref={box} className="mt-0.5 min-h-0 flex-1 space-y-0.5 overflow-hidden">
    {items.slice(0, fit).map((item, index) => <div key={index} data-fit-item>{item}</div>)}
    {fit < total && <CalendarLink {...more} className="block truncate rounded-md px-1.5 text-[11px] font-semibold leading-4 text-[var(--muted-foreground)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]">+{total - fit} more</CalendarLink>}
  </div>;
}
