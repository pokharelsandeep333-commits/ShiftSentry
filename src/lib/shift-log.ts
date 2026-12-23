import { addLocalDays } from "./day-track";
import type { Display } from "./display-preferences";
import { paidMinutesWithin, weekStartDateFor } from "./time";
import { weekStartOfLocalDate } from "./week-notes";

/** Weeks loaded per page of the shift log. "Load older weeks" adds another batch. */
export const WEEKS_PER_PAGE = 8;

/** Roughly five years, so a hand-edited `?weeks=` cannot ask for an unbounded scan. */
export const MAX_WEEKS = 260;

/**
 * How far back the log is showing. The page reads it from the query string,
 * `deleteShift` from a hidden field, and the way back from the shift form
 * (`returnTarget`) from the page's address. All clamp identically, so a
 * hand-edited value cannot widen the scan by any of them.
 */
export function clampWeeks(value: unknown) {
  const requested = Number(value);
  return Number.isFinite(requested) ? Math.min(Math.max(Math.trunc(requested), WEEKS_PER_PAGE), MAX_WEEKS) : WEEKS_PER_PAGE;
}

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
 * The log's filters, read the same way from the URL, from `deleteShift`'s hidden
 * fields and from the way back from the shift form, so a delete or a save lands
 * on the same filtered view. Anything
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

/** The log's address for a depth and filters, defaults left out, plus any extra flags (`saved`). */
export function shiftLogHref(weeks: number, filters: ShiftFilters, extra: Record<string, string> = {}) {
  const params = new URLSearchParams();
  if (weeks !== WEEKS_PER_PAGE) params.set("weeks", String(weeks));
  if (filters.show !== "all") params.set("show", filters.show);
  if (filters.job) params.set("job", filters.job);
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  const query = params.toString();
  return query ? `/shifts?${query}` : "/shifts";
}

/** What the shift actions add to the address they return to, read once by `SavedToast` and then taken off it. */
export const SHIFT_SAVED_FLAGS = ["created", "skipped", "saved"];

/** What a shift action that went back to a page did, for that page's toast. Empty when it did nothing. */
export function shiftSavedMessage(params: Record<string, string | string[] | undefined>) {
  const saved = firstValue(params.saved);
  if (saved === "shift") return "Shift saved";
  if (saved === "shift-deleted") return "Shift deleted";
  if (saved === "series-stopped") return "Repeating event removed. Google sync won’t add it again.";
  const created = Number(firstValue(params.created));
  if (!created) return "";
  const added = created === 1 ? "Shift added" : `${created} shifts added`;
  const skipped = Number(firstValue(params.skipped));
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

/** `key` is the instant the week starts, which is what the open or closed state is remembered under; `weekStart` is its local date. */
export type WeekGroup<Shift extends LogShift> = { key: string; weekStart: string; shifts: Shift[]; minutes: number };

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
 * Group by the week a shift *starts* in, honouring the profile's `week_starts_on`.
 * An overnight shift crossing the boundary counts wholly to its starting week --
 * unlike the dashboard, which splits minutes across days, this list exists to
 * find a shift again, and one appearing under two weeks would be worse than one
 * appearing slightly early.
 *
 * `extraWeeks` are local week starts to list even without shifts, so they can
 * carry a note.
 */
export function groupByWeek<Shift extends LogShift>(shifts: Shift[], timeZone: string, weekStartsOn: number, extraWeeks: string[]) {
  const groups = new Map<string, WeekGroup<Shift>>();
  const groupFor = (weekStart: string) => {
    const existing = groups.get(weekStart);
    if (existing) return existing;
    const group: WeekGroup<Shift> = { key: weekStartOfLocalDate(weekStart, timeZone, weekStartsOn).toISOString(), weekStart, shifts: [], minutes: 0 };
    groups.set(weekStart, group);
    return group;
  };

  for (const shift of shifts) {
    const group = groupFor(weekStartDateFor(new Date(shift.starts_at), timeZone, weekStartsOn));
    group.shifts.push(shift);
    group.minutes += shiftMinutes(shift);
  }
  extraWeeks.forEach(groupFor);

  return [...groups.values()];
}

/**
 * The order the log reads in: this week, then the weeks ahead with the nearest
 * first, then the weeks behind with the latest first. Both lists therefore
 * start with the week next to this one.
 */
export function arrangeWeeks<Group extends { weekStart: string }>(groups: Group[], currentWeek: string) {
  const byDate = [...groups].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  return {
    current: byDate.find((group) => group.weekStart === currentWeek) ?? null,
    ahead: byDate.filter((group) => group.weekStart > currentWeek),
    earlier: byDate.filter((group) => group.weekStart < currentWeek).reverse(),
  };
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
