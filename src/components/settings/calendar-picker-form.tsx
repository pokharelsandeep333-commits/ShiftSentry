"use client";

import { useEffect, useRef, useState } from "react";
import { saveCalendarSelection } from "@/app/actions/calendar";
import { GuideTip, useGuide, useGuideStep } from "@/components/guide/guide";
import { PaneStatus } from "@/components/settings/settings-section";
import { Switch } from "@/components/ui/switch";
import { AutoSaveStatus, useAutoSave } from "@/components/ui/use-auto-save";
import type { GoogleCalendarListEntry } from "@/lib/google/client";
import { cn } from "@/lib/utils";

/**
 * Changes gather for this long before they save. Each save lists the viewer's
 * calendars from Google (spending the read budget), so switching three in a row
 * should be one read, not three.
 */
const TICK_PAUSE_MS = 700;

/**
 * The calendars ShiftSentry reads. Saves on change, with no button. The last
 * calendar that is on cannot be turned off, since `saveCalendarSelection` refuses an
 * empty list; disconnecting is how to stop reading altogether.
 */
export function CalendarPickerForm({ calendars, selected }: { calendars: GoogleCalendarListEntry[]; selected: string[] }) {
  const [checkedIds, setCheckedIds] = useState(() => calendars
    .filter((calendar) => selected.includes(calendar.id) || (calendar.primary && selected.includes("primary")))
    .map((calendar) => calendar.id));
  const latest = useRef(checkedIds);
  const { state, pending, queued, schedule } = useAutoSave(saveCalendarSelection, () => {
    const data = new FormData();
    for (const id of latest.current) data.append("calendarId", id);
    return data;
  });

  // Drawn only once connected, so the guide's first step is behind them.
  const open = useGuide()?.open, connecting = useGuideStep("google", "connect"), choosing = useGuideStep("google", "calendars");
  useEffect(() => { if (connecting) open?.("google", "calendars"); }, [connecting, open]);

  function toggle(id: string, checked: boolean) {
    latest.current = checked ? [...latest.current, id] : latest.current.filter((other) => other !== id);
    setCheckedIds(latest.current);
    schedule(TICK_PAUSE_MS);
  }

  return <div className="grid grid-cols-1 gap-3">
    {/* A fieldset is as wide as its longest name unless told otherwise. */}
    <fieldset className="min-w-0">
      <legend className="text-sm font-semibold">Calendars ShiftSentry reads</legend>
      <p className="mb-2.5 mt-0.5 text-[13px] leading-5 text-[var(--muted-foreground)]">Their events appear on your Calendar page and are checked for clashes.</p>
      <div data-guide-on={choosing ? "group" : undefined} className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
        {calendars.map((calendar) => {
          const checked = checkedIds.includes(calendar.id);
          const lastOne = checked && checkedIds.length === 1;
          const name = `${calendar.summary}${calendar.primary ? " (primary)" : ""}`;
          return <label key={calendar.id} className={cn("flex min-h-12 min-w-0 items-center gap-3 rounded-xl border px-3.5 py-1.5 text-sm font-medium transition-colors", lastOne ? "cursor-not-allowed" : "cursor-pointer hover:bg-[var(--surface-subtle)]")} title={lastOne ? "At least one calendar stays on" : name}>
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: calendar.color }} />
            <span className="line-clamp-2 min-w-0 flex-1 wrap-anywhere">{name}</span>
            <Switch value={calendar.id} checked={checked} disabled={lastOne} onChange={(event) => toggle(calendar.id, event.target.checked)} />
          </label>;
        })}
      </div>
      <GuideTip guide="google" step="calendars" title="Choose which calendars to read" text="Turn on the ones with your classes, plans or shifts. They show beside your shifts, and you're told when two clash." next="Next" />
    </fieldset>
    {state.message && <p role="alert" className="text-sm font-medium text-[var(--danger)]">{state.message}</p>}
    <PaneStatus><AutoSaveStatus state={state} pending={pending} queued={queued} /></PaneStatus>
  </div>;
}
