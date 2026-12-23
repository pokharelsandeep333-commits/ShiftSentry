import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { weekStartFor } from "./time";

/**
 * Week notes are keyed on the local date their week starts on (`week_notes.
 * week_start`), the same week `weekStartFor` draws in the shift log.
 *
 * Changing the profile's week-start day moves every boundary, so a note saved
 * under the old start date no longer sits on one. It is shown in the new week
 * that holds the middle of its old one, which is the week it shares the most
 * days with. That also brings a note back to where it was when the day is
 * changed back. Two notes can end up in one week after several changes, so the
 * week shows both; saving writes the new key and deletes the old rows
 * (saveWeekNote), which leaves one note on the new grid.
 */
export type WeekNote = { id: string; week_start: string; body: string };

/** Matches `week_notes.body`'s check. Lives here, not in validation.ts, so the client editor can count against it without bundling Zod. */
export const WEEK_NOTE_MAX = 2000;
/** What a week shows. `legacyIds` are the rows saved under another week-start day, which saving replaces. */
export type WeekNoteMatch = { body: string; legacyIds: string[] };

/** Days from a week's first to its middle one. */
const MIDDLE = 3;

/** `YYYY-MM-DD` of the local day the week holding `instant` starts on. */
export function weekStartDate(instant: Date, timeZone: string, weekStartsOn: number) {
  return formatInTimeZone(weekStartFor(instant, timeZone, weekStartsOn), timeZone, "yyyy-MM-dd");
}

/**
 * The instant the week holding a local date starts. Read at local noon, which
 * no daylight-saving change can move to another day.
 */
export function weekStartOfLocalDate(date: string, timeZone: string, weekStartsOn: number) {
  return weekStartFor(fromZonedTime(`${date}T12:00:00`, timeZone), timeZone, weekStartsOn);
}

/** Days are compared as strings; noon UTC keeps the arithmetic off any boundary. */
function addDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** The local date starting the week a note is shown in, under the week-start day in use now. */
export function weekStartOfNote(note: Pick<WeekNote, "week_start">, weekStartsOn: number) {
  const middle = addDays(note.week_start, MIDDLE);
  const weekday = new Date(`${middle}T12:00:00.000Z`).getUTCDay();
  return addDays(middle, -((weekday - weekStartsOn + 7) % 7));
}

/** The earliest `week_start` that can still be shown in the week starting `weekStart`. */
export function earliestNoteDate(weekStart: string) {
  return addDays(weekStart, -MIDDLE);
}

/** The note for the week starting `weekStart`: the one saved on that date first, then any whose week has its middle there. */
export function noteForWeek(notes: WeekNote[], weekStart: string): WeekNoteMatch | null {
  const last = addDays(weekStart, 6 - MIDDLE);
  const held = notes.filter((note) => note.week_start >= earliestNoteDate(weekStart) && note.week_start <= last)
    .sort((a, b) => Number(b.week_start === weekStart) - Number(a.week_start === weekStart) || a.week_start.localeCompare(b.week_start));
  if (!held.length) return null;
  return {
    body: [...new Set(held.map((note) => note.body))].join("\n\n"),
    legacyIds: held.filter((note) => note.week_start !== weekStart).map((note) => note.id),
  };
}

/** Whether a `YYYY-MM-DD` is a real date that starts a week under `weekStartsOn`. */
export function isWeekStart(date: string, weekStartsOn: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const value = new Date(`${date}T12:00:00.000Z`);
  return !Number.isNaN(value.getTime()) && value.toISOString().slice(0, 10) === date && value.getUTCDay() === weekStartsOn;
}
