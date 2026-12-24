import { formatInTimeZone } from "date-fns-tz";
import { formatMinutes } from "./utils";
import { formatPayDay, formatPayPeriod, lastDayOf, type PayPeriod } from "./pay-period";
import type { CardWidths } from "./dashboard-options";

export const DATE_FORMATS = ["named", "mdy", "dmy", "iso"] as const;
export const TIME_FORMATS = ["12h", "24h"] as const;
export const HOURS_FORMATS = ["duration", "decimal"] as const;
export const CARDS = ["cap", "climb", "next", "payday", "earnings", "history", "periods", "recent", "clock"] as const;
export type CardId = typeof CARDS[number];

export type Formats = {
  date_format: typeof DATE_FORMATS[number];
  time_format: typeof TIME_FORMATS[number];
  hours_format: typeof HOURS_FORMATS[number];
};
export const DEFAULT_FORMATS: Formats = { date_format: "named", time_format: "12h", hours_format: "duration" };
type StoredFormats = Partial<Record<keyof Formats, string>>;

function known<T extends string>(options: readonly T[], text?: string) {
  return options.find((option) => option === text) ?? options[0];
}

export function formatsFor(profile: StoredFormats): Formats {
  return {
    date_format: known(DATE_FORMATS, profile.date_format),
    time_format: known(TIME_FORMATS, profile.time_format),
    hours_format: known(HOURS_FORMATS, profile.hours_format),
  };
}

export function cardsFor(saved?: string[]): CardId[] {
  return saved?.length && new Set(saved).size === saved.length && saved.every((id): id is CardId => CARDS.some((card) => card === id))
    ? saved : [...CARDS];
}

export function moveCard(cards: CardId[], index: number, step: -1 | 1) {
  const next = index + step;
  if (!cards[index] || !cards[next]) return cards;
  const result = [...cards];
  [result[index], result[next]] = [result[next], result[index]];
  return result;
}

/**
 * Puts `id` at `index` of the shown cards, taking it from wherever it was, or
 * from the hidden tray when it was not shown. The index is clamped, so a drop
 * past the last card lands at the end. Never mutates `cards`.
 */
export function placeCard(cards: CardId[], id: CardId, index: number) {
  const rest = cards.filter((card) => card !== id);
  const at = Math.max(0, Math.min(Math.round(index), rest.length));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** Takes `id` off Overview. The last shown card stays: Overview keeps one. */
export function hideCard(cards: CardId[], id: CardId) {
  return cards.length > 1 && cards.includes(id) ? cards.filter((card) => card !== id) : cards;
}

/** Moves a shown card one place earlier (-1) or later (1) in reading order. */
export function stepCard(cards: CardId[], id: CardId, step: -1 | 1) {
  return moveCard(cards, cards.indexOf(id), step);
}

/** The Overview designs, in the order Settings lists them. */
export const DESIGNS = ["classic", "clean", "bold", "flow"] as const;
export type DashboardDesign = typeof DESIGNS[number];
/** What Overview shows until the viewer picks a design. */
export const DEFAULT_DESIGN: DashboardDesign = "classic";

const PAIRS: [CardId, CardId][] = [["cap", "climb"], ["next", "payday"], ["earnings", "history"]];
const CLASSIC_PAIRS: [CardId, CardId][] = [["climb", "next"], ["climb", "payday"], ["next", "payday"], ["earnings", "history"]];
/** Flow stacks its cards in one column; only these two share its side column. */
const FLOW_PAIRS: [CardId, CardId][] = [["next", "payday"], ["payday", "next"]];

// Preserve the paired desktop rows when adjacent. Every other arrangement
// flows in the chosen reading order, including when cards are unavailable.
export function dashboardRows(saved: CardId[], hasPeriods: boolean, hasClock: boolean, running: boolean, widths: CardWidths = {}, design = DEFAULT_DESIGN) {
  const ids = saved.filter((id) => (id !== "periods" || hasPeriods) && (id !== "clock" || hasClock));
  if (running && hasClock && !ids.includes("clock")) ids.unshift("clock");
  const pairs = design === "classic" ? CLASSIC_PAIRS : design === "flow" ? FLOW_PAIRS : PAIRS;
  const rows: CardId[][] = [];
  for (let index = 0; index < ids.length;) {
    const id = ids[index];
    const next = ids[index + 1];
    const row = [id];
    const auto = (card: CardId) => !widths[card] || widths[card] === "auto";
    if (next && widths[id] === "pair" && widths[next] !== "full") {
      row.push(next);
    } else if (next && auto(id) && auto(next) && pairs.some(([first, second]) => id === first && next === second)) {
      row.push(next);
      // The classic rail stacks Payday under Next shift, beside the pay forecast.
      const following = ids[index + 2];
      if (id === "climb" && next === "next" && following === "payday" && auto(following)) row.push(following);
    }
    rows.push(row);
    index += row.length;
  }
  return rows;
}

// Only the standard month/day labels are localized. ISO keys and isolated
// day or month tokens used for calendar tiles pass through unchanged.
const numericDate = { mdy: "MM/dd/yyyy", dmy: "dd/MM/yyyy", iso: "yyyy-MM-dd" };

/** Display labels only. Date arithmetic, submitted values and CSV stay canonical. */
export function displayFor(profile: StoredFormats) {
  const formats = formatsFor(profile);
  const date = formats.date_format;
  const is24 = formats.time_format === "24h";
  const decimal = formats.hours_format === "decimal";
  function stamp(value: string | Date, zone: string, pattern: string) {
    const clock = is24 ? pattern.replace("h:mm a", "HH:mm").replace("h a", "HH:mm") : pattern;
    const label = date === "named" ? clock : clock.replace(/MMMM? d(, yyyy)?/, numericDate[date]);
    return formatInTimeZone(value, zone, label);
  }
  function dayLabel(day: string, pattern = "MMM d, yyyy") {
    return stamp(day + "T12:00:00Z", "UTC", pattern);
  }
  function range(start: string | Date, end: string | Date, zone: string) {
    const compact = date === "named" && stamp(start, zone, "yyyy-MM") === stamp(end, zone, "yyyy-MM");
    return stamp(start, zone, "MMM d") + " – " + stamp(end, zone, compact ? "d" : "MMM d");
  }
  return {
    ...formats, is24, decimal, stamp, dayLabel, range,
    formatMinutes: (minutes: number) => decimal ? Number((Math.max(0, minutes) / 60).toFixed(2)) + "h" : formatMinutes(minutes),
    formatPayDay: (day: string, weekday = false) => date === "named" ? formatPayDay(day, weekday) : dayLabel(day, weekday ? "EEE, MMM d" : "MMM d"),
    formatPayPeriod: (period: PayPeriod, year = false) => date === "named" ? formatPayPeriod(period, year) : dayLabel(period.start) + " – " + dayLabel(lastDayOf(period)),
  };
}
export type Display = ReturnType<typeof displayFor>;
