"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { Play } from "lucide-react";
import { useDisplay } from "@/components/display-provider";
import { buttonVariants } from "@/components/ui/button";
import { storyHref } from "@/lib/year-story-link";
import { niceAxisTicks } from "@/lib/chart-ticks";
import { upcomingPaychecks } from "@/lib/dashboard-insights";
import type { DashboardOptions } from "@/lib/dashboard-options";
import type { CardId, Display } from "@/lib/display-preferences";
import { formatCents } from "@/lib/earnings";
import { clampMonth, EARNINGS_RANGE_PRESETS, monthKeyLabel, monthRangeForPreset, monthSpanLabel, selectMonths, type EarningsRangePreset } from "@/lib/earnings-range";
import { greetingForDate } from "@/lib/greeting";
import { createLocalPreference } from "@/lib/local-preference";
import { daysBetween, type PayPeriodSummary } from "@/lib/pay-period";
import { combineMonthTotals } from "@/lib/period-totals";
import type { LiveTimer, RunningTimer } from "@/lib/shift-timer";
import { weekEndFor, weekStartFor } from "@/lib/time";
import type { DashboardData, DashboardTotals, MonthlyJobAllocation, PeriodTotals } from "@/lib/types";

/**
 * What the Overview designs share: their figures, remembered choices and
 * wording. The drawing lives in `flow/` (Flow, the default),
 * `classic/` (Classic) and `current-dashboard-view.tsx` (Clean and Bold), so a
 * fix to a figure here reaches all four.
 */

/**
 * `timer` is the viewer's running timer, which the cap card counts as it
 * ticks, as the header meter does. `clock` is the Clock in card's data: the
 * card defaults to the bottom of Overview under the header's #clock link. The
 * demo has no clock. `preview` is the canvas drawing the cards itself.
 */
export type DashboardViewProps = {
  data: DashboardData;
  timer?: LiveTimer | null;
  clock?: { timer: RunningTimer | null; initialJobId: string | null };
  preview?: { cards: CardId[]; options: DashboardOptions; render: (content: Record<CardId, ReactNode>) => ReactNode };
};

/** A clock on its own, which earns nothing until Stop logs it. One on a logged shift counts as that shift. */
export function isClockOnly(timer: LiveTimer | null) {
  return timer !== null && timer.adopted === null;
}

/** The paychecks still to come, for the Payday card, and how each is dated and split. */
export function usePaychecks(periods: PayPeriodSummary[], snapshotAt: string, timeZone: string) {
  const { formatPayDay } = useDisplay();
  const today = formatInTimeZone(snapshotAt, timeZone, "yyyy-MM-dd");
  const [showAll, setShowAll] = useState(false);
  const rows = upcomingPaychecks(periods).map((paycheck) => {
    const days = daysBetween(today, paycheck.payday);
    const earnedCents = paycheck.worked.netCents;
    const toComeCents = paycheck.scheduled.netCents;
    return {
      key: `${paycheck.jobId}-${paycheck.start}`,
      jobName: paycheck.jobName,
      jobColor: paycheck.jobColor,
      date: formatPayDay(paycheck.payday, true),
      when: days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`,
      earnedCents, toComeCents, netCents: earnedCents + toComeCents,
    };
  });
  const [next = null, ...later] = rows;
  const hasDates = periods.some((period) => period.current.payday !== null);
  // A row more is shown rather than a button that would only bring one back.
  const folded = !showAll && later.length > PAYCHECKS_SHOWN + 1;
  return {
    next,
    later: folded ? later.slice(0, PAYCHECKS_SHOWN) : later,
    hiddenCount: folded ? later.length - PAYCHECKS_SHOWN : 0,
    showAll: () => setShowAll(true),
    hasDates,
    emptyNote: hasDates ? "No pay due in an upcoming period." : "Add a payday to a job to see your next paycheck.",
  };
}

/** Paychecks listed after the next one before the rest fold away. */
const PAYCHECKS_SHOWN = 3;

/** How much of a paycheck is already earned, in words beside its amount, so the green and the grey never carry it alone. */
export function PaycheckSplit({ earnedCents, toComeCents }: { earnedCents: number; toComeCents: number }) {
  if (toComeCents <= 0) return <span>earned</span>;
  if (earnedCents <= 0) return <span>to come</span>;
  return <span className="whitespace-nowrap font-medium text-[var(--success-ink)]">{formatCents(earnedCents)} earned</span>;
}

/**
 * A full load of /#clock (the header's timer chip, opened in a new tab) asks
 * for the card before the streamed page has it, so the browser's own anchor
 * jump finds nothing. Go there once it has rendered, and stay with it while the
 * cards above settle: on a phone the month's breakdown joins the chart just
 * after, which left the clock behind the bottom bar. The first touch, key or
 * scroll of the reader's own ends that, and so do two seconds.
 */
export function useClockAnchor(previewing: boolean) {
  useEffect(() => {
    if (previewing || window.location.hash !== "#clock") return;
    const go = () => document.getElementById("clock")?.scrollIntoView({ block: "start", behavior: "instant" });
    go();
    const settling = new ResizeObserver(go);
    settling.observe(document.body);
    const own = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    const stop = () => {
      settling.disconnect();
      window.clearTimeout(timer);
      own.forEach((type) => window.removeEventListener(type, stop));
    };
    const timer = window.setTimeout(stop, 2_000);
    own.forEach((type) => window.addEventListener(type, stop, { passive: true }));
    return stop;
  }, [previewing]);
}

/** On the element around a month chart: only a pointer over one changes how it is read. */
export const MONTH_CHART = { "data-month-chart": "" };

/** A window as wide as a laptop's starts as a mouse: touchscreen laptops say they have none. */
const HOVER_POINTER_QUERY = "((hover: hover) and (pointer: fine)) or (min-width: 64rem)";

/**
 * The media query only describes the browser's idea of the *primary* pointer,
 * and a touch laptop is where that idea goes wrong: some browsers report it as
 * coarse and the chart would sit in tap mode under a mouse. A real event is
 * definitive, so the first one observed overrides the guess -- and keeps
 * following the viewer, so a finger on that same laptop gets the tap readout.
 * Only a pointer on the chart itself counts. The readout is over a hundred
 * pixels tall, so changing on any pointer moved the whole page the first time
 * someone reached for the mouse or scrolled with a finger.
 */
let observedPointerType: "mouse" | "touch" | null = null;
const pointerListeners = new Set<() => void>();

function notePointerType(event: PointerEvent) {
  if (!(event.target instanceof Element && event.target.closest("[data-month-chart]"))) return;
  const next = event.pointerType === "touch" ? "touch" : "mouse";
  if (next === observedPointerType) return;
  observedPointerType = next;
  pointerListeners.forEach((listener) => listener());
}

function subscribeToPointer(listener: () => void) {
  const query = window.matchMedia(HOVER_POINTER_QUERY);
  query.addEventListener("change", listener);
  if (pointerListeners.size === 0) {
    // `pointerover` rather than `pointermove`: it fires once per element
    // crossed instead of once per pixel, and a mouse still declares itself
    // long before it reaches a bar.
    window.addEventListener("pointerover", notePointerType, { passive: true });
    window.addEventListener("pointerdown", notePointerType, { passive: true });
  }
  pointerListeners.add(listener);
  return () => {
    query.removeEventListener("change", listener);
    pointerListeners.delete(listener);
    if (pointerListeners.size === 0) {
      window.removeEventListener("pointerover", notePointerType);
      window.removeEventListener("pointerdown", notePointerType);
    }
  };
}

function readHoverPointer() {
  if (observedPointerType) return observedPointerType === "mouse";
  return window.matchMedia(HOVER_POINTER_QUERY).matches;
}

/**
 * Touch has no hover, so a floating tooltip appears under the finger that
 * summoned it and vanishes the moment the finger lifts. Touch gets a pinned
 * readout below the chart instead; the server snapshot assumes a mouse.
 */
function useHoverPointer() {
  return useSyncExternalStore(subscribeToPointer, readHoverPointer, () => true);
}

/** A job with no deductions configured was reading "−$0.00", which announces a
 *  subtraction that never happened. Nothing taken means no sign. */
export function withheld(cents: number) {
  return cents === 0 ? formatCents(0) : `−${formatCents(cents)}`;
}

/** `lastWeek` is only on the Flow design's switch; the others read it as this week. */
export type DashboardRange = EarningsRangePreset | "payPeriod" | "lastWeek";
type StoredEarningsRange = { preset: DashboardRange; custom: { from: string; to: string } | null };

const DEFAULT_EARNINGS_RANGE: StoredEarningsRange = { preset: "week", custom: null };

function reviveEarningsRange(parsed: unknown): StoredEarningsRange | null {
  if (!parsed || typeof parsed !== "object") return null;
  const value = parsed as Partial<StoredEarningsRange>;
  const preset = value.preset === "payPeriod" || value.preset === "lastWeek" ? value.preset : EARNINGS_RANGE_PRESETS.find((entry) => entry.key === value.preset)?.key;
  if (!preset) return null;
  const custom = value.custom && typeof value.custom.from === "string" && typeof value.custom.to === "string" ? { from: value.custom.from, to: value.custom.to } : null;
  return { preset, custom };
}

const earningsRange = createLocalPreference<StoredEarningsRange>("shiftsentry:earnings-range", DEFAULT_EARNINGS_RANGE, reviveEarningsRange);

/**
 * The remembered range, and whether the client has taken over from the server.
 *
 * localStorage cannot be read while the server renders, so the first paint is
 * always "This week" and the remembered choice arrives on the first client
 * render. `hydrated` exists to re-key the uncontrolled listbox at that moment,
 * which is the only time its internal value can disagree with the store.
 */
function useStoredEarningsRange() {
  const range = useSyncExternalStore(earningsRange.subscribe, earningsRange.read, earningsRange.serverSnapshot);
  const hydrated = useSyncExternalStore(earningsRange.subscribe, () => true, () => false);
  return { range, hydrated, setRange: earningsRange.write };
}

/** What the Earnings card shows for its chosen range, and the picker's choices. */
export function useEarningsRange({ totals, periods, openingRange, preview, clockRunning, lastWeek }: { totals: DashboardTotals; lastWeek?: PeriodTotals; periods: PayPeriodSummary[]; openingRange: NonNullable<DashboardOptions["earningsDefault"]>; preview: boolean; clockRunning: boolean }) {
  const { formatPayPeriod } = useDisplay();
  const months = totals.months;
  const { range: stored, hydrated, setRange } = useStoredEarningsRange();
  const [choice, setChoice] = useState<StoredEarningsRange | null>(null);
  const [periodJob, setPeriodJob] = useState<string>();
  const remember = openingRange === "remember" && !preview;
  const { preset: requested, custom: chosen } = remember ? stored : choice ?? { preset: openingRange === "remember" ? "week" : openingRange, custom: null };
  const period = periods.find((entry) => entry.jobId === periodJob) ?? periods[0];
  const preset = requested === "payPeriod" ? (period ? requested : "week") : !months.length || (requested === "lastWeek" && !lastWeek) ? "week" : requested;
  const worked = preset === "payPeriod" ? period?.current.worked : undefined;
  // A remembered span outlives the data it described: archiving a job moves the
  // first month worked. Months outside the history read as its nearest end, in
  // the pickers and the figures alike.
  const custom = useMemo(() => chosen && months.length ? { from: clampMonth(chosen.from, months), to: clampMonth(chosen.to, months) } : chosen, [chosen, months]);
  const changeRange = remember ? setRange : setChoice;

  const span = useMemo(() => {
    const selection = preset === "week" || preset === "payPeriod" || preset === "lastWeek" ? null : preset === "custom" ? custom : monthRangeForPreset(preset, months);
    if (!selection || !months.length) return null;
    // Ordered here rather than policed at the picker, so choosing an end month
    // before the start one reads as the span between them instead of emptying
    // the card with no way to tell why.
    const [from, to] = selection.from <= selection.to ? [selection.from, selection.to] : [selection.to, selection.from];
    return { from, to };
  }, [custom, months, preset]);

  const summary = useMemo(
    () => preset === "week" ? totals.week : preset === "lastWeek" && lastWeek ? lastWeek : combineMonthTotals(span ? selectMonths(months, span.from, span.to) : []),
    [lastWeek, months, preset, span, totals.week],
  );

  /**
   * The same listbox the From/To pickers use, and deliberately so: Radix's menu
   * carries the portal, floating-ui autoUpdate, scroll lock and focus guards
   * that `premium-select.tsx` documents as the reason Radix Select was dropped,
   * and a range picker is opened far more often than an account menu is.
   *
   * An active custom span replaces the generic label, so the trigger still
   * states the period the figures below it cover.
   */
  const rangeOptions: { value: DashboardRange; label: string }[] = EARNINGS_RANGE_PRESETS
    // With no history every month preset totals zero, which would be six ways
    // of reading the same empty card.
    .filter((entry) => entry.key === "week" || months.length > 0)
    .map((entry) => ({
      value: entry.key,
      label: entry.key === "custom" && preset === "custom" && span ? monthSpanLabel(span.from, span.to) : entry.label,
    }));
  if (periods.length) rangeOptions.splice(1, 0, { value: "payPeriod", label: "This pay period" });

  const description = worked ? `${period.jobName} · ${formatPayPeriod(period.current)}`
    : preset === "week" ? (clockRunning ? "Worked so far. The running clock adds its pay when you stop it." : "Worked so far, including a shift under way.")
    : preset === "lastWeek" ? "Everything you worked last week."
    : !span ? "Nothing has been logged yet."
    : span.from === span.to ? `Everything you worked in ${monthKeyLabel(span.from)}.`
    : `Everything you worked from ${monthKeyLabel(span.from)} to ${monthKeyLabel(span.to)}.`;

  const monthOptions = months.map((month) => ({ value: month.key, label: month.label }));

  function choosePreset(next: DashboardRange) {
    // Opening the custom picker on a blank pair would show zeros; it starts on
    // the last three months, which is the span most people narrow from.
    changeRange({ preset: next, custom: next === "custom" ? custom ?? monthRangeForPreset("last3", months) : custom });
  }
  return {
    monthOptions, period, preset, worked, custom, summary, description, rangeOptions, choosePreset, changeRange, setPeriodJob,
    netCents: worked?.netCents ?? summary.earnings.netCents,
    pickerKey: `${remember && hydrated}-${Boolean(period)}-${Boolean(months.length)}`,
  };
}

export const payPeriodsPreference = createLocalPreference<"open" | "closed">("shiftsentry:pay-periods", "closed", (value) => (value === "open" || value === "closed" ? value : null));

/**
 * Whether the pay periods card is open, and whether it may animate yet.
 *
 * Closed on first use, then remembered per device. Only user interaction
 * animates; hydration restores the preference without a folding animation.
 */
export function usePayPeriodsOpen() {
  const open = useSyncExternalStore(payPeriodsPreference.subscribe, payPeriodsPreference.read, payPeriodsPreference.serverSnapshot) === "open";
  const [canAnimate, setCanAnimate] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setCanAnimate(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return { open, canAnimate, toggle: () => payPeriodsPreference.write(open ? "closed" : "open") };
}

export type MonthBreakdownData = { label: string; rows: { key: string; name: string; color: string; value: number }[]; total: number };

/**
 * One month, split by job, largest share first, with the month's total.
 *
 * Jobs worth nothing that month are dropped rather than listed as zeroes: with
 * nine jobs plus "Other", a stack of three real bars used to come with seven
 * $0.00 rows, and the number the viewer wanted -- what the month came to -- was
 * the one thing they had to work out themselves.
 */
export function breakdownFor(allocation: MonthlyJobAllocation, monthKey: string | null, isEarnings: boolean): MonthBreakdownData | null {
  const month = allocation.months.find((entry) => entry.key === monthKey);
  if (!month) return null;
  const values = isEarnings ? month.netCents : month.loggedMinutes;
  const rows = allocation.series
    .map((series) => ({ key: series.key, name: series.name, color: series.color, value: values[series.key] ?? 0 }))
    .filter((row) => row.value > 0)
    .sort((left, right) => right.value - left.value);

  return { label: month.label, rows, total: rows.reduce((total, row) => total + row.value, 0) };
}

/**
 * The window always spans six months, so someone who started two months ago
 * saw four empty slots and their bars squeezed against the right edge. Months
 * before the first one with any work are dropped; an empty month after it is
 * a real gap and stays. "Any work" counts hours as well as pay, so the months
 * shown do not change when the metric switch does. No work at all leaves
 * nothing, and the card shows its empty state.
 */
function monthsFromFirstWork(months: MonthlyJobAllocation["months"]) {
  const first = months.findIndex((month) => Object.values(month.loggedMinutes).some((value) => value > 0) || Object.values(month.netCents).some((value) => value > 0));
  return first === -1 ? [] : months.slice(first);
}

/**
 * `niceAxisTicks` steps by 1, 2 or 5, and asked for four intervals alone it
 * can end the axis half again above the tallest bar ($1,010 drew to $1,500).
 * Asking for four, five or six and keeping the lowest top caps that at a
 * third, still on round steps and never more than seven ticks.
 * `finer` takes more gridlines when they end at the same top.
 */
function fittedAxisTicks(max: number, unit: number, finer: boolean) {
  let best = niceAxisTicks(max, unit, 4);
  for (const target of [5, 6]) {
    const candidate = niceAxisTicks(max, unit, target);
    const [top, lowest] = [candidate[candidate.length - 1], best[best.length - 1]];
    if (top < lowest || (finer && top === lowest)) best = candidate;
  }
  return best;
}

export type HistoryMetric = "earnings" | "hours";
const historyMetric = createLocalPreference<HistoryMetric>("shiftsentry:history-metric", "earnings", (value) => (value === "earnings" || value === "hours" ? value : null));

/** The history card's figures for the chosen metric, and the month tapped on a phone. */
export function useHistory(allocation: MonthlyJobAllocation, finerTicks = false) {
  const metric = useSyncExternalStore(historyMetric.subscribe, historyMetric.read, historyMetric.serverSnapshot);
  const isEarnings = metric === "earnings";
  const coarsePointer = !useHoverPointer();
  const [pinnedMonthKey, setPinnedMonthKey] = useState<string | null>(null);
  const months = monthsFromFirstWork(allocation.months);
  const monthTotal = (month: (typeof months)[number]) => Object.values(isEarnings ? month.netCents : month.loggedMinutes).reduce((total, value) => total + value, 0);
  const chartData = months.map((month) => ({ label: month.label, monthKey: month.key, ...(isEarnings ? month.netCents : month.loggedMinutes) }));
  // The tallest stack, so the axis can end on a round value just above it.
  const ticks = fittedAxisTicks(Math.max(0, ...months.map(monthTotal)), isEarnings ? 100 : 60, finerTicks);
  // Until a bar is tapped the readout shows the current month, so the panel is
  // never an empty box waiting to be earned.
  const readout = breakdownFor(allocation, pinnedMonthKey ?? allocation.months[allocation.months.length - 1]?.key ?? null, isEarnings);

  function pinMonthAt(index: unknown) {
    const monthIndex = Number(index);
    const monthKey = Number.isInteger(monthIndex) ? months[monthIndex]?.key ?? null : null;
    setPinnedMonthKey((current) => current === monthKey ? null : monthKey);
  }

  return { metric, setMetric: historyMetric.write, isEarnings, coarsePointer, months, chartData, ticks, readout, pinnedMonthKey, pinMonthAt };
}

/** The week every figure is measured in: the viewer's zone and week-start day,
 *  the same `weekStartFor` the totals use, the last day being the instant
 *  before `weekEndFor`'s midnight. */
export function weekRangeLabel({ timeZone, weekStartsOn }: DashboardData["viewer"], snapshotAt: string, display: Display) {
  const now = new Date(snapshotAt);
  const first = weekStartFor(now, timeZone, weekStartsOn);
  const last = new Date(weekEndFor(now, timeZone, weekStartsOn).getTime() - 1);
  return display.range(first, last, timeZone);
}

/** For an account whose jobs are all archived: there is history, so the first steps would be wrong. */
export function ArchivedJobsOnly() {
  return <section aria-labelledby="archived-only-title" className="premium-card rounded-2xl border bg-[var(--card)] p-5 sm:p-6">
    <h2 id="archived-only-title" className="font-display text-lg font-semibold tracking-tight">All your jobs are archived</h2>
    <p className="mt-1.5 max-w-xl text-sm leading-6 text-[var(--muted-foreground)]">Your shifts are still saved. Restore a job to see its hours and pay here again, or add a new one.</p>
    <div className="mt-4 flex flex-wrap gap-2">
      <Link href="/jobs" className={buttonVariants()}>See archived jobs</Link>
      <Link href="/jobs/new" className={buttonVariants({ variant: "outline" })}>Add a job</Link>
    </div>
  </section>;
}

/**
 * The line under the "Overview" heading, which the shell draws: a greeting by
 * first name in the viewer's own zone ("Good afternoon, Sandy."), then today's
 * date there. With no name (the demo), the greeting stands alone.
 */
export function DashboardHeading({ data }: { data: DashboardData }) {
  const { stamp } = useDisplay();
  const { timeZone } = data.viewer;
  const now = new Date(data.snapshotAt);
  const firstName = data.viewer.name?.trim().split(/\s+/)[0];
  const greeting = greetingForDate(now, timeZone);

  return <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-sm leading-6 text-[var(--muted-foreground)] sm:mb-6">
    <p className="min-w-0 [overflow-wrap:anywhere]" title={`Times shown in ${timeZone}`}><span className="font-medium text-[var(--foreground)]">{firstName ? `${greeting}, ${firstName}.` : `${greeting}.`}</span> {stamp(now, timeZone, "EEEE, MMMM d")}</p>
    {data.isDemo && <span>Sample data</span>}
    {data.storyYear && <Link href={storyHref(data.storyYear)} className="press -my-2 inline-flex min-h-11 items-center gap-1.5 font-semibold text-[var(--primary)] outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[var(--primary)] sm:-my-1 sm:min-h-8"><Play aria-hidden="true" className="size-3.5 fill-current" />Your {data.storyYear} in shifts</Link>}
  </div>;
}
