"use client";

import { useRef, useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { updateDisplay } from "@/app/actions/work";
import { Button } from "@/components/ui/button";
import { AutoSaveStatus, useAutoSave } from "@/components/ui/use-auto-save";
import { CARDS, DEFAULT_FORMATS, displayFor, type CardId, type Formats } from "@/lib/display-preferences";
import { DashboardLayoutEditor } from "@/components/settings/dashboard-layout-editor";
import { cn } from "@/lib/utils";

function usePreference<T>(initial: T, serialize: (value: T) => FormData) {
  const [value, setValue] = useState(initial);
  const latest = useRef(initial);
  const save = useAutoSave(updateDisplay, () => serialize(latest.current));
  function change(next: T) {
    latest.current = next;
    setValue(next);
    save.schedule(0);
  }
  return { value, change, save };
}

function Footer({ save, reset, changed }: { save: ReturnType<typeof useAutoSave>; reset: () => void; changed: boolean }) {
  return <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
    <Button type="button" variant="ghost" disabled={!changed} onClick={reset}><RotateCcw aria-hidden="true" className="size-4" /> Restore defaults</Button>
    <AutoSaveStatus {...save} />
    {save.state.message && !save.pending && <p role="alert" className="w-full text-sm text-[var(--danger)]">{save.state.message} <button type="button" className="font-semibold underline" onClick={() => save.schedule(0)}>Retry</button></p>}
  </div>;
}

const choices = [
  { key: "date_format", label: "Date format", options: [["named", "Dec 18, 2026"], ["mdy", "12/18/2026"], ["dmy", "18/12/2026"], ["iso", "2026-12-18"]] },
  { key: "time_format", label: "Clock", options: [["12h", "12-hour"], ["24h", "24-hour"]] },
  { key: "hours_format", label: "Work hours", options: [["duration", "Hours and minutes"], ["decimal", "Decimal hours"]] },
] as const;

export function DateTimeSettings({ initial }: { initial: Formats }) {
  const { value, change, save } = usePreference(initial, (formats) => {
    const form = new FormData();
    for (const [key, choice] of Object.entries(formats)) form.set(key, choice);
    return form;
  });
  const display = displayFor(value);
  return <>
    <div className="space-y-5">
      {choices.map(({ key, label, options }) => <fieldset key={key}>
        <legend className="mb-2 text-sm font-semibold">{label}</legend>
        <div className="grid grid-cols-2 gap-2">
          {options.map(([id, text]) => <label key={id} className={cn("flex min-h-11 cursor-pointer items-center justify-between gap-1 rounded-xl border px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-[var(--primary)]",
            value[key] === id ? "border-[var(--primary)] bg-[var(--primary-soft)] font-semibold text-[var(--primary)]" : "hover:bg-[var(--surface-subtle)]")}>
            <input type="radio" name={key} value={id} className="sr-only" checked={value[key] === id} onChange={() => change({ ...value, [key]: id })} />
            {text}{value[key] === id && <Check aria-hidden="true" className="size-4 shrink-0" />}
          </label>)}
        </div>
      </fieldset>)}
      <div className="rounded-xl bg-[var(--surface-subtle)] p-4 text-sm">
        <p className="text-xs font-semibold text-[var(--muted-foreground)]">Sample shift</p>
        <p className="mt-1 font-medium tabular-nums" aria-live="polite">{display.dayLabel("2026-12-18")} · {display.stamp("2026-12-18T13:00:00Z", "UTC", "h:mm a")} – {display.stamp("2026-12-18T17:30:00Z", "UTC", "h:mm a")} · {display.formatMinutes(270)}</p>
      </div>
    </div>
    <Footer save={save} changed={choices.some(({ key }) => value[key] !== DEFAULT_FORMATS[key])} reset={() => change(DEFAULT_FORMATS)} />
  </>;
}

export function DashboardSettings({ initial }: { initial: CardId[] }) {
  const { value, change, save } = usePreference(initial, (cards) => {
    const form = new FormData();
    for (const card of cards) form.append("dashboard_cards", card);
    return form;
  });
  const [notice, setNotice] = useState("");
  return <>
    <p className="text-xs font-medium text-[var(--muted-foreground)]">Overview keeps at least one card. The Pay periods card shows once a job has a pay schedule.</p>
    <div className="mt-3">
      <DashboardLayoutEditor value={value} onChange={(cards, message) => { change(cards); setNotice(message); }} />
    </div>
    <span role="status" className="sr-only">{notice}</span>
    <Footer save={save} changed={value.join() !== CARDS.join()} reset={() => { change([...CARDS]); setNotice("Default dashboard restored"); }} />
  </>;
}
