import { addLocalDays } from "@/lib/day-track";
import { combineShiftDateAndTime } from "@/lib/shift-date-time";
import { exactInstant, localReading, localToInstant } from "@/lib/time";
import { parseDurationToMinutes, parseTimeOfDay } from "@/components/shifts/time-parsing";

/**
 * The typed half of the shift form's times. What is in a box is an entry until
 * the schedule takes it; the form submits the schedule with every entry in it,
 * so Save always means what is on screen, whether or not the box has lost
 * focus yet (a tap on a phone does both at once). Pure, so it is tested
 * without a browser.
 */
/**
 * `exact` is the instant these were read from, kept beside them when the
 * reading alone could mean another one (`exactInstant`): the second 1:30 AM of
 * the night the clocks go back. It rides along through every change, because it
 * only counts while the date and time still read as it does.
 */
export type ShiftDateTimeParts = { date: string; time: string; exact?: string };
export type ShiftSchedule = { startsAt: ShiftDateTimeParts; endsAt: ShiftDateTimeParts };

/** Text the schedule has not taken. `refused` says why, once it was tried and could not be read. */
export type Entry = { text: string; refused?: string };
export type Entries = { start?: Entry; end?: Entry; length?: Entry };

export const TIME_HELP = "Enter a time such as 5:30 PM, 530pm, or 17:30.";
const MAX_SHIFT_MINUTES = 24 * 60;

export function partsInZone(instant: Date, timeZone: string): ShiftDateTimeParts {
  const [date, time] = localReading(instant, timeZone).split("T");
  const exact = exactInstant(instant, timeZone);
  return exact ? { date, time, exact } : { date, time };
}

export function instantOf(parts: ShiftDateTimeParts, timeZone: string) {
  const value = combineShiftDateAndTime(parts.date, parts.time);
  return value ? localToInstant(value, timeZone, parts.exact) : null;
}

/** Whole minutes from start to end as the server will store them; zero or less when the end is not after the start. Null until both are set. */
export function minutesBetween({ startsAt, endsAt }: ShiftSchedule, timeZone: string) {
  const start = instantOf(startsAt, timeZone);
  const end = instantOf(endsAt, timeZone);
  return start && end ? Math.floor((end.getTime() - start.getTime()) / 60_000) : null;
}

/** The start and end the clocks skip that night, each with the time it is saved as. Empty on every other night. */
export function skippedTimes({ startsAt, endsAt }: ShiftSchedule, timeZone: string) {
  return [startsAt, endsAt].flatMap((parts) => {
    const instant = instantOf(parts, timeZone);
    if (!instant || localReading(instant, timeZone) === combineShiftDateAndTime(parts.date, parts.time)) return [];
    return [{ time: parts.time, becomes: partsInZone(instant, timeZone).time }];
  });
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
  return { startsAt, endsAt: endDatePicked && endsAt.date ? endsAt : { ...endsAt, ...followingEnd(startsAt, endsAt.time) } };
}

/** A new end time, on the picked date or on the one that follows the start. */
export function withEndTime({ startsAt, endsAt }: ShiftSchedule, time: string, endDatePicked: boolean): ShiftSchedule {
  return { startsAt, endsAt: { ...endsAt, ...(endDatePicked && endsAt.date ? { time } : followingEnd(startsAt, time)) } };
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
export function scheduleProblem({ schedule, entries }: { schedule: ShiftSchedule; entries: Entries }, timeZone: string): ScheduleProblem | null {
  if (entries.start) return { field: "startsAt", message: entries.start.refused ?? TIME_HELP };
  if (!instantOf(schedule.startsAt, timeZone)) return { field: "startsAt", message: "Enter a valid start date and time." };
  const unread = entries.end ?? entries.length;
  if (unread) return { field: "endsAt", message: unread.refused ?? TIME_HELP };
  const minutes = minutesBetween(schedule, timeZone);
  if (minutes === null) return { field: "endsAt", message: "Enter a valid end date and time." };
  return minutes <= 0 ? { field: "endsAt", message: "End time must be after start time." } : null;
}
