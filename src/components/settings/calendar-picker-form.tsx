"use client";

import { useRef, useState } from "react";
import { saveCalendarSelection } from "@/app/actions/calendar";
import { AutoSaveStatus, useAutoSave } from "@/components/ui/use-auto-save";
import type { GoogleCalendarListEntry } from "@/lib/google/client";

/**
 * Ticks gather for this long before they save. Each save lists the viewer's
 * calendars from Google (spending the read budget), so ticking three in a row
 * should be one read, not three.
 */
const TICK_PAUSE_MS = 700;

/**
 * The calendars ShiftSentry reads. Saves on change, with no button. The last
 * ticked calendar cannot be unticked, since `saveCalendarSelection` refuses an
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

  function toggle(id: string, checked: boolean) {
    latest.current = checked ? [...latest.current, id] : latest.current.filter((other) => other !== id);
    setCheckedIds(latest.current);
    schedule(TICK_PAUSE_MS);
  }

  return <div className="grid grid-cols-1 gap-4">
    {/* A fieldset is as wide as its longest name unless told otherwise. */}
    <fieldset className="grid min-w-0 grid-cols-1 gap-2">
      <legend className="mb-1 text-sm font-semibold">Calendars ShiftSentry reads</legend>
      <p className="mb-1 text-xs leading-5 text-[var(--muted-foreground)]">Events from the ticked calendars appear on your Calendar page and are checked for clashes.</p>
      {calendars.map((calendar) => {
        const checked = checkedIds.includes(calendar.id);
        const lastOne = checked && checkedIds.length === 1;
        return <label key={calendar.id} className="flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5 text-sm hover:bg-[var(--surface-subtle)]" title={lastOne ? "At least one calendar stays ticked" : undefined}>
          <input
            type="checkbox"
            value={calendar.id}
            checked={checked}
            disabled={lastOne}
            onChange={(event) => toggle(calendar.id, event.target.checked)}
            className="size-4 shrink-0 accent-[var(--primary)]"
          />
          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: calendar.color }} />
          <span className="min-w-0 wrap-anywhere">{calendar.summary}{calendar.primary ? " (primary)" : ""}</span>
        </label>;
      })}
    </fieldset>
    {state.message && <p role="alert" className="text-sm font-medium text-[var(--danger)]">{state.message}</p>}
    <AutoSaveStatus state={state} pending={pending} queued={queued} />
  </div>;
}
