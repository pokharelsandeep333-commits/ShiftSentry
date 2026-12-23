"use client";

import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { Copy, Pencil, X } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { useNow } from "@/components/calendar/use-today";
import { useDisplay } from "@/components/display-provider";
import { buttonVariants } from "@/components/ui/button";
import type { CalendarItem, CalendarShiftInput } from "@/lib/calendar-layout";
import { formatCents } from "@/lib/earnings";
import { withReturn } from "@/lib/return-path";
import { addWeeksToLocalDateTime } from "@/lib/shift-date-time";
import { paidMinutesWithin } from "@/lib/time";
import { unpaidBreakLabel } from "@/lib/unpaid-break";
import { cn } from "@/lib/utils";

/** Set by `ShiftCard`: shows an item's card beside the block that was pressed. */
const OpenCard = createContext<((key: string, block: HTMLElement) => void) | null>(null);

/**
 * A shift, or an event that can be added as one, wherever the calendar draws
 * it. The href is the shift form, which comes back to `from`. A plain click on
 * a shift shows its card instead, so looking at one never leaves the calendar;
 * a modified or middle click, and no JavaScript, still open the form.
 */
export function ItemLink({ item, from, onClick, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { item: CalendarItem; from: string }) {
  const openCard = useContext(OpenCard);
  const isShift = item.href !== null;
  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (!openCard || !isShift || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openCard(item.key, event.currentTarget);
  }
  return <Link {...props} href={withReturn(item.href ?? item.importHref ?? "/shifts/new", from)} prefetch={false} data-shift={isShift ? item.key : undefined} aria-haspopup={isShift ? "dialog" : undefined} onClick={handleClick} />;
}

/** The space kept between the card and its block, and between the card and the window's edge. */
const GAP = 10;
const MARGIN = 12;

/** Where the block's visible part starts: a long shift can begin above the hours scrolled into view. */
function visibleTop(block: HTMLElement) {
  let top = block.getBoundingClientRect().top;
  for (let node = block.parentElement; node && node !== document.body; node = node.parentElement) {
    if (getComputedStyle(node).overflowY !== "visible") top = Math.max(top, node.getBoundingClientRect().top);
  }
  return top;
}

/** Right of the block, else left of it, and always inside the window. Phones ignore this: there the card is a sheet (globals.css). */
function place(card: HTMLElement, block: HTMLElement) {
  const { left, right } = block.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = card;
  const after = right + GAP;
  const before = left - GAP - width;
  const x = after + width <= window.innerWidth - MARGIN ? after : before;
  card.style.setProperty("--card-x", `${Math.round(Math.max(MARGIN, x))}px`);
  card.style.setProperty("--card-y", `${Math.round(Math.max(MARGIN, Math.min(visibleTop(block), window.innerHeight - MARGIN - height)))}px`);
}

/**
 * The card a shift opens on the calendar: when, how long, what it pays, and
 * the way to change it or plan it again next week. A modal `<dialog>`, for its
 * focus trap, Escape and the return of focus to the block. Its backdrop is
 * clear on a computer, where a press on another shift shows that one straight
 * away; a press anywhere else only closes the card, never adding a shift in
 * the slot under it.
 */
export function ShiftCard({ shifts, items, rangeKey, from, timeZone, serverNow, children }: { shifts: CalendarShiftInput[]; items: CalendarItem[]; rangeKey: string; from: string; timeZone: string; serverNow: number; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // The last card stays drawn while it closes; a new object each time, so the same shift can be opened again.
  const [opened, setOpened] = useState<{ key: string; block: HTMLElement } | null>(null);
  const open = useCallback((key: string, block: HTMLElement) => setOpened({ key, block }), []);
  const shift = opened && shifts.find((entry) => `shift:${entry.id}` === opened.key);
  const alsoInGoogle = Boolean(opened && items.find((item) => item.key === opened.key)?.alsoInGoogle);

  useLayoutEffect(() => {
    const card = dialog.current;
    if (!card || !opened) return;
    if (!card.open) card.showModal();
    place(card, opened.block);
    const replace = () => { if (card.open) place(card, opened.block); };
    window.addEventListener("resize", replace);
    return () => window.removeEventListener("resize", replace);
  }, [opened]);

  // Another range, by the browser's Back: the block it pointed at is gone.
  useEffect(() => () => { dialog.current?.close(); }, [rangeKey]);

  const close = () => dialog.current?.close();
  function onPress(event: MouseEvent<HTMLDialogElement>) {
    if (event.target !== dialog.current) return;
    close();
    if (!window.matchMedia("(min-width: 64rem)").matches) return;
    const next = document.elementsFromPoint(event.clientX, event.clientY).map((element) => element.closest<HTMLElement>("[data-shift]")).find(Boolean);
    if (next) open(next.dataset.shift!, next);
  }

  return <OpenCard.Provider value={open}>
    {children}
    <dialog ref={dialog} aria-labelledby={titleId} onClick={onPress} className="shift-card dialog-pop rounded-2xl border bg-[var(--card)] p-0 text-[var(--foreground)] shadow-2xl shadow-black/20">
      {shift && <Details titleId={titleId} shift={shift} alsoInGoogle={alsoInGoogle} from={from} timeZone={timeZone} serverNow={serverNow} close={close} />}
    </dialog>
  </OpenCard.Provider>;
}

function Details({ titleId, shift, alsoInGoogle, from, timeZone, serverNow, close }: { titleId: string; shift: CalendarShiftInput; alsoInGoogle: boolean; from: string; timeZone: string; serverNow: number; close: () => void }) {
  const { stamp, formatMinutes } = useDisplay();
  const span = { startsAt: new Date(shift.startsAt), endsAt: new Date(shift.endsAt), unpaidBreakMinutes: shift.unpaidBreakMinutes };
  const planned = Date.parse(shift.startsAt) > useNow(serverNow);
  const overnight = stamp(shift.startsAt, timeZone, "yyyy-MM-dd") !== stamp(shift.endsAt, timeZone, "yyyy-MM-dd");
  const nextWeek = (iso: string) => addWeeksToLocalDateTime(formatInTimeZone(iso, timeZone, "yyyy-MM-dd'T'HH:mm"), 1);
  const again = new URLSearchParams({ jobId: shift.jobId ?? "", startsAt: nextWeek(shift.startsAt), endsAt: nextWeek(shift.endsAt), unpaidBreak: String(shift.unpaidBreakMinutes) });
  const button = "h-11 text-sm lg:h-9";

  return <div className="relative p-4">
    <div className="flex items-start gap-3 pr-9">
      <span aria-hidden="true" className="mt-1.5 size-3 shrink-0 rounded-full" style={{ backgroundColor: shift.color }} />
      <div className="min-w-0">
        <h2 id={titleId} className="font-display text-base font-semibold leading-6 wrap-anywhere">{shift.jobName}</h2>
        <p className="text-sm leading-5 tabular-nums text-[var(--muted-foreground)]">{stamp(shift.startsAt, timeZone, "EEE, MMM d")}<br />{stamp(shift.startsAt, timeZone, "h:mm a")} to {stamp(shift.endsAt, timeZone, "h:mm a")}{overnight && ` ${stamp(shift.endsAt, timeZone, "EEE")}`}</p>
        {alsoInGoogle && <p className="mt-1 text-xs text-[var(--muted-foreground)]">In Google Calendar</p>}
      </div>
    </div>
    <p className="mt-3 flex items-baseline justify-between gap-3 border-t pt-3 tabular-nums">
      <span className="text-sm text-[var(--muted-foreground)]">{formatMinutes(paidMinutesWithin(span, span.startsAt, span.endsAt))}{planned && ", planned"}{shift.unpaidBreakMinutes > 0 && <span className="block text-xs leading-5">{unpaidBreakLabel(shift.unpaidBreakMinutes)} unpaid break</span>}</span>
      {typeof shift.netCents === "number" && <span className={cn("font-display text-lg font-semibold", planned ? "text-[var(--muted-foreground)]" : "text-[var(--success-ink)]")}><span className="sr-only">Estimated take-home </span>{formatCents(shift.netCents)}</span>}
    </p>
    <div className="mt-3 grid grid-cols-2 gap-2">
      <Link href={withReturn(`/shifts/${shift.id}/edit`, from)} onClick={close} className={buttonVariants({ size: "sm", className: button })}><Pencil aria-hidden="true" className="size-4" />Edit</Link>
      <Link href={withReturn(`/shifts/new?${again.toString()}`, from)} onClick={close} aria-label="Add this shift next week" className={buttonVariants({ size: "sm", variant: "outline", className: button })}><Copy aria-hidden="true" className="size-4" />Next week</Link>
    </div>
    <button type="button" aria-label="Close" onClick={close} className="absolute right-1 top-1 grid size-11 place-items-center rounded-full text-[var(--muted-foreground)] outline-none transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:ring-2 focus-visible:ring-[var(--primary)] lg:right-2 lg:top-2 lg:size-9"><X aria-hidden="true" className="size-4" /></button>
  </div>;
}
