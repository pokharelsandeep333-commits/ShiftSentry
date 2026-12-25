"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useDisplay } from "@/components/display-provider";
import styles from "@/components/jobs/job-settings.module.css";
import type { PayDayPick } from "@/lib/pay-days";
import { addDays, lastDayOf, payPeriodFor, paydayFor, previousPayPeriod, type PaySchedule } from "@/lib/pay-period";
import { cn } from "@/lib/utils";

const monthName = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
const noon = (day: string) => new Date(`${day}T12:00:00Z`);

function moveMonth(month: string, by: number) {
  const date = noon(month);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + by, 1, 12)).toISOString().slice(0, 10);
}

/** The whole weeks that hold a month: four to six rows, never a spare one. */
function weeksOf(month: string, weekStartsOn: number) {
  const first = addDays(month, -((noon(month).getUTCDay() - weekStartsOn + 7) % 7));
  const end = moveMonth(month, 1);
  const days: string[] = [];
  for (let day = first; day < end || days.length % 7; day = addDays(day, 1)) days.push(day);
  return days;
}

/** Whether a period ended just before this day's payday. Pay can come 31 days late, so several periods back are looked at. */
function isPayday(day: string, schedule: PaySchedule) {
  let period = payPeriodFor(day, schedule);
  for (let back = 0; back < 6; back += 1) {
    if (paydayFor(period, schedule) === day) return true;
    period = previousPayPeriod(period, schedule);
  }
  return false;
}

/**
 * A month to click for the day a pay period starts, or for the payday (`pick`).
 * It colors this period, the next one and the paydays as the schedule stands,
 * so a schedule that is a week off is seen at once. One tab stop: arrows move by day and week, Page Up
 * and Page Down by month.
 */
export function PayCalendar({ schedule, today, onPick, labelledBy, pick }: { /** Which day a click sets. */ pick: PayDayPick; schedule: PaySchedule; today: string; onPick: (day: string) => void; labelledBy: string }) {
  const { weekStartsOn, formatPayDay } = useDisplay();
  const current = payPeriodFor(today, schedule);
  const next = payPeriodFor(current.end, schedule);
  const [cursor, setCursor] = useState(today);
  const grid = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const month = monthOf(cursor);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus({ preventScroll: true });
  }, [cursor]);

  function onKeyDown(event: KeyboardEvent) {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const to = event.key in steps ? addDays(cursor, steps[event.key]) : event.key === "PageUp" ? moveMonth(month, -1) : event.key === "PageDown" ? moveMonth(month, 1) : null;
    if (!to) return;
    event.preventDefault();
    moveFocus.current = true;
    setCursor(to);
  }

  const turn = "grid size-11 place-items-center rounded-full text-[var(--muted-foreground)] outline-none hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:size-9";
  return <div className="rounded-2xl border p-3">
    <div className="flex items-center justify-between gap-2">
      <button type="button" className={turn} aria-label="Previous month" onClick={() => setCursor(moveMonth(month, -1))}><ChevronLeft className="size-4" aria-hidden="true" /></button>
      <p aria-live="polite" className="font-display text-[0.9375rem] font-semibold">{monthName.format(noon(month))}</p>
      <button type="button" className={turn} aria-label="Next month" onClick={() => setCursor(moveMonth(month, 1))}><ChevronRight className="size-4" aria-hidden="true" /></button>
    </div>
    <div aria-hidden="true" className="mt-1 grid grid-cols-7 text-center text-xs text-[var(--muted-foreground)]">
      {WEEKDAYS.map((_, index) => <span key={index} className="py-1">{WEEKDAYS[(index + weekStartsOn) % 7]}</span>)}
    </div>
    <div ref={grid} role="group" aria-labelledby={labelledBy} onKeyDown={onKeyDown} className="grid grid-cols-7 gap-y-1">
      {weeksOf(month, weekStartsOn).map((day) => {
        const period = day >= current.start && day < current.end ? current : day >= next.start && day < next.end ? next : null;
        const payday = isPayday(day, schedule);
        const words = [period === current && "this period", period === next && "next period", payday && "payday", day === today && "today"].filter(Boolean).join(", ");
        return <button
          key={day}
          type="button"
          data-day={day}
          tabIndex={day === cursor ? 0 : -1}
          aria-label={`${formatPayDay(day, true)}${words ? `, ${words}` : ""}`}
          aria-pressed={pick === "payday" ? payday : day === current.start}
          onClick={() => { setCursor(day); onPick(day); }}
          className={cn(styles.day, monthOf(day) !== month && styles.dayOutside)}
          data-period={period === current ? "this" : period ? "next" : undefined}
          data-start={period?.start === day || undefined}
          data-end={(period && lastDayOf(period) === day) || undefined}
          data-payday={payday || undefined}
          data-today={day === today || undefined}
        ><span>{Number(day.slice(8))}</span></button>;
      })}
    </div>
    <p aria-hidden="true" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted-foreground)]">
      <span className="flex items-center gap-1.5"><span className={cn(styles.key, styles.keyThis)} />This period</span>
      <span className="flex items-center gap-1.5"><span className={cn(styles.key, styles.keyNext)} />Next</span>
      {schedule.paydayOffsetDays !== null && <span className="flex items-center gap-1.5"><span className={cn(styles.key, styles.keyPayday)} />Payday</span>}
    </p>
  </div>;
}
