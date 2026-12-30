"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Check, LayoutDashboard, RotateCcw, Undo2 } from "lucide-react";
import { updateDisplay } from "@/app/actions/work";
import { Button, buttonVariants } from "@/components/ui/button";
import { AutoSaveProblem, AutoSaveStatus, useAutoSave } from "@/components/ui/use-auto-save";
import { CARDS, DEFAULT_FORMATS, dashboardRows, displayFor, type CardId, type DashboardDesign, type Formats } from "@/lib/display-preferences";
import { ChoiceTiles } from "@/components/ui/choice-tiles";
import { PaneStatus } from "@/components/settings/settings-section";
import { ARRANGE_HREF } from "@/components/dashboard/canvas/use-arranging";
import { DESIGN_NAMES, designFor, isArranged, layoutWidths, resetDesign, switchDesign, type DashboardConfiguration } from "@/lib/dashboard-design";
import type { DashboardOptions } from "@/lib/dashboard-options";
import { arrangedCards, COLUMNS, startingLayout } from "@/lib/dashboard-layout";
import { splitValues, type FormValues } from "@/lib/auto-saver";
import { cn } from "@/lib/utils";

/** `withLatest` puts the named fields' values from `/settings/values` into the preference. */
function usePreference<T>(initial: T, serialize: (value: T) => FormData, withLatest: (value: T, names: string[], values: FormValues) => T) {
  const [value, setValue] = useState(initial);
  const latest = useRef(initial);
  const save = useAutoSave(updateDisplay, () => serialize(latest.current), {
    latest: "/settings/values",
    onLatest: (names, values) => {
      latest.current = withLatest(latest.current, names, values);
      setValue(latest.current);
    },
  });
  function change(next: T) {
    latest.current = next;
    setValue(next);
    save.schedule(0);
  }
  return { value, change, save };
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
  }, (formats, names, values) => ({ ...formats, ...Object.fromEntries(names.map((name) => [name, values[name]])) }));
  const display = displayFor(value);
  const changed = choices.some(({ key }) => value[key] !== DEFAULT_FORMATS[key]);
  return <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:grid-cols-2">
    {choices.map(({ key, label, options }) => <div key={key} className={cn("grid min-w-0 content-start gap-2", options.length > 2 && "sm:col-span-2")}>
      <p id={`display-${key}`} className="text-sm font-semibold">{label}</p>
      <ChoiceTiles<string> alone name={key} value={value[key]} options={options.map(([id, text]) => ({ value: id, label: text }))} onChange={(id) => change({ ...value, [key]: id })} labelledBy={`display-${key}`} className={options.length > 2 ? "grid-cols-2 gap-2 sm:grid-cols-4" : "grid-cols-2 gap-2"} tileClassName="min-h-12 tabular-nums" />
    </div>)}
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-[var(--surface-subtle)] px-4 py-3 text-sm sm:col-span-2">
      <p className="min-w-0"><span className="block text-xs font-semibold text-[var(--muted-foreground)]">Sample shift</span>
        <span className="mt-0.5 block font-medium tabular-nums" aria-live="polite">{display.dayLabel("2026-12-18")}, {display.stamp("2026-12-18T13:00:00Z", "UTC", "h:mm a")} to {display.stamp("2026-12-18T17:30:00Z", "UTC", "h:mm a")}, {display.formatMinutes(270)}</span></p>
      <Button type="button" variant="ghost" disabled={!changed} onClick={() => change(DEFAULT_FORMATS)} className="-mx-3 gap-2"><RotateCcw aria-hidden="true" className="size-4" />Restore defaults</Button>
    </div>
    {!save.pending && save.state.message && <div className="sm:col-span-2"><AutoSaveProblem {...save} /></div>}
    <PaneStatus><AutoSaveStatus {...save} /></PaneStatus>
  </div>;
}

const DESIGN_CHOICES: { id: DashboardDesign; detail: string }[] = [
  { id: "classic", detail: "The original Overview" },
  { id: "clean", detail: "Flat white cards" },
  { id: "bold", detail: "Your week on a dark panel" },
  { id: "flow", detail: "Default, next shifts beside" },
];

/** A small sketch of each design, drawn from the app's own tokens. */
function DesignSketch({ design }: { design: DashboardDesign }) {
  const card = "rounded-[5px] border bg-[var(--card)]";
  const wash = <span className="h-5 rounded-[5px] border bg-[color-mix(in_srgb,var(--primary)_16%,var(--card))]" />;
  if (design === "flow") return <span aria-hidden="true" className="grid grid-cols-[1.9fr_1fr] content-start gap-1 rounded-lg border bg-[var(--background)] p-1.5 [&>:first-child]:col-span-2">
    {wash}
    <span className="grid gap-1"><span className={cn("h-7", card)} /><span className={cn("h-6", card)} /></span>
    <span className="grid content-start gap-1"><span className={cn("h-5", card)} /><span className={cn("h-4", card)} /></span>
  </span>;
  return <span aria-hidden="true" className="grid gap-1 rounded-lg border bg-[var(--background)] p-1.5">
    {design === "classic" ? <>
      {wash}
      <span className="grid h-7 grid-cols-[1.6fr_1fr] gap-1"><span className={card} /><span className={card} /></span>
    </> : <>
      {design === "bold"
        ? <span className="grid h-7 grid-cols-[5fr_7fr] divide-x divide-[#263149] rounded-[5px] border bg-[#0e1524]"><span /><span /></span>
        : <span className="grid h-7 grid-cols-[5fr_7fr] gap-1"><span className={card} /><span className={card} /></span>}
      <span className={cn("grid h-5 grid-cols-[2fr_1fr] divide-x", card)}><span /><span /></span>
    </>}
    <span className="grid h-6 grid-cols-2 gap-1"><span className={card} /><span className={card} /></span>
  </span>;
}

/** Where the cards sit now, drawn small. */
function LayoutSketch({ cards, options }: DashboardConfiguration) {
  const design = designFor(options);
  const rows = dashboardRows(cards, true, true, false, layoutWidths(options), design);
  const items = arrangedCards(options.layout, rows) ?? startingLayout(rows, design, layoutWidths(options));
  const height = Math.max(...items.map(({ y, h }) => y + h));
  return <span aria-hidden="true" className="block h-40 w-full shrink-0 rounded-xl border bg-[var(--background)] p-1 sm:h-[6.75rem] sm:w-40">
    <span className="relative block size-full">
      {items.map(({ id, x, y, w, h }) => <span key={id} className="absolute p-0.5" style={{ left: `${x / COLUMNS * 100}%`, width: `${w / COLUMNS * 100}%`, top: `${y / height * 100}%`, height: `${h / height * 100}%` }}>
        <span className="block size-full rounded-[5px] border bg-[var(--card)]" />
      </span>)}
    </span>
  </span>;
}

export function DashboardSettings({ initial, optionsAvailable }: { initial: DashboardConfiguration; optionsAvailable: boolean }) {
  const { value, change, save } = usePreference(initial, ({ cards, options }) => {
    const form = new FormData();
    for (const card of cards) form.append("dashboard_cards", card);
    form.set("dashboard_options", JSON.stringify(options));
    return form;
  }, (before, names, values) => ({
    cards: names.includes("dashboard_cards") ? splitValues(values.dashboard_cards) as CardId[] : before.cards,
    options: names.includes("dashboard_options") ? JSON.parse(values.dashboard_options) as DashboardOptions : before.options,
  }));
  // What a reset just took away, for as long as nothing else is changed.
  const [beforeReset, setBeforeReset] = useState<DashboardConfiguration | null>(null);
  if (!optionsAvailable) return null;
  const design = designFor(value.options);
  const name = DESIGN_NAMES[design];
  const saving = save.pending || save.queued;
  const hidden = CARDS.length - value.cards.length;
  const arranged = isArranged(value);
  const undoable = beforeReset && !arranged;

  function pick(next: DashboardDesign) {
    setBeforeReset(null);
    change(switchDesign(value, next));
  }
  function reset() {
    setBeforeReset(undoable ? null : value);
    change(undoable ? beforeReset : resetDesign(value));
  }

  return <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-semibold">Design</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {DESIGN_CHOICES.map(({ id, detail }) => {
          const selected = design === id;
          const own = selected ? arranged : Boolean(value.options.otherDesigns?.[id]);
          return <label key={id} className={cn("grid cursor-pointer content-start gap-2.5 rounded-xl border p-2.5 text-sm focus-within:ring-2 focus-within:ring-[var(--primary)]",
            selected ? "border-[var(--primary)] bg-[var(--primary-soft)]" : "hover:bg-[var(--surface-subtle)]")}>
            <input type="radio" name="dashboard-design" value={DESIGN_NAMES[id]} className="sr-only" checked={selected} onChange={() => pick(id)} />
            <DesignSketch design={id} />
            <span className="px-0.5">
              <span className={cn("flex items-center justify-between gap-1 font-semibold", selected && "text-[var(--primary-ink)]")}>{DESIGN_NAMES[id]}{selected && <Check aria-hidden="true" className="size-4 shrink-0" />}</span>
              <span className={cn("mt-0.5 block text-xs leading-5", selected ? "text-[var(--muted-strong)]" : "text-[var(--muted-foreground)]")}>{own ? "Your own layout" : detail}</span>
            </span>
          </label>;
        })}
      </div>
    </fieldset>
    <div className="flex min-w-0 flex-col gap-4 rounded-2xl border p-3 sm:flex-row sm:items-center sm:gap-5 sm:pr-5">
      <LayoutSketch {...value} />
      <div className="min-w-0 sm:flex-1">
        <h3 className="text-sm font-semibold">{arranged ? `Your ${name} layout` : `${name} layout`}</h3>
        <p className="mt-1 text-sm leading-6 text-[var(--muted-strong)]">Move, resize and hide its cards, full screen. The other designs keep their own.{hidden > 0 && ` ${hidden} hidden now.`}</p>
      </div>
      <div className="flex shrink-0 gap-2 max-sm:flex-wrap sm:flex-col">
        {/* Waits for the design just picked to be saved: the canvas opens in it. */}
        {saving ? <Button type="button" className="max-sm:flex-1" disabled><LayoutDashboard aria-hidden="true" className="size-4" />Arrange {name}</Button>
          : <Link href={ARRANGE_HREF} replace className={cn(buttonVariants(), "max-sm:flex-1")}><LayoutDashboard aria-hidden="true" className="size-4" />Arrange {name}</Link>}
        <Button type="button" variant="ghost" disabled={!arranged && !undoable} onClick={reset}>{undoable ? <Undo2 aria-hidden="true" className="size-4" /> : <RotateCcw aria-hidden="true" className="size-4" />}{undoable ? "Undo reset" : `Reset ${name}`}</Button>
      </div>
    </div>
    {!saving && save.state.message && <AutoSaveProblem {...save} />}
    <PaneStatus><AutoSaveStatus {...save} /></PaneStatus>
  </div>;
}
