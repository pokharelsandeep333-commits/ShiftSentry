"use client";

import { useDisplay } from "@/components/display-provider";
import { useMemo } from "react";
import { DateField, formatDateLabel } from "@/components/ui/date-field";
import { applyEntries, instantOf, partsInZone, withEndTime, withStart, type Entries, type ShiftDateTimeParts, type ShiftSchedule } from "@/components/shifts/schedule-entry";
import { TimeField } from "@/components/shifts/time-field";
import { formatDurationMinutes } from "@/components/shifts/time-parsing";

type ShiftScheduleFieldsProps = {
  startsAt: ShiftDateTimeParts;
  endsAt: ShiftDateTimeParts;
  /** The viewer's IANA zone, so the duration matches what the action stores. */
  timeZone: string;
  /** Text typed and not in the schedule yet (schedule-entry.ts). */
  entries: Entries;
  onEntries: (entries: Entries) => void;
  /** Until the person picks an end date it trails the start, rolling over midnight on its own. Once picked, it stays. */
  endDatePicked: boolean;
  onEndDatePicked: () => void;
  onChange: (next: ShiftSchedule, entries: Entries) => void;
  startError?: string;
  endError?: string;
};

function FieldLabel({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return <label className="field-label text-xs" htmlFor={htmlFor}><span>{children}</span></label>;
}

export function ShiftScheduleFields({ startsAt, endsAt, timeZone, entries, onEntries, endDatePicked, onEndDatePicked, onChange, startError, endError }: ShiftScheduleFieldsProps) {
  const { decimal, formatMinutes, dayLabel, date_format } = useDisplay();
  const schedule = { startsAt, endsAt };
  const now = useMemo(() => partsInZone(new Date(), timeZone), [timeZone]);

  const durationMinutes = useMemo(() => {
    const start = instantOf(startsAt, timeZone);
    const end = instantOf(endsAt, timeZone);
    if (!start || !end) return null;
    const minutes = Math.round((end.getTime() - start.getTime()) / 60_000);
    return minutes > 0 ? minutes : null;
  }, [endsAt, startsAt, timeZone]);

  const durationDisplay = entries.length?.text ?? (durationMinutes === null ? "" : decimal ? formatMinutes(durationMinutes) : formatDurationMinutes(durationMinutes));
  const startProblem = entries.start?.refused || startError;
  const lengthProblem = entries.length?.refused;
  const endProblem = entries.end?.refused || (lengthProblem ? undefined : endError);
  const followsStart = !endDatePicked || !endsAt.date;

  // Every change takes what is typed with it, so a length waiting for a start
  // applies as soon as there is one.
  function change(next: ShiftSchedule, left: Entries = entries) {
    const taken = applyEntries(next, left, { timeZone, endDatePicked });
    onChange(taken.schedule, taken.entries);
  }

  function commit() {
    if (entries.start || entries.end || entries.length) change(schedule);
  }

  function pickEndDate(date: string) {
    onEndDatePicked();
    onChange({ startsAt, endsAt: { ...endsAt, date } }, { ...entries, length: undefined });
  }

  // Whole calendar days between the two dates, so the badge stays honest once
  // the user picks an end date of their own rather than letting it follow.
  const dayOffset = useMemo(() => {
    if (!startsAt.date || !endsAt.date) return 0;
    return Math.round((Date.parse(`${endsAt.date}T00:00:00Z`) - Date.parse(`${startsAt.date}T00:00:00Z`)) / 86_400_000);
  }, [endsAt.date, startsAt.date]);
  const offsetLabel = dayOffset === 1 ? "Next day" : dayOffset ? `${dayOffset > 0 ? "+" : "−"}${Math.abs(dayOffset)} days` : "";

  return <div className="shift-schedule-fields">
    <fieldset className="min-w-0"><legend className="sr-only">Start</legend><div className="shift-schedule-row">
      <div><FieldLabel htmlFor="startsAt-date">Start date</FieldLabel><DateField id="startsAt-date" value={startsAt.date} onChange={(date) => change(withStart(schedule, { ...startsAt, date }, endDatePicked))} today={now.date} ariaLabel="Start date" describedBy={startProblem ? "startsAt-help" : undefined} invalid={Boolean(startProblem) && !entries.start?.refused} compactLabel /></div>
      <div><FieldLabel htmlFor="startsAt-time">Start time</FieldLabel><TimeField id="startsAt-time" value={startsAt.time} draft={entries.start?.text} onDraft={(text) => onEntries({ ...entries, start: { text } })} onCommit={commit} onChange={(time) => change(withStart(schedule, { ...startsAt, time }, endDatePicked), { ...entries, start: undefined })} fallback={now.time} ariaLabel="Start time" describedBy={startProblem ? "startsAt-help" : undefined} invalid={Boolean(startProblem)} /></div>
    </div>{startProblem && <p id="startsAt-help" role="alert" className="mt-2 text-sm font-medium text-[var(--danger)]">{startProblem}</p>}</fieldset>
    <fieldset className="min-w-0"><legend className="sr-only">End</legend><div className="shift-schedule-row">
      <div><FieldLabel htmlFor="endsAt-date">End date</FieldLabel><DateField id="endsAt-date" value={endsAt.date} onChange={pickEndDate} today={now.date} ariaLabel="End date" describedBy={endProblem ? "endsAt-help" : undefined} invalid={Boolean(endProblem) && !entries.end?.refused} compactLabel /></div>
      <div><FieldLabel htmlFor="endsAt-time">End time</FieldLabel><TimeField id="endsAt-time" value={endsAt.time} draft={entries.end?.text} onDraft={(text) => onEntries({ ...entries, end: { text } })} onCommit={commit} onChange={(time) => change(withEndTime(schedule, time, endDatePicked), { ...entries, end: undefined, length: undefined })} fallback={startsAt.time || now.time} ariaLabel="End time" describedBy={endProblem ? "endsAt-help" : undefined} invalid={Boolean(endProblem)} /></div>
    </div>
    {endProblem && <p id="endsAt-help" role="alert" className="mt-2 text-sm font-medium text-[var(--danger)]">{endProblem}</p>}
    {/* One row, so "Next day" appearing never moves what is under it. */}
    <div className="shift-end-notes">
      <details className="shift-duration-shortcut"><summary>Set duration instead</summary><label htmlFor="endsAt-duration" className="sr-only">Length</label><input id="endsAt-duration" value={durationDisplay} placeholder={decimal ? "8.5h" : "8h 30m"} autoComplete="off" inputMode="text" aria-invalid={Boolean(lengthProblem) || undefined} aria-describedby={lengthProblem ? "endsAt-duration-help" : undefined} className="field-control text-sm" onChange={(event) => onEntries({ ...entries, length: { text: event.target.value } })} onBlur={commit} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commit(); } }} /></details>
      {offsetLabel && <p className="shift-date-meta"><span className="font-semibold text-[var(--primary)]">{offsetLabel}</span><span className="shift-date-why"> · {followsStart ? "Follows the start date" : date_format !== "named" && endsAt.date ? dayLabel(endsAt.date) : formatDateLabel(endsAt.date)}</span></p>}
    </div>
    {lengthProblem && <p id="endsAt-duration-help" role="alert" className="mt-2 text-sm font-medium text-[var(--danger)]">{lengthProblem}</p>}
    </fieldset>
  </div>;
}
