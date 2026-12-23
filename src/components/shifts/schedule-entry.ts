import { fromZonedTime, toZonedTime } from "date-fns-tz";
import { addLocalDays } from "@/lib/day-track";
import { combineShiftDateAndTime } from "@/lib/shift-date-time";
import { parseDurationToMinutes, parseTimeOfDay } from "@/components/shifts/time-parsing";

/**
 * The typed half of the shift form's times. What is in a box is an entry until
 * the schedule takes it; the form submits the schedule with every entry in it,
 * so Save always means what is on screen, whether or not the box has lost
 * focus yet (a tap on a phone does both at once). Pure, so it is tested
 * without a browser.
 */
export type ShiftDateTimeParts = { date: string; time: string };
export type ShiftSchedule = { startsAt: ShiftDateTimeParts; endsAt: ShiftDateTimeParts };

/** Text the schedule has not taken. `refused` says why, once it was tried and could not be read. */
export type Entry = { text: string; refused?: string };
export type Entries = { start?: Entry; end?: Entry; length?: Entry };

export const TIME_HELP = "Enter a time such as 5:30 PM, 530pm, or 17:30.";
const MAX_SHIFT_MINUTES = 24 * 60;

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function partsInZone(instant: Date, timeZone: string): ShiftDateTimeParts {
  const zoned = toZonedTime(instant, timeZone);
  return {
    date: `${zoned.getFullYear()}-${pad(zoned.getMonth() + 1)}-${pad(zoned.getDate())}`,
    time: `${pad(zoned.getHours())}:${pad(zoned.getMinutes())}`,
  };
}

export function instantOf(parts: ShiftDateTimeParts, timeZone: string) {
  const value = combineShiftDateAndTime(parts.date, parts.time);
  return value ? fromZonedTime(value, timeZone) : null;
}

/**
 * The end while the person has not picked its date. It mirrors the start date
 * as soon as there is one, so picking a start fills the end in too. Once both
 * clock times are known a shift may not span more than 24 hours, so an end at
 * or before the start clock can only mean the next calendar day, which keeps
 * an overnight shift a two-field edit.
 */
export function followingEnd(startsAt: ShiftDateTimeParts, endTime: string): ShiftDateTimeParts {
  if (!startsAt.date) return { date: "", time: endTime };
  if (!endTime || !startsAt.time) return { date: startsAt.date, time: endTime };
  return { date: endTime > startsAt.time ? startsAt.date : addLocalDays(startsAt.date, 1), time: endTime };
}

/** A new start, with the end's date following it unless the person picked one. */
export function withStart(schedule: ShiftSchedule, startsAt: ShiftDateTimeParts, endDatePicked: boolean): ShiftSchedule {
  const { endsAt } = schedule;
  return { startsAt, endsAt: endDatePicked && endsAt.date ? endsAt : followingEnd(startsAt, endsAt.time) };
}

/** A new end time, on the picked date or on the one that follows the start. */
export function withEndTime({ startsAt, endsAt }: ShiftSchedule, time: string, endDatePicked: boolean): ShiftSchedule {
  return { startsAt, endsAt: endDatePicked && endsAt.date ? { date: endsAt.date, time } : followingEnd(startsAt, time) };
}

/**
 * Puts every entry into the schedule. One that cannot be read stays behind
 * with the reason, so it is neither dropped nor passed over: the caller shows
 * it and holds Save. The end time and the length say the same thing, so a
 * readable one replaces the other's refused text.
 */
export function applyEntries(schedule: ShiftSchedule, entries: Entries, { timeZone, endDatePicked }: { timeZone: string; endDatePicked: boolean }): { schedule: ShiftSchedule; entries: Entries } {
  const left: Entries = {};
  let next = schedule;

  function take(field: "start" | "end", apply: (time: string) => ShiftSchedule) {
    const entry = entries[field];
    if (!entry) return;
    const time = entry.text.trim() ? parseTimeOfDay(entry.text) : "";
    if (time === null) left[field] = { text: entry.text, refused: TIME_HELP };
    else next = apply(time);
  }

  take("start", (time) => withStart(next, { ...next.startsAt, time }, endDatePicked));
  take("end", (time) => withEndTime(next, time, endDatePicked));

  // An emptied length just shows the current one again.
  const endTaken = Boolean(entries.end && !left.end);
  if (entries.length?.text.trim() && !(endTaken && entries.length.refused)) {
    const { text } = entries.length;
    const minutes = parseDurationToMinutes(text);
    const start = left.start ? null : instantOf(next.startsAt, timeZone);
    if (minutes === null || minutes <= 0 || minutes > MAX_SHIFT_MINUTES) left.length = { text, refused: "Enter a length between 1 minute and 24h, such as 8h 30m." };
    else if (!start) left.length = { text, refused: "Choose the start date and time first." };
    else {
      next = { startsAt: next.startsAt, endsAt: partsInZone(new Date(start.getTime() + minutes * 60_000), timeZone) };
      delete left.end;
    }
  }

  return { schedule: next, entries: left };
}

export type ScheduleProblem = { field: "startsAt" | "endsAt"; message: string };

/** Why this cannot be saved, in the order the fields are read, or null. */
export function scheduleProblem({ schedule, entries }: { schedule: ShiftSchedule; entries: Entries }): ScheduleProblem | null {
  if (entries.start) return { field: "startsAt", message: entries.start.refused ?? TIME_HELP };
  const start = combineShiftDateAndTime(schedule.startsAt.date, schedule.startsAt.time);
  if (!start) return { field: "startsAt", message: "Enter a valid start date and time." };
  const unread = entries.end ?? entries.length;
  if (unread) return { field: "endsAt", message: unread.refused ?? TIME_HELP };
  const end = combineShiftDateAndTime(schedule.endsAt.date, schedule.endsAt.time);
  if (!end) return { field: "endsAt", message: "Enter a valid end date and time." };
  return end <= start ? { field: "endsAt", message: "End time must be after start time." } : null;
}
