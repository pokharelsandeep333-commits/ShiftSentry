"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Check, Monitor, RotateCcw, Smartphone, Undo2 } from "lucide-react";
import { updateDisplay } from "@/app/actions/work";
import { Button } from "@/components/ui/button";
import { AutoSaveProblem, AutoSaveStatus, useAutoSave } from "@/components/ui/use-auto-save";
import { CARDS, DEFAULT_FORMATS, displayFor, type CardId, type DashboardDesign, type Formats } from "@/lib/display-preferences";
import { LatePart } from "@/components/ui/late-part";
import { DashboardLayoutEditor } from "@/components/settings/dashboard-layout-editor";
import { designFor, layoutWidths } from "@/lib/dashboard-design";
import type { DashboardOptions } from "@/lib/dashboard-options";
import { dashboardPreviewData, type PreviewJob } from "@/lib/dashboard-preview";
import { useSettingsPaneActive } from "./settings-dialog";
import { splitValues, type FormValues } from "@/lib/auto-saver";
import { cn } from "@/lib/utils";

const loadDashboard = () => import("@/components/dashboard/dashboard-view").then((module) => module.DashboardView);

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

function Footer({ save, reset, changed }: { save: ReturnType<typeof useAutoSave>; reset: () => void; changed: boolean }) {
  return <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
    <Button type="button" variant="ghost" disabled={!changed} onClick={reset}><RotateCcw aria-hidden="true" className="size-4" /> Restore defaults</Button>
    <AutoSaveStatus {...save} />
    {!save.pending && <div className="w-full"><AutoSaveProblem {...save} /></div>}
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
  }, (formats, names, values) => ({ ...formats, ...Object.fromEntries(names.map((name) => [name, values[name]])) }));
  const display = displayFor(value);
  return <>
    <div className="space-y-5">
      {choices.map(({ key, label, options }) => <fieldset key={key}>
        <legend className="mb-2 text-sm font-semibold">{label}</legend>
        <div className="grid grid-cols-2 gap-2">
          {options.map(([id, text]) => <label key={id} className={cn("flex min-h-11 cursor-pointer items-center justify-between gap-1 rounded-xl border px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-[var(--primary)]",
            value[key] === id ? "border-[var(--primary)] bg-[var(--primary-soft)] font-semibold text-[var(--primary-ink)]" : "hover:bg-[var(--surface-subtle)]")}>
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

type DashboardConfiguration = { cards: CardId[]; options: DashboardOptions };
const DESIGN_CHOICES: { id: DashboardDesign; label: string; detail: string }[] = [
  { id: "classic", label: "Classic", detail: "The default Overview" },
  { id: "clean", label: "Clean", detail: "Flat white cards" },
  { id: "bold", label: "Bold", detail: "Your week on a dark panel" },
  { id: "flow", label: "Flow", detail: "What's next stays beside your pay" },
];

/** The default cards and card options, in the design already chosen: the
 *  choice of design sits above the layout and is not part of it. */
function defaultDashboard({ options: { design } }: DashboardConfiguration): DashboardConfiguration {
  return { cards: [...CARDS], options: design ? { design } : {} };
}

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

const WIDE_SETTINGS = "(min-width: 64rem)";

function subscribeToSettingsWidth(callback: () => void) {
  const query = window.matchMedia(WIDE_SETTINGS);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

export function DashboardSettings({ initial, optionsAvailable, jobs }: { initial: DashboardConfiguration; optionsAvailable: boolean; jobs: PreviewJob[] | null }) {
  const active = useSettingsPaneActive();
  const { value, change, save } = usePreference(initial, ({ cards, options }) => {
    const form = new FormData();
    for (const card of cards) form.append("dashboard_cards", card);
    if (optionsAvailable) form.set("dashboard_options", JSON.stringify(options));
    return form;
  }, (before, names, values) => ({
    cards: names.includes("dashboard_cards") ? splitValues(values.dashboard_cards) as CardId[] : before.cards,
    options: names.includes("dashboard_options") ? JSON.parse(values.dashboard_options) as DashboardOptions : before.options,
  }));
  const wide = useSyncExternalStore(subscribeToSettingsWidth, () => window.matchMedia(WIDE_SETTINGS).matches, () => false);
  const [chosenView, setView] = useState<"phone" | "desktop" | null>(null);
  const view = chosenView ?? (wide ? "desktop" : "phone");
  const toolbar = useRef<HTMLDivElement>(null);
  const [previous, setPrevious] = useState<DashboardConfiguration | null>(null);
  const [notice, setNotice] = useState("");
  const sample = useMemo(() => dashboardPreviewData(jobs ?? []), [jobs]);
  const design = designFor(value.options);
  const preview = useMemo(() => {
    const selectedJobs = new Set(value.options.historyJobs);
    const series = sample.monthlyJobAllocation.series;
    const filtered = selectedJobs.size ? series.filter((job) => selectedJobs.has(job.id)) : series;
    return { ...sample, monthlyJobAllocation: { ...sample.monthlyJobAllocation, series: (filtered.length ? filtered : series).slice(0, 9) } };
  }, [sample, value.options.historyJobs]);

  function commit(next: DashboardConfiguration, message: string) {
    setPrevious(value);
    change(next);
    setNotice(message);
  }

  function undo() {
    if (!previous) return;
    change(previous);
    setPrevious(null);
    setNotice("Last dashboard change undone.");
  }

  function chooseDesign(design: DashboardDesign, label: string) {
    commit({ ...value, options: { ...value.options, design } }, label + " design chosen.");
  }

  return <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
    {optionsAvailable && <fieldset className="mb-4">
      <legend className="mb-2 text-sm font-semibold">Design</legend>
      <div className="grid grid-cols-2 gap-2 sm:max-w-3xl sm:grid-cols-4 sm:gap-3">
        {DESIGN_CHOICES.map(({ id, label, detail }) => {
          const selected = design === id;
          return <label key={label} className={cn("grid cursor-pointer content-start gap-2.5 rounded-xl border p-2.5 text-sm focus-within:ring-2 focus-within:ring-[var(--primary)]",
            selected ? "border-[var(--primary)] bg-[var(--primary-soft)]" : "hover:bg-[var(--surface-subtle)]")}>
            <input type="radio" name="dashboard-design" value={label} className="sr-only" checked={selected} onChange={() => chooseDesign(id, label)} />
            <DesignSketch design={id} />
            <span className="px-0.5">
              <span className={cn("flex items-center justify-between gap-1 font-semibold", selected && "text-[var(--primary-ink)]")}>{label}{selected && <Check aria-hidden="true" className="size-4 shrink-0" />}</span>
              <span className={cn("mt-0.5 block text-xs leading-5", selected ? "text-[var(--muted-strong)]" : "text-[var(--muted-foreground)]")}>{detail}</span>
            </span>
          </label>;
        })}
      </div>
    </fieldset>}
    <div ref={toolbar} className="sticky -top-6 z-10 -mt-3 border-b bg-[var(--card)] py-2 lg:-top-5">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="flex gap-0.5 rounded-xl bg-[var(--surface-subtle)] p-1" role="group" aria-label="Preview device">
          {(["phone", "desktop"] as const).map((device) => {
            const Icon = device === "phone" ? Smartphone : Monitor;
            return <Button key={device} type="button" size="sm" variant="ghost"
              className="gap-1.5 px-2 text-[var(--muted-strong)] aria-pressed:bg-[var(--card)] aria-pressed:text-[var(--foreground)] aria-pressed:shadow-sm sm:px-3 sm:text-sm"
              aria-pressed={view === device} onClick={() => setView(device)}>
              <Icon aria-hidden="true" className="size-4" />{device === "phone" ? "Phone" : "Desktop"}
            </Button>;
          })}
        </div>
        <div className="flex items-center gap-1 text-[var(--muted-strong)]">
          <Button type="button" variant="ghost" size="sm" className="w-11 px-0 sm:w-auto sm:px-3 sm:text-sm" aria-label="Undo" title="Undo" disabled={!previous} onClick={undo}>
            <Undo2 aria-hidden="true" className="size-4" /><span className="hidden sm:inline">Undo</span>
          </Button>
          <Button type="button" variant="ghost" size="sm" className="w-11 px-0 sm:w-auto sm:px-3 sm:text-sm" aria-label="Restore defaults" title="Restore defaults"
            disabled={JSON.stringify(value) === JSON.stringify(defaultDashboard(value))}
            onClick={() => commit(defaultDashboard(value), "Default dashboard restored.")}>
            <RotateCcw aria-hidden="true" className="size-4" /><span className="hidden sm:inline">Restore defaults</span>
          </Button>
        </div>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <p className="text-xs text-[var(--muted-strong)]">Sample shifts and pay</p>
        <AutoSaveStatus {...save} />
      </div>
      {!save.pending && !save.queued && <div className="mt-2"><AutoSaveProblem {...save} /></div>}
    </div>
    {active && <LatePart load={loadDashboard} failed="The preview didn't load."
      waiting={<div aria-busy="true" className="min-h-44 rounded-xl border bg-[var(--surface-subtle)]" />}>{(DashboardView) => <DashboardView data={preview} clock={{ timer: null, initialJobId: "job-campus" }} preview={{
      cards: value.cards, options: value.options,
      render: (content) => <DashboardLayoutEditor value={value.cards} onChange={(cards, message) => commit({ ...value, cards }, message)}
        content={content} toolbar={toolbar} view={view} design={design} widths={layoutWidths(value.options)} />,
    }} />}</LatePart>}
    <span role="status" className="sr-only">{notice}</span>
  </div>;
}
