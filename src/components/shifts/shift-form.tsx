"use client";

import { useDisplay } from "@/components/display-provider";
import { useActionState, useMemo, useState, type CSSProperties } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { ClockArrowUp, History, NotebookPen, Timer } from "lucide-react";
import { createShift, updateShift, type ShiftActionState } from "@/app/actions/work";
import Link from "next/link";
import { Button, PendingLabel, buttonVariants } from "@/components/ui/button";
import { CalendarClashNotice } from "@/components/shifts/calendar-clash-notice";
import { UnpaidBreakField } from "@/components/shifts/unpaid-break-field";
import { DayTrack } from "@/components/shifts/day-track";
import { LimitCheckNotice, isNearLimit, useLimitCheck, type LimitCheck } from "@/components/shifts/limit-check-notice";
import { ShiftScheduleFields } from "@/components/shifts/date-time-picker";
import { applyEntries, instantOf, minutesBetween, scheduleProblem, skippedTimes, type Entries, type ScheduleProblem, type ShiftDateTimeParts, type ShiftSchedule } from "@/components/shifts/schedule-entry";
import { useActionForm } from "@/components/ui/use-action-form";
import { calculateEarnings, repeatPayEstimate, formatCents, type DeductionSnapshot, type PaySnapshot } from "@/lib/earnings";
import { RETURN_PARAM } from "@/lib/return-path";
import { keepForm, type SaveFailure } from "@/lib/save-failure";
import { combineShiftDateAndTime, parseShiftDateTimeInput } from "@/lib/shift-date-time";
import { breakThatFits } from "@/lib/time";
import { CanWait, GuideTip, useGuideStep } from "@/components/guide/guide";
import { UNPAID_BREAK_TOO_LONG, unpaidBreakLabel } from "@/lib/unpaid-break";
import { addLocalDays, minuteOf, scheduleOf, selectionOf, weekStartDate, type Selection } from "@/lib/day-track";

type ShiftField = "startsAt" | "endsAt";

export type ShiftFormJob = {
  id: string;
  name: string;
  color: string;
  archived?: boolean;
  hourlyRateCents: number;
  taxRateBasisPoints: number;
  deductions: DeductionSnapshot[];
  usualUnpaidBreakMinutes: number;
};

type ShiftFormProps = {
  mode: "create" | "edit";
  jobs: ShiftFormJob[];
  /** The viewer's IANA zone, so the preview measures the same span the action will store. */
  timeZone: string;
  initialShift?: {
    /** Present when editing; a duplicate prefills every field but the id. */
    id?: string;
    jobId: string;
    startsAt: string;
    endsAt: string;
    /** The instants behind those times, when the times alone could mean others (`exactInstant`). */
    startsAtExact?: string;
    endsAtExact?: string;
    /** The unpaid break it has. Left out when nothing says, and the job's usual one is filled in. */
    unpaidBreakMinutes?: number;
    notes: string | null;
    /** When editing, the shift's `updated_at` as opened, so Save notices that it changed since. */
    version?: string;
    /** What this shift was actually worked at. Absent when duplicating into a new shift. */
    paySnapshot?: PaySnapshot;
  };
  /** True when the viewer has a Google Calendar connected: check the span for clashes. */
  calendarCheck?: boolean;
  initialDate?: string;
  initialJobId?: string;
  /** The local start and end ("HH:mm") of each job's most recent shift, and its unpaid break, for "Same as last time". */
  lastTimes?: Record<string, LastTimes>;
  /** The profile's week-start day (0 = Sunday), so the day tiles show the weeks the caps count. */
  weekStartsOn: number;
  /** Opened from a running timer (`timerEditorHref`): saving logs it (or, editing, updates the shift it adopted) and stops that timer. */
  timerStartedAt?: string;
  /** The page the form was opened from (`returnTarget`): Save and Cancel go back to it. */
  returnTo: string;
  /** The account's first shift: the page it goes back to says so. */
  first?: boolean;
};

export type LastTimes = { start: string; end: string; unpaidBreakMinutes: number };

const emptyShiftActionState: ShiftActionState = { message: "", field: null };
const lostShift = ({ message }: SaveFailure): ShiftActionState => ({ message, field: null });
const saveNewShift = keepForm(createShift, lostShift);
const saveEditedShift = keepForm(updateShift, (failure, form) => ({ ...lostShift(failure), version: String(form.get("version") ?? "") || undefined }));

function partsFromValue(value: string | undefined, exact?: string): ShiftDateTimeParts {
  const parsed = value ? parseShiftDateTimeInput(value) : null;
  return parsed ? { date: parsed.date, time: parsed.time, exact } : { date: "", time: "" };
}

function fieldMessage(problem: ScheduleProblem | null, state: ShiftActionState, dismissServerMessage: boolean, field: ShiftField) {
  if (problem?.field === field) return problem.message;
  if (!dismissServerMessage && state.field === field) return state.message;
  return undefined;
}

/** "14:30" as "2:30 PM". */
function clockLabel(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

/** The local date after a "yyyy-MM-dd" one, at UTC noon like the rest of the date arithmetic. */
function nextDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1, 12)).toISOString().slice(0, 10);
}

export function ShiftForm({ mode, jobs, timeZone, initialShift, initialDate, initialJobId, calendarCheck = false, lastTimes = {}, weekStartsOn, timerStartedAt, returnTo, first = false }: ShiftFormProps) {
  const saveTip = useGuideStep("shift", "save");
  const { is24 } = useDisplay();
  // A new, blank shift starts on today: the track needs a day to draw.
  const initialStart = initialShift ? partsFromValue(initialShift.startsAt, initialShift.startsAtExact) : { date: initialDate ?? formatInTimeZone(new Date(), timeZone, "yyyy-MM-dd"), time: "" };
  const initialEnd = initialDate && !initialShift ? { date: initialDate, time: "" } : partsFromValue(initialShift?.endsAt, initialShift?.endsAtExact);
  // Read once at render: the compiler cannot verify a memo whose dependency is
  // reached through an optional chain.
  const storedSnapshot = initialShift?.paySnapshot;
  const storedJobId = initialShift?.jobId;
  const [startsAt, setStartsAt] = useState(initialStart);
  const [endsAt, setEndsAt] = useState(initialEnd);
  // What is typed in the time boxes and not in the schedule yet.
  const [entries, setEntries] = useState<Entries>({});
  const [endDatePicked, setEndDatePicked] = useState(false);
  const [jobId, setJobId] = useState(initialShift?.jobId ?? initialJobId ?? jobs[0]?.id ?? "");
  // The break picked for this shift, by hand or because it had one already.
  // Until then it is the job's usual one, on a shift long enough for it.
  const [pickedBreak, setPickedBreak] = useState(initialShift?.unpaidBreakMinutes ?? null);
  const [breakFromLast, setBreakFromLast] = useState(false);
  const [repeatWeeks, setRepeatWeeks] = useState(1);
  const [submissionProblem, setSubmissionProblem] = useState<ScheduleProblem | null>(null);
  const [dismissedState, setDismissedState] = useState<ShiftActionState | null>(null);
  const action = mode === "create" ? saveNewShift : saveEditedShift;
  const [state, formAction, pending] = useActionState(action, emptyShiftActionState);
  const submit = useActionForm(formAction);
  const dismissServerMessage = dismissedState === state;
  // Once a Save has said what the shift became, the next one is about that.
  const [seenVersion, setSeenVersion] = useState(initialShift?.version);
  if (state.version && state.version !== seenVersion) setSeenVersion(state.version);

  // Measured through the viewer's zone, so an overnight shift across a clock
  // change previews the same span the server stores.
  const pickedMinutes = useMemo(() => minutesBetween({ startsAt, endsAt }, timeZone), [endsAt, startsAt, timeZone]);

  // The end date is freely pickable, so the 24-hour ceiling the action and the
  // `enforce_shift_weekly_limits` trigger both enforce is now reachable here.
  const intervalProblem = useMemo(() => {
    if (pickedMinutes === null) return null;
    if (pickedMinutes <= 0) return { field: "endsAt" as const, message: "End time must be after start time." };
    return pickedMinutes > 24 * 60 ? { field: "endsAt" as const, message: "A shift cannot be longer than 24 hours." } : null;
  }, [pickedMinutes]);
  const activeProblem = intervalProblem ?? submissionProblem;

  // The same span the server will store, as UTC instants, for the calendar check.
  const span = useMemo(() => {
    const start = instantOf(startsAt, timeZone);
    const end = instantOf(endsAt, timeZone);
    if (!start || !end || intervalProblem) return null;
    return { startsAt: start.toISOString(), endsAt: end.toISOString() };
  }, [endsAt, intervalProblem, startsAt, timeZone]);

  // The picker's wall-clock times, which the limit check turns into repeats the way createShift does.
  const localSpan = span ? { start: combineShiftDateAndTime(startsAt.date, startsAt.time), end: combineShiftDateAndTime(endsAt.date, endsAt.time) } : null;

  const usualBreak = jobs.find((job) => job.id === jobId)?.usualUnpaidBreakMinutes ?? 0;
  const unpaidBreakMinutes = pickedBreak ?? (pickedMinutes !== null && pickedMinutes > 0 ? breakThatFits(usualBreak, pickedMinutes) : usualBreak);
  const breakTooLong = pickedMinutes !== null && pickedMinutes > 0 && unpaidBreakMinutes > 0 && pickedMinutes <= unpaidBreakMinutes;

  const preview = useMemo(() => {
    const minutes = pickedMinutes === null ? 0 : pickedMinutes - unpaidBreakMinutes;
    const job = jobs.find((candidate) => candidate.id === jobId);
    if (minutes <= 0 || !job) return null;
    // An existing shift keeps the rate it was worked at, so quoting the job's
    // current rate here would preview a figure the server is not going to save.
    // Moving the shift to another job is the case that does re-read the job.
    const snapshot = storedSnapshot && jobId === storedJobId
      ? storedSnapshot
      : { hourlyRateCents: job.hourlyRateCents, taxRateBasisPoints: job.taxRateBasisPoints, deductions: job.deductions };
    const pay = calculateEarnings(minutes, snapshot);
    return { minutes, pay, snapshot };
  }, [jobId, jobs, pickedMinutes, storedJobId, storedSnapshot, unpaidBreakMinutes]);

  function markEdited() {
    setSubmissionProblem(null);
    setDismissedState(state);
  }

  // Without `left`, both times were just picked another way (the track, "Same
  // as last time"), which replaces anything half typed.
  function updateSchedule(next: ShiftSchedule, left: Entries = {}) {
    markEdited();
    // Over the old ones, so a time set back to what it was still means the same instant.
    setStartsAt({ ...startsAt, ...next.startsAt });
    setEndsAt({ ...endsAt, ...next.endsAt });
    setEntries(left);
  }

  // What Save sends: the schedule with everything typed in it.
  const typed = applyEntries({ startsAt, endsAt }, entries, { timeZone, endDatePicked });

  // "Same as last time": the job's usual hours on the date already picked, or
  // today. An end at or before the start is the next morning, as on a night shift.
  const last = mode === "create" ? lastTimes[jobId] : undefined;
  const lastApplied = last && startsAt.time === last.start && endsAt.time === last.end;
  function applyLastTimes() {
    if (!last) return;
    const date = startsAt.date || formatInTimeZone(new Date(), timeZone, "yyyy-MM-dd");
    updateSchedule({ startsAt: { date, time: last.start }, endsAt: { date: last.end <= last.start ? nextDate(date) : date, time: last.end } });
    if (last.unpaidBreakMinutes) { setPickedBreak(last.unpaidBreakMinutes); setBreakFromLast(true); }
  }

  function pickJob(id: string) {
    markEdited();
    setJobId(id);
    // The other job's last break says nothing about this one.
    if (breakFromLast) { setPickedBreak(null); setBreakFromLast(false); }
  }

  function pickBreak(minutes: number) {
    markEdited();
    setPickedBreak(minutes);
    setBreakFromLast(false);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    // A press on Save leaves focus in the box being typed in (see the button).
    // It ends here, which also puts a phone's keyboard away.
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused !== (event.nativeEvent as SubmitEvent).submitter && event.currentTarget.contains(focused)) focused.blur();
    updateSchedule(typed.schedule, typed.entries);
    const problem = scheduleProblem(typed, timeZone);
    if (!problem && !breakTooLong) return submit(event);
    event.preventDefault();
    setSubmissionProblem(problem);
  }

  const generalMessage = !dismissServerMessage && state.message && !state.field ? state.message : "";
  const startError = fieldMessage(activeProblem, state, dismissServerMessage, "startsAt");
  const endError = fieldMessage(activeProblem, state, dismissServerMessage, "endsAt");

  const breakError = breakTooLong ? UNPAID_BREAK_TOO_LONG : !dismissServerMessage && state.field === "unpaidBreak" ? state.message : undefined;

  const skipped = skippedTimes({ startsAt, endsAt }, timeZone);
  const selectedJob = jobs.find((job) => job.id === jobId);
  const selection = selectionOf(startsAt, endsAt);
  // A tap places the job's usual length; a last shift under an hour was likely
  // a correction, not a pattern, so it falls back to two hours.
  const lastLength = last ? lengthOf(last) : null;
  const defaultLength = lastLength && lastLength >= 60 ? lastLength : selection ? selection.end - selection.start : 120;
  const { check, status: checkStatus } = useLimitCheck({ start: localSpan?.start ?? null, end: localSpan?.end ?? null, startExact: startsAt.exact, endExact: endsAt.exact, jobId, unpaidBreakMinutes, repeatWeeks, excludeId: initialShift?.id });

  // A tile keeps the times and moves the whole shift, overnight end included.
  function pickDate(date: string) {
    if (selection) return updateSchedule(scheduleOf(date, selection), entries);
    const endDate = !endsAt.time ? "" : startsAt.time && endsAt.time <= startsAt.time ? addLocalDays(date, 1) : date;
    updateSchedule({ startsAt: { date, time: startsAt.time }, endsAt: { date: endDate, time: endsAt.time } }, entries);
  }

  function moveOnTrack(next: Selection) {
    if (!startsAt.date) return;
    updateSchedule(scheduleOf(startsAt.date, next));
  }

  return <form action={formAction} onSubmit={handleSubmit} onInput={markEdited} className="shift-form shift-composer" data-mode={mode}>
    {mode === "edit" && <input type="hidden" name="id" value={initialShift?.id ?? ""} />}
    {seenVersion && <input type="hidden" name="version" value={seenVersion} />}
    {timerStartedAt && <input type="hidden" name="timerStartedAt" value={timerStartedAt} />}
    <input type="hidden" name={RETURN_PARAM} value={returnTo} />
    {first && <input type="hidden" name="first" value="1" />}
    <input type="hidden" name="startsAt" value={typed.entries.start ? "" : combineShiftDateAndTime(typed.schedule.startsAt.date, typed.schedule.startsAt.time)} />
    <input type="hidden" name="endsAt" value={typed.entries.end || typed.entries.length ? "" : combineShiftDateAndTime(typed.schedule.endsAt.date, typed.schedule.endsAt.time)} />
    <input type="hidden" name="startsAtExact" value={typed.schedule.startsAt.exact ?? ""} />
    <input type="hidden" name="endsAtExact" value={typed.schedule.endsAt.exact ?? ""} />
    <fieldset className="composer-section composer-job">
      <legend className="composer-label">Job</legend>
      <div className="job-chips">
        {jobs.map((job) => <label key={job.id} className="job-chip" style={jobColor(job.color)}>
          <input type="radio" name="jobId" value={job.id} checked={jobId === job.id} onChange={() => pickJob(job.id)} required className="sr-only" />
          <i aria-hidden="true" /><span>{job.name}{job.archived && <span className="job-chip-note"> · archived</span>}</span>
        </label>)}
      </div>
    </fieldset>

    <section className="composer-section composer-when" aria-labelledby="shift-when">
      <div className="composer-head">
        <h2 id="shift-when" className="composer-label">When</h2>
        {last && !lastApplied && <button type="button" className="shift-last-time" onClick={applyLastTimes}><History aria-hidden="true" /><span>Same as last time</span><span className="shift-last-time-value">{is24 ? last.start : clockLabel(last.start)} – {is24 ? last.end : clockLabel(last.end)}</span></button>}
      </div>
      <DayTrack date={startsAt.date} selection={selection} minutes={pickedMinutes !== null && pickedMinutes > 0 ? pickedMinutes : null} timeZone={timeZone} weekStartsOn={weekStartsOn} excludeId={initialShift?.id} jobName={selectedJob?.name ?? "Shift"} jobColor={selectedJob?.color ?? "#98a2b3"} defaultLength={defaultLength} onPickDate={pickDate} onChange={moveOnTrack} />
      <div className="composer-exact">
        <ShiftScheduleFields startsAt={startsAt} endsAt={endsAt} timeZone={timeZone} entries={entries} onEntries={setEntries} endDatePicked={endDatePicked} onEndDatePicked={() => setEndDatePicked(true)} onChange={updateSchedule} startError={startError} endError={endError} />
      </div>
      <UnpaidBreakField value={unpaidBreakMinutes} onChange={pickBreak} error={breakError} />
    </section>

    {mode === "create" && <fieldset className="composer-section composer-repeat">
      <legend className="composer-label"><span className="flex items-baseline justify-between gap-2">Repeat weekly<CanWait guide="shift" /></span></legend>
      <div className="repeat-segment">
        {REPEAT_WEEKS.map((weeks) => <label key={weeks}>
          <input type="radio" name="repeatWeeks" value={weeks} checked={repeatWeeks === weeks} onChange={() => setRepeatWeeks(weeks)} aria-label={weeks === 1 ? "Just this shift" : `Repeat for ${weeks} weeks`} className="sr-only" />
          <span aria-hidden="true">{weeks === 1 ? "Once" : `${weeks} wks`}</span>
        </label>)}
      </div>
    </fieldset>}

    <details className="composer-section composer-note" open={Boolean(initialShift?.notes) || undefined}>
      <summary><NotebookPen aria-hidden="true" /><span>Note</span><CanWait guide="shift"><span className="composer-note-hint">Who you covered, a different room…</span></CanWait></summary>
      <label htmlFor="shift-notes" className="sr-only">Note</label>
      <textarea id="shift-notes" name="notes" defaultValue={initialShift?.notes ?? ""} maxLength={500} onInput={markEdited} rows={2} placeholder="Anything to remember about this shift" />
    </details>

    <div className="composer-checks shift-form-notices">
      {generalMessage && <p role="alert" className="shift-check shift-check-bad">{generalMessage}</p>}
      {timerStartedAt && <p className="shift-check shift-check-quiet"><Timer aria-hidden="true" /><span>{mode === "edit" ? "These are your clocked times. Saving updates this shift and stops its timer." : "Saving logs your running shift and stops its timer."}</span></p>}
      {skipped.length > 0 && <p className="shift-check shift-check-quiet" role="status"><ClockArrowUp aria-hidden="true" /><span>The clocks go forward that night, so {skipped.map(({ time, becomes }) => `${is24 ? time : clockLabel(time)} is saved as ${is24 ? becomes : clockLabel(becomes)}`).join(" and ")}.</span></p>}
      <LimitCheckNotice check={breakTooLong ? null : check} jobId={jobId} timeZone={timeZone} />
      {calendarCheck && <CalendarClashNotice startsAt={span?.startsAt ?? null} endsAt={span?.endsAt ?? null} jobId={jobId} timeZone={timeZone} repeatWeeks={repeatWeeks} />}
      <GuideTip guide="shift" step="save" title="This is your shift" text="Your take-home and the week's hours are worked out before you save. Press Save shift and you're done." points="down" />
    </div>

    <div className="composer-footer">
      <ShiftSum checkStatus={checkStatus} preview={preview} unpaidBreakMinutes={unpaidBreakMinutes} repeatWeeks={repeatWeeks} check={check} timeZone={timeZone} weekStartsOn={weekStartsOn} />
      <div className="composer-actions">
        <Link href={returnTo} className={buttonVariants({ variant: "outline" })}>Cancel</Link>
        {/* Taking focus on the press would settle a typed time there and then, and
          whatever that adds or removes above could move Save out from under the
          pointer before it is let go. handleSubmit ends the typing instead. */}
        <Button type="submit" data-guide-on={saveTip || undefined} className="shift-button save-shift" disabled={pending} onMouseDown={(event) => event.preventDefault()}><PendingLabel pending={pending} label={mode === "edit" ? "Save changes" : repeatWeeks > 1 ? "Save shifts" : "Save shift"} pendingLabel="Saving…" /></Button>
      </div>
    </div>
  </form>;
}

const REPEAT_WEEKS = [1, 2, 4, 6, 8, 12];

function jobColor(color: string | undefined): CSSProperties {
  return { "--job": color ?? "#98a2b3" } as CSSProperties;
}

/** A remembered start and end as a length, an end at or before the start being the next morning. */
function lengthOf(times: Pick<LastTimes, "start" | "end">) {
  const start = minuteOf(times.start);
  const end = minuteOf(times.end);
  if (start === null || end === null) return null;
  return end > start ? end - start : end + 24 * 60 - start;
}

/**
 * What Save would mean, beside the button: net pay as the figure, gross and
 * the deductions as its working, and the week's hours with this shift in. The
 * week line comes from the same limit check as the notices above; a shift
 * that would be refused leaves it to them. The line keeps its room while the
 * check runs, so the footer does not grow under the pointer when it arrives.
 */
function ShiftSum({ preview, unpaidBreakMinutes, repeatWeeks, check, checkStatus, timeZone, weekStartsOn }: { unpaidBreakMinutes: number; checkStatus: ReturnType<typeof useLimitCheck>["status"]; preview: { minutes: number; pay: ReturnType<typeof calculateEarnings>; snapshot: PaySnapshot } | null; repeatWeeks: number; check: LimitCheck | null; timeZone: string; weekStartsOn: number }) {
  const { formatMinutes, stamp } = useDisplay();
  if (repeatWeeks > 1) {
    const estimate = check && preview ? repeatPayEstimate(check.occurrences, preview.snapshot, unpaidBreakMinutes) : null;
    const hint = checkStatus === "incomplete" ? "Set start and end times." : checkStatus === "unavailable" ? "Preview unavailable. Saving will check each shift." : "Checking weekly limits and overlaps…";
    return <div className="composer-sum" role="status">
      {estimate
        ? <p className="sum-net" data-empty={estimate.count === 0 || undefined}><strong>{formatCents(estimate.netCents)}</strong><span>estimated take-home</span></p>
        : <p className="sum-label">Estimated take-home</p>}
      <p className="sum-detail">{estimate ? <><b>{estimate.count} of {repeatWeeks} shifts fit</b> · {formatMinutes(estimate.minutes)}{unpaidBreakMinutes > 0 && " paid"}</> : hint}</p>
    </div>;
  }
  const first = check?.occurrences[0];
  const week = first?.fits ? first.weeks[0] : undefined;
  const thisWeek = weekStartDate(formatInTimeZone(new Date(), timeZone, "yyyy-MM-dd"), weekStartsOn);
  const weekName = week ? formatInTimeZone(week.weekStart, timeZone, "yyyy-MM-dd") === thisWeek ? "This week" : `Week of ${stamp(week.weekStart, timeZone, "MMM d")}` : "";
  return <div className="composer-sum" aria-live="polite">
    {preview
      ? <p className="sum-net"><strong>{formatCents(preview.pay.netCents)}</strong><span>estimated take-home</span></p>
      : <p className="sum-label">Estimated take-home</p>}
    <p className="sum-detail">{preview
      ? <>{formatMinutes(preview.minutes)}{unpaidBreakMinutes > 0 && ` paid, ${unpaidBreakLabel(unpaidBreakMinutes)} unpaid`} · {formatCents(preview.pay.grossCents)} gross − {formatCents(preview.pay.taxCents + preview.pay.deductionCents)} tax and deductions</>
      : "Set start and end times."}</p>
    {check && week ? <p className="sum-week" data-near={isNearLimit(check, week) || undefined}>
      <span>{weekName} with it</span>
      <span><b>{formatMinutes(week.globalAfter)}</b>{week.globalLimit !== null && ` of ${formatMinutes(week.globalLimit)}`}</span>
      {check.jobLimit !== null && <span>{check.jobName} <b>{formatMinutes(week.jobAfter)}</b> of {formatMinutes(check.jobLimit)}</span>}
    </p> : preview && <p className="sum-week" aria-hidden="true">&nbsp;</p>}
  </div>;
}
