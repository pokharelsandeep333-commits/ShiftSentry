"use client";

import { useDisplay } from "@/components/display-provider";
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { stepQuarter } from "@/lib/shift-date-time";
import { cn } from "@/lib/utils";

/**
 * Row height in px. Kept in JS because every scroll offset is derived from it.
 * Five 44px rows under the calendar-style chips, header and column labels
 * make the open panel the calendar's height, so the two pickers match
 * (owner's call, 2026-12-13). There is no Done button: every scroll, chip and
 * arrow already sets the time, and a press outside closes the panel.
 */
const ROW_HEIGHT = 44;
/** Odd, so exactly one row sits under the selection bar. */
const VISIBLE_ROWS = 5;
/**
 * Rows shown above and below the selected one: the same number on each side
 * (owner's call, 2026-12-13, after trying the bar one row above the middle of
 * seven, which read as lopsided). Five rows keep it as high as he wanted.
 */
const ROWS_ABOVE = (VISIBLE_ROWS - 1) / 2;
const ROWS_BELOW = VISIBLE_ROWS - 1 - ROWS_ABOVE;
/** A looping wheel renders its items this many times and recentres once motion stops. */
const REPEATS = 5;
/** Rows further than this from the centre are behind the mask, so they are not styled. */
const FADE_ROWS = 3;
/** Silence after the last scroll event, by which point the snap animation has finished. */
const SETTLE_MS = 120;

const HOURS_24 = Array.from({ length: 24 }, (_, index) => pad(index));
const HOURS = Array.from({ length: 12 }, (_, index) => String(index + 1));
const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0"));
const MERIDIEMS = ["AM", "PM"];
/** The calendar has Today / Yesterday / Tomorrow; the wheel has the usual shift edges. */
const QUICK_TIMES = [{ label: "9 AM", value: "09:00" }, { label: "Noon", value: "12:00" }, { label: "5 PM", value: "17:00" }];


function pad(value: number) {
  return String(value).padStart(2, "0");
}

function wrapIndex(index: number, length: number) {
  return ((index % length) + length) % length;
}

type WheelProps = {
  items: string[];
  value: string;
  onChange: (value: string) => void;
  label: string;
  loop?: boolean;
  className?: string;
};

/**
 * One column of an iOS-style picker: a snap-scrolling list under a fixed centre
 * line. Selection follows the scroll position rather than a click, so a flick
 * decelerates, snaps, and commits whatever it landed on.
 */
function Wheel({ items, value, onChange, label, loop = false, className }: WheelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const settleTimerRef = useRef<number | undefined>(undefined);
  const frameRef = useRef<number | undefined>(undefined);
  // Set while the component moves the wheel itself, so a programmatic jump is
  // never mistaken for the user choosing a value.
  const silentRef = useRef(false);

  const rendered = loop ? Array.from({ length: REPEATS }, () => items).flat() : items;
  const baseOffset = loop ? items.length * Math.floor(REPEATS / 2) : 0;
  const selectedIndex = Math.max(0, items.indexOf(value));

  // Fade and shrink the rows either side of the centre. Bounded to the handful
  // of rows the mask actually shows, so a 300-row minute wheel stays cheap.
  const paint = useCallback(() => {
    const scroller = scrollRef.current;
    const rows = rowsRef.current;
    if (!scroller || !rows) return;

    const centre = scroller.scrollTop / ROW_HEIGHT;
    const first = Math.max(0, Math.floor(centre) - FADE_ROWS);
    const last = Math.min(rows.children.length - 1, Math.ceil(centre) + FADE_ROWS);

    for (let index = first; index <= last; index += 1) {
      const row = rows.children[index] as HTMLElement | undefined;
      if (!row) continue;
      const distance = Math.min(Math.abs(index - centre), FADE_ROWS);
      row.style.opacity = String(1 - distance * 0.26);
      row.style.transform = `scale(${1 - distance * 0.07})`;
    }
  }, []);

  const schedulePaint = useCallback(() => {
    if (frameRef.current !== undefined) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = undefined;
      paint();
    });
  }, [paint]);

  const scrollToIndex = useCallback((index: number) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    silentRef.current = true;
    scroller.scrollTop = index * ROW_HEIGHT;
    requestAnimationFrame(() => {
      silentRef.current = false;
      paint();
    });
  }, [paint]);

  const settle = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller || silentRef.current) return;

    const index = Math.round(scroller.scrollTop / ROW_HEIGHT);
    const normalized = wrapIndex(index, items.length);
    // Recentring after the wheel has stopped keeps the jump invisible; doing it
    // mid-flick would fight the momentum.
    if (loop && index !== baseOffset + normalized) scrollToIndex(baseOffset + normalized);
    if (items[normalized] !== value) onChange(items[normalized]);
  }, [baseOffset, items, loop, onChange, scrollToIndex, value]);

  function handleScroll() {
    schedulePaint();
    if (silentRef.current) return;
    window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(() => { settleTimerRef.current = undefined; settle(); }, SETTLE_MS);
  }

  // A press outside can close the panel before the wheel has settled. The row
  // under the bar is what the person chose, so it is taken on the way out: in
  // a layout effect, while the wheel can still be measured.
  const settleOnClose = useEffectEvent(() => {
    if (settleTimerRef.current === undefined) return;
    window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = undefined;
    settle();
  });
  useLayoutEffect(() => () => settleOnClose(), []);

  function step(amount: number) {
    const next = loop ? wrapIndex(selectedIndex + amount, items.length) : Math.max(0, Math.min(selectedIndex + amount, items.length - 1));
    if (items[next] !== value) onChange(items[next]);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const steps: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 };
    if (event.key in steps) {
      event.preventDefault();
      step(steps[event.key]);
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      onChange(items[event.key === "Home" ? 0 : items.length - 1]);
    }
  }

  function handleClick(event: React.MouseEvent<HTMLDivElement>) {
    const row = (event.target as HTMLElement).closest<HTMLElement>("[data-item]");
    const item = row?.dataset.item;
    if (item && item !== value) onChange(item);
  }

  // Follow the value whenever it changes from outside — typing, a preset, or the
  // sibling wheels. A wheel already showing this value is left where it is so a
  // looping wheel does not snap back to the middle block under the user.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const current = wrapIndex(Math.round(scroller.scrollTop / ROW_HEIGHT), items.length);
    if (current === selectedIndex && scroller.scrollTop > 0) {
      paint();
      return;
    }
    scrollToIndex(baseOffset + selectedIndex);
  }, [baseOffset, items.length, paint, scrollToIndex, selectedIndex]);

  useEffect(() => () => {
    if (frameRef.current !== undefined) cancelAnimationFrame(frameRef.current);
  }, []);

  return <div
    ref={scrollRef}
    role="spinbutton"
    tabIndex={0}
    aria-label={label}
    aria-valuenow={selectedIndex}
    aria-valuemin={0}
    aria-valuemax={items.length - 1}
    aria-valuetext={value}
    onScroll={handleScroll}
    onKeyDown={handleKeyDown}
    onClick={handleClick}
    className={cn(
      "relative z-10 snap-y snap-mandatory overflow-y-auto overscroll-contain outline-none [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
      "[mask-image:linear-gradient(to_bottom,transparent,black_24%,black_76%,transparent)]",
      "focus-visible:ring-2 focus-visible:ring-[var(--primary)] rounded-xl",
      className,
    )}
    // Rows snap by their top edge to the selection line, ROWS_ABOVE rows down.
    style={{ height: VISIBLE_ROWS * ROW_HEIGHT, scrollPaddingTop: ROWS_ABOVE * ROW_HEIGHT }}
  >
    <div ref={rowsRef} style={{ paddingTop: ROWS_ABOVE * ROW_HEIGHT, paddingBottom: ROWS_BELOW * ROW_HEIGHT }}>
      {rendered.map((item, index) => <div
        key={`${item}-${index}`}
        data-item={item}
        aria-hidden="true"
        className="grid snap-start cursor-pointer place-items-center text-sm font-semibold tabular-nums transition-[color] duration-150"
        style={{ height: ROW_HEIGHT }}
      >
        {item}
      </div>)}
    </div>
  </div>;
}

type TimeWheelProps = {
  /** Always a valid "HH:mm" — the caller seeds a fallback when the field is empty. */
  value: string;
  onChange: (time: string) => void;
  label: string;
};

export function TimeWheel({ value, onChange, label }: TimeWheelProps) {
  const { is24 } = useDisplay();
  const [hours, minutes] = value.split(":").map(Number);
  const hour = is24 ? pad(hours) : String(hours % 12 || 12);
  const minute = pad(minutes);
  const meridiem = hours < 12 ? "AM" : "PM";

  function emit(nextHour: string, nextMinute: string, nextMeridiem: string) {
    const hour24 = is24 ? Number(nextHour) : (Number(nextHour) % 12) + (nextMeridiem === "PM" ? 12 : 0);
    onChange(`${pad(hour24)}:${nextMinute}`);
  }

  // No frame of its own: TimeField draws the white card around it. Laid out
  // like the calendar (DateField) so the two read as one set: quick chips,
  // a header with arrows, column labels, then the wheel.
  return <div>
    <div className="flex gap-1.5 pb-3">
      {QUICK_TIMES.map((chip) => <Button key={chip.value} type="button" size="sm" variant={value === chip.value ? "default" : "outline"} className="flex-1" onClick={() => onChange(chip.value)}>{is24 ? chip.value : chip.label}</Button>)}
    </div>
    <div className="flex items-center justify-between gap-2 border-t pt-3">
      <Button type="button" variant="ghost" size="icon" aria-label="15 minutes earlier" className="size-11 sm:size-8" onClick={() => onChange(stepQuarter(value, -1))}><ChevronLeft className="size-4" /></Button>
      <p aria-live="polite" className="text-sm font-semibold tabular-nums">{hour}:{minute}{!is24 && " " + meridiem}</p>
      <Button type="button" variant="ghost" size="icon" aria-label="15 minutes later" className="size-11 sm:size-8" onClick={() => onChange(stepQuarter(value, 1))}><ChevronRight className="size-4" /></Button>
    </div>
    <div aria-hidden="true" className={cn("mt-2 grid gap-1 text-center text-xs font-medium text-[var(--muted-foreground)]", is24 ? "grid-cols-2" : "grid-cols-3")}><span className="py-1">Hour</span><span className="py-1">Minute</span>{!is24 && <span className="py-1">AM / PM</span>}</div>
    {/* mt-2 on the labels matches the calendar's weekday row to the pixel; the
        4px the five 44px rows leave over sit under the wheel instead. */}
    <div role="group" aria-label={label} className="relative mb-1">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 rounded-lg bg-[var(--primary-soft)]" style={{ top: ROWS_ABOVE * ROW_HEIGHT, height: ROW_HEIGHT }} />
      <div className={cn("relative grid gap-1", is24 ? "grid-cols-2" : "grid-cols-3")}>
        <Wheel items={is24 ? HOURS_24 : HOURS} value={hour} onChange={(next) => emit(next, minute, meridiem)} label={`${label} hour`} loop />
        <Wheel items={MINUTES} value={minute} onChange={(next) => emit(hour, next, meridiem)} label={`${label} minute`} loop />
        {!is24 && <Wheel items={MERIDIEMS} value={meridiem} onChange={(next) => emit(hour, minute, next)} label={`${label} AM or PM`} />}
      </div>
    </div>
  </div>;
}
