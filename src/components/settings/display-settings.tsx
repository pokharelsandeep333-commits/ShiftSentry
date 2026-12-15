"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { Check, Info, Monitor, RotateCcw, Smartphone, Undo2, X } from "lucide-react";
import { updateDisplay } from "@/app/actions/work";
import { Button } from "@/components/ui/button";
import { AutoSaveStatus, useAutoSave } from "@/components/ui/use-auto-save";
import { CARDS, DEFAULT_FORMATS, displayFor, hideCard, placeCard, stepCard, type CardId, type Formats } from "@/lib/display-preferences";
import { CARD_NAMES, DashboardLayoutEditor } from "@/components/settings/dashboard-layout-editor";
import { CARD_WIDTHS, EARNINGS_DEFAULTS, HISTORY_JOB_LIMIT, type DashboardOptions } from "@/lib/dashboard-options";
import { dashboardPreviewData, type PreviewJob } from "@/lib/dashboard-preview";
import { useSettingsPaneActive } from "./settings-dialog";
import { cn } from "@/lib/utils";

const DashboardView = dynamic(() => import("@/components/dashboard/dashboard-view").then((module) => module.DashboardView), {
  ssr: false,
  loading: () => <div aria-busy="true" className="min-h-44 rounded-xl border bg-[var(--surface-subtle)]" />,
});

function usePreference<T>(initial: T, serialize: (value: T) => FormData) {
  const [value, setValue] = useState(initial);
  const latest = useRef(initial);
  const save = useAutoSave(updateDisplay, () => serialize(latest.current));
  function change(next: T, persist = true) {
    latest.current = next;
    setValue(next);
    if (persist) save.schedule(0);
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

type DashboardConfiguration = { cards: CardId[]; options: DashboardOptions };
const DEFAULT_DASHBOARD: DashboardConfiguration = { cards: [...CARDS], options: {} };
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
  });
  const wide = useSyncExternalStore(subscribeToSettingsWidth, () => window.matchMedia(WIDE_SETTINGS).matches, () => false);
  const [chosenView, setView] = useState<"phone" | "desktop" | null>(null);
  const view = chosenView ?? (wide ? "desktop" : "phone");
  const [selected, setSelected] = useState<CardId | null>(null);
  const [previous, setPrevious] = useState<DashboardConfiguration | null>(null);
  const [notice, setNotice] = useState("");
  const sample = useMemo(() => dashboardPreviewData(jobs ?? []), [jobs]);
  const preview = useMemo(() => {
    const selectedJobs = new Set(value.options.historyJobs);
    const series = sample.monthlyJobAllocation.series;
    const filtered = selectedJobs.size ? series.filter((job) => selectedJobs.has(job.id)) : series;
    return { ...sample, monthlyJobAllocation: { ...sample.monthlyJobAllocation, series: (filtered.length ? filtered : series).slice(0, 9) } };
  }, [sample, value.options.historyJobs]);
  const chosen = selected && value.cards.includes(selected) ? selected : null;
  const returnFocus = useRef<CardId | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chosen && returnFocus.current) {
      root.current?.querySelector<HTMLElement>(`button[data-card="${returnFocus.current}"]`)?.focus({ preventScroll: true });
      returnFocus.current = null;
    }
  }, [chosen]);

  function commit(next: DashboardConfiguration, message: string) {
    setPrevious(value);
    change(next, optionsAvailable || next.cards.join() !== value.cards.join());
    setNotice(message);
  }

  function undo() {
    if (!previous) return;
    change(previous, optionsAvailable || previous.cards.join() !== value.cards.join());
    setPrevious(null);
    setNotice("Last dashboard change undone.");
  }

  function editCards(cards: CardId[], message: string) {
    if (selected && !cards.includes(selected)) setSelected(null);
    commit({ ...value, cards }, message);
  }

  return <>
    <div ref={root} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b pb-3">
        <div className="flex gap-1 rounded-xl border bg-[var(--surface-subtle)] p-1" role="group" aria-label="Preview device">
          <Button type="button" variant={view === "phone" ? "secondary" : "ghost"} aria-pressed={view === "phone"} onClick={() => setView("phone")}><Smartphone aria-hidden="true" className="size-4" /> Phone</Button>
          <Button type="button" variant={view === "desktop" ? "secondary" : "ghost"} aria-pressed={view === "desktop"} onClick={() => setView("desktop")}><Monitor aria-hidden="true" className="size-4" /> Desktop</Button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" variant="ghost" disabled={!previous} onClick={undo}><Undo2 aria-hidden="true" className="size-4" /> Undo</Button>
          <Button type="button" variant="ghost" disabled={JSON.stringify(value) === JSON.stringify(DEFAULT_DASHBOARD)}
            onClick={() => commit(DEFAULT_DASHBOARD, "Default dashboard restored.")}><RotateCcw aria-hidden="true" className="size-4" /> Restore defaults</Button>
        </div>
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-xs text-[var(--muted-foreground)]">Sample shifts and pay</p>
        {(save.pending || save.queued || save.state.savedAt !== null) && <AutoSaveStatus {...save} />}
      </div>
      {!optionsAvailable && <div className="flex items-start gap-2.5 rounded-xl border bg-[var(--surface-subtle)] px-3 py-2.5 text-sm">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--muted-foreground)]" />
        <p><span className="font-semibold">Card options are in preview mode.</span> Card order and visibility still save. The connected database needs the Dashboard update to save card options.</p>
      </div>}
      {save.state.message && !save.pending && !save.queued && <p role="alert" className="rounded-xl border px-3 py-2.5 text-sm text-[var(--danger)]">{save.state.message} <button type="button" className="font-semibold underline" onClick={() => save.schedule(0)}>Retry</button></p>}
      {chosen && <DashboardCardOptions key={chosen} card={chosen} value={value} jobs={jobs}
        onClose={() => { returnFocus.current = chosen; setSelected(null); }}
        onOptions={(options) => commit({ ...value, options }, `${CARD_NAMES[chosen]} options updated.`)}
        onCards={editCards}
      />}
      {active && <DashboardView data={preview} clock={{ timer: null, initialJobId: "job-campus" }} preview={{
        cards: value.cards, options: value.options,
        render: (content) => <DashboardLayoutEditor value={value.cards} onChange={editCards} content={content}
          view={view} widths={value.options.widths} selected={chosen} onSelect={setSelected} />,
      }} />}
    </div>
    <span role="status" className="sr-only">{notice}</span>
  </>;
}

function Options<T extends string | number>({ label, choices, value, onChange }: { label: string; choices: readonly (readonly [T, string])[]; value: T; onChange: (value: T) => void }) {
  const nameId = useId();
  return <fieldset>
    <legend className="mb-1.5 text-sm font-semibold">{label}</legend>
    <div className="flex flex-wrap gap-1.5">
      {choices.map(([choice, name]) => <label key={choice} className={cn(
        "flex min-h-11 cursor-pointer items-center rounded-lg border px-3 text-sm focus-within:ring-2 focus-within:ring-[var(--primary)] sm:min-h-9",
        value === choice && "border-[var(--primary)] bg-[var(--primary-soft)] font-semibold text-[var(--primary)]",
      )}>
        <input type="radio" name={nameId} className="sr-only" checked={value === choice} onChange={() => onChange(choice)} />{name}
      </label>)}
    </div>
  </fieldset>;
}

const WIDTH_LABELS = { auto: "Automatic", pair: "Beside next card", full: "Full width" } as const;
const EARNINGS_LABELS = { remember: "Remember last range", week: "This week", thisMonth: "This month", payPeriod: "This pay period" } as const;

function DashboardCardOptions({ card, value, jobs, onClose, onOptions, onCards }: {
  card: CardId;
  value: DashboardConfiguration;
  jobs: PreviewJob[] | null;
  onClose: () => void;
  onOptions: (options: DashboardOptions) => void;
  onCards: (cards: CardId[], message: string) => void;
}) {
  const { cards, options } = value;
  const title = useRef<HTMLHeadingElement>(null);
  const index = cards.indexOf(card);
  const next = cards[index + 1];
  const width = options.widths?.[card] ?? "auto";
  const historyJobs = options.historyJobs ?? [];
  const selectedHistoryJobs = (jobs ?? []).filter((job) => historyJobs.includes(job.id));
  // Move keyboard focus to the options when opened from the preview.
  useEffect(() => { title.current?.focus(); }, []);

  function setWidth(nextWidth: typeof width) {
    const widths = { ...options.widths };
    if (nextWidth === "auto") delete widths[card];
    else widths[card] = nextWidth;
    onOptions({ ...options, widths: Object.keys(widths).length ? widths : undefined });
  }

  function toggleHistoryJob(id: string) {
    const selected = selectedHistoryJobs.map((job) => job.id);
    const ids = selected.includes(id) ? selected.filter((job) => job !== id) : [...selected, id];
    onOptions({ ...options, historyJobs: ids.length ? ids : undefined });
  }

  return <section className="grid gap-3 rounded-xl border bg-[var(--card)] p-3 sm:p-4" aria-label={`${CARD_NAMES[card]} options`}>
    <div className="flex items-center justify-between gap-2">
      <h3 ref={title} tabIndex={-1} className="min-w-0 font-display text-base font-semibold">{CARD_NAMES[card]}</h3>
      <Button type="button" variant="ghost" aria-label="Close card options" onClick={onClose}><X aria-hidden="true" className="size-4" /></Button>
    </div>
    <Options label="Desktop width" choices={CARD_WIDTHS.map((choice) => [choice, WIDTH_LABELS[choice]] as const)} value={width} onChange={setWidth} />
    {width === "pair" && <p className="text-xs text-[var(--muted-foreground)]">{next && options.widths?.[next] !== "full" ? `Pairs with ${CARD_NAMES[next]} when both cards are visible and start the row.` : "Move a card below this one with a width other than Full width to pair them."}</p>}
    {card === "cap" && <Options label="Details" choices={[["compact", "Compact"], ["standard", "Standard"], ["detailed", "By job"]]} value={options.capDetail ?? "standard"} onChange={(detail) => onOptions({ ...options, capDetail: detail === "standard" ? undefined : detail })} />}
    {card === "recent" && <Options label="Shifts shown" choices={[[3, "3 shifts"], [5, "5 shifts"], [10, "10 shifts"]]} value={options.recentCount ?? 5} onChange={(count) => onOptions({ ...options, recentCount: count === 5 ? undefined : count })} />}
    {card === "next" && <Options label="Shifts shown" choices={[[1, "1 shift"], [3, "3 shifts"], [4, "4 shifts"]]} value={options.nextCount ?? 4} onChange={(count) => onOptions({ ...options, nextCount: count === 4 ? undefined : count })} />}
    {card === "earnings" && <Options label="Opening range" choices={EARNINGS_DEFAULTS.map((choice) => [choice, EARNINGS_LABELS[choice]] as const)}
      value={options.earningsDefault ?? "remember"} onChange={(range) => onOptions({ ...options, earningsDefault: range === "remember" ? undefined : range })} />}
    {card === "earnings" && options.earningsDefault === "payPeriod" && <p className="text-xs text-[var(--muted-foreground)]">Choose a job from the Earnings card when several have pay schedules. Without a pay schedule, Earnings opens on This week.</p>}
    {card === "history" && <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">Jobs in the chart</legend>
      {jobs?.length ? <>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{selectedHistoryJobs.length ? `${selectedHistoryJobs.length} selected` : "Showing all active jobs"}</span>
          <Button type="button" variant="ghost" disabled={!historyJobs.length} onClick={() => onOptions({ ...options, historyJobs: undefined })}>Show all jobs</Button>
        </div>
        <div className="max-h-36 overflow-auto border-t">
          {jobs.map((job) => <label key={job.id} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" className="accent-[var(--primary)]"
            checked={historyJobs.includes(job.id)} disabled={!historyJobs.includes(job.id) && selectedHistoryJobs.length >= HISTORY_JOB_LIMIT}
            onChange={() => toggleHistoryJob(job.id)} /><span className="break-words">{job.name}</span></label>)}
        </div>
        <p className="mt-1 text-xs text-[var(--muted-foreground)]">Applies to Monthly history. The weekly cap still counts all jobs.</p>
      </> : <p className="text-sm text-[var(--muted-foreground)]">{jobs ? "Add a job to filter this chart." : "Couldn't load the job list. Reopen Settings to try again."}</p>}
    </fieldset>}
    <div className="flex flex-wrap gap-1.5 border-t pt-3">
      <Button type="button" variant="outline" disabled={index === 0} onClick={() => onCards(placeCard(cards, card, 0), `${CARD_NAMES[card]} moved to the top.`)}>Move to top</Button>
      <Button type="button" variant="ghost" disabled={index === 0} onClick={() => onCards(stepCard(cards, card, -1), `${CARD_NAMES[card]} moved up.`)}>Move up</Button>
      <Button type="button" variant="ghost" disabled={!next} onClick={() => onCards(stepCard(cards, card, 1), `${CARD_NAMES[card]} moved down.`)}>Move down</Button>
      <Button type="button" variant="ghost" disabled={cards.length <= 1} onClick={() => { onClose(); onCards(hideCard(cards, card), `${CARD_NAMES[card]} hidden.`); }}>Hide</Button>
    </div>
  </section>;
}
