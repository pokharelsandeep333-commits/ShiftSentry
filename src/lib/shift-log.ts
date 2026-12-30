import { addLocalDays } from "./day-track";
import type { Display } from "./display-preferences";
import { validDate } from "./calendar-range";
import { paidMinutesWithin, weekStartDateFor } from "./time";
import { weekStartOfLocalDate } from "./week-notes";

/** How far back the log reads, in weeks: five years. Anything older is in the data download. */
export const LOG_WEEKS = 260;

/** Which shifts the log lists: everything, ones still to come, or ones already started. */
export const SHIFT_SHOWS = ["all", "upcoming", "worked"] as const;
export type ShiftShow = (typeof SHIFT_SHOWS)[number];
export type ShiftFilters = { show: ShiftShow; job: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function firstValue(value: unknown) {
  if (Array.isArray(value)) return typeof value[0] === "string" ? value[0] : "";
  return typeof value === "string" ? value : "";
}

/**
 * The log's filters, read the same way from the URL and from the way back from
 * the shift form, so a save lands on the same filtered view. Anything
 * unrecognised means no filter; `job` must look like an id (whether it is one
 * of the viewer's jobs is RLS's business, and a stranger's id just matches
 * nothing).
 */
export function readShiftFilters(get: (name: string) => unknown): ShiftFilters {
  const show = firstValue(get("show"));
  const job = firstValue(get("job"));
  return {
    show: (SHIFT_SHOWS as readonly string[]).includes(show) ? show as ShiftShow : "all",
    job: UUID.test(job) ? job.toLowerCase() : "",
  };
}

export function isFiltered(filters: ShiftFilters) {
  return filters.show !== "all" || filters.job !== "";
}

/** The log by week, by month or by year. */
export const LOG_VIEWS = ["week", "month", "year"] as const;
export type LogView = (typeof LOG_VIEWS)[number];

/** Where someone is in the log: how far it is zoomed out, the week, month or year in front, and the week open inside a month. Empty means now, or none. */
export type LogPlace = { view: LogView; at: string; open: string };
export const LOG_START: LogPlace = { view: "week", at: "", open: "" };

/** The place an address names, read the same way for the page and for the way back from the shift form. A date of another shape means now. */
export function readLogPlace(get: (name: string) => unknown): LogPlace {
  const asked = firstValue(get("view"));
  const view = LOG_VIEWS.find((name) => name === asked) ?? "week";
  const at = firstValue(get("at"));
  const day = view === "week" ? at : view === "month" ? `${at}-01` : `${at}-01-01`;
  return { view, at: validDate(day) ? at : "", open: view === "month" ? validDate(firstValue(get("open"))) ?? "" : "" };
}

/** The log's address for a place and filters, defaults left out, plus any extra flags (`saved`). */
export function shiftLogHref(filters: ShiftFilters, place: LogPlace = LOG_START, extra: Record<string, string> = {}) {
  const params = new URLSearchParams();
  if (place.view !== "week") params.set("view", place.view);
  if (place.at) params.set("at", place.at);
  if (place.open) params.set("open", place.open);
  if (filters.show !== "all") params.set("show", filters.show);
  if (filters.job) params.set("job", filters.job);
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  const query = params.toString();
  return query ? `/shifts?${query}` : "/shifts";
}

/** What the shift actions add to the address they return to, read once by `SavedToast` and then taken off it. */
export const SHIFT_SAVED_FLAGS = ["created", "skipped", "saved", "first"];

/** What a shift action that went back to a page did, for that page's toast. Empty when it did nothing. */
export function shiftSavedMessage(params: Record<string, string | string[] | undefined>) {
  const saved = firstValue(params.saved);
  if (saved === "shift") return "Shift saved";
  const created = Number(firstValue(params.created));
  if (!created) return "";
  const skipped = Number(firstValue(params.skipped));
  if (firstValue(params.first) && !skipped) return created === 1 ? "First shift added. You're all set." : `First ${created} shifts added. You're all set.`;
  const added = created === 1 ? "Shift added" : `${created} shifts added`;
  return skipped ? `${added}. ${skipped} skipped: they clash with an existing shift or a weekly limit.` : added;
}

/**
 * The weeks the log reads, stepped by local date. A week holding a clock change
 * is 167 or 169 hours long, so counting back in blocks of 24 hours lands an
 * hour away from the real start and can leave out a shift near midnight.
 */
export function logWindow(now: Date, timeZone: string, weekStartsOn: number, weeks: number) {
  const currentWeek = weekStartDateFor(now, timeZone, weekStartsOn);
  const firstWeek = addLocalDays(currentWeek, -7 * (weeks - 1));
  return { currentWeek, firstWeek, startsAt: weekStartOfLocalDate(firstWeek, timeZone, weekStartsOn) };
}

/** A week named by its first and last local dates. */
export function weekLabel(display: Pick<Display, "range">, weekStart: string) {
  return display.range(`${weekStart}T12:00:00.000Z`, `${addLocalDays(weekStart, 6)}T12:00:00.000Z`, "UTC");
}

/** PostgREST answers with at most 1,000 rows, so a longer log is read in pages. */
export const SHIFT_PAGE_SIZE = 1000;

/** Every row of a query, page by page. `page` needs a stable order; the first error ends the read. */
export async function readAllPages<Row, Failure>(page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: Failure | null }>, size = SHIFT_PAGE_SIZE): Promise<{ data: Row[]; error: Failure | null }> {
  const rows: Row[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) return { data: [], error };
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < size) return { data: rows, error: null };
  }
}

type LogShift = { starts_at: string; ends_at: string; unpaid_break_minutes: number; net_cents: number | null };

/** The hours a shift is paid for. */
export function shiftMinutes(shift: Pick<LogShift, "starts_at" | "ends_at" | "unpaid_break_minutes">) {
  const [startsAt, endsAt] = [new Date(shift.starts_at), new Date(shift.ends_at)];
  return paidMinutesWithin({ startsAt, endsAt, unpaidBreakMinutes: shift.unpaid_break_minutes }, startsAt, endsAt);
}

/** Not started yet. The same line the Upcoming and Worked filters draw. */
export function isUpcoming(shift: Pick<LogShift, "starts_at">, now: Date) {
  return new Date(shift.starts_at) > now;
}

/**
 * A week's pay, split into what its started shifts earned and what the rest
 * will bring. Null means the week has no shift of that kind, which is not the
 * same as shifts worth nothing.
 */
export function weekPay(shifts: LogShift[], now: Date): { earned: number | null; planned: number | null } {
  const total = (list: LogShift[]) => list.length ? list.reduce((sum, shift) => sum + (shift.net_cents ?? 0), 0) : null;
  return { earned: total(shifts.filter((shift) => !isUpcoming(shift, now))), planned: total(shifts.filter((shift) => isUpcoming(shift, now))) };
}
