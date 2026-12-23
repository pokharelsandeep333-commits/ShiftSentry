"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Check } from "lucide-react";
import { saveJobGoogleSettings } from "@/app/actions/calendar";
import { syncAfterChange, useRefreshAfterSync } from "@/components/google-sync-trigger";
import { SettingRow } from "@/components/settings/setting-row";
import { FormError, fieldA11y } from "@/components/ui/field-error";
import { PremiumSelect } from "@/components/ui/premium-select";
import { AutoSaveStatus, PICK_DELAY_MS, autoSaveDelayFor, useAutoSave } from "@/components/ui/use-auto-save";
import { textOn } from "@/components/calendar/item-style";
import { GOOGLE_EVENT_COLORS } from "@/lib/google-event-colors";
import { GOOGLE_KEYWORD_MAX_LENGTH, sharedKeyword, type JobClaim } from "@/lib/shift-match";
import { cn } from "@/lib/utils";

type Props = {
  jobId: string;
  jobName: string;
  keyword: string | null;
  googleColor: number | null;
  calendarId: string | null;
  wholeCalendar: boolean;
  sync: boolean;
  calendars: { id: string; summary: string; primary: boolean }[];
  /** The other active jobs, to say when one looks for the same events. */
  otherJobs: JobClaim[];
};

/** Longer than anyone stays in one field: such a change waits until they leave it or press Enter. */
const UNTIL_LEFT_MS = 24 * 60 * 60_000;

/**
 * Saved with sync on: pull this job's events in now rather than on the next page
 * visit, which could fall inside the five-minute throttle. Part of the save, so
 * it also happens for someone who has left the page by the time it is through.
 */
const saveAndSync: typeof saveJobGoogleSettings = async (previous, form) => {
  const state = await saveJobGoogleSettings(previous, form);
  if (state.savedAt && !state.message && !Object.keys(state.fieldErrors ?? {}).length && form.has("sync")) syncAfterChange();
  return state;
};

/**
 * Which Google events are this job's, and whether they become shifts on their
 * own. Saves on change, with no button (`useAutoSave`). The keywords save when
 * the field is left: half a keyword, or an emptied field about to be retyped,
 * would find other events, and a sync at that moment would let go of the shifts.
 */
export function JobGoogleForm({ jobId, jobName, keyword, googleColor, calendarId, wholeCalendar, sync, calendars, otherJobs }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  useRefreshAfterSync();
  const { state, pending, queued, schedule, flush } = useAutoSave(saveAndSync, () => (formRef.current ? new FormData(formRef.current) : null));
  const errors = state.fieldErrors ?? {};
  const prefix = `google-${jobId}`;
  // "Every event" needs one calendar, and never the primary one (it holds classes too).
  const [chosenCalendar, setChosenCalendar] = useState(calendarId ?? "");
  // Two jobs may share a keyword, so this only says what happens; it stops nothing from saving.
  const [typedKeyword, setTypedKeyword] = useState(keyword ?? "");
  // A rename above can put the old name here, and a save tidies the list. Shown
  // unless someone is in the field or their own change is still on its way.
  const keywordRef = useRef<HTMLInputElement>(null);
  const [shownKeyword, setShownKeyword] = useState(keyword);
  const settled = !queued && !pending;
  useEffect(() => {
    const input = keywordRef.current;
    if (shownKeyword === keyword || !settled || !input || input === document.activeElement) return;
    input.value = keyword ?? "";
    setTypedKeyword(keyword ?? "");
    setShownKeyword(keyword);
  }, [keyword, shownKeyword, settled]);
  const shared = sharedKeyword({ name: jobName, keyword: typedKeyword, calendarId: chosenCalendar || null }, otherJobs);
  const canTakeWholeCalendar = chosenCalendar !== "" && chosenCalendar !== "primary";
  const options = [{ value: "", label: "Any selected calendar" }, ...calendars.map((calendar) => ({ value: calendar.primary ? "primary" : calendar.id, label: calendar.primary ? `${calendar.summary} (primary)` : calendar.summary }))];
  // Google may be unreachable: keep the saved choice selectable rather than silently dropping it.
  if (calendarId && !options.some((option) => option.value === calendarId)) options.push({ value: calendarId, label: calendarId === "primary" ? "Primary calendar" : "Saved calendar" });

  return <form ref={formRef} onSubmit={(event) => { event.preventDefault(); flush(); }} onChange={(event) => schedule((event.target as EventTarget) === keywordRef.current ? UNTIL_LEFT_MS : autoSaveDelayFor(event.target))} onBlur={flush} className="grid gap-5">
    <input type="hidden" name="jobId" value={jobId} />
    <div className="divide-y">
      <SettingRow label="Title keywords" labelFor={`${prefix}-keyword`} hint="Events with any of these as whole words in the title. Separate them with commas, like [Teams], ITS, Help desk. Blank uses the job name." hintId={`${prefix}-keyword-hint`} error={errors.keyword} errorId={`${prefix}-keyword-error`}>
        <input ref={keywordRef} id={`${prefix}-keyword`} name="keyword" defaultValue={keyword ?? ""} maxLength={GOOGLE_KEYWORD_MAX_LENGTH} placeholder={jobName} onChange={(event) => setTypedKeyword(event.target.value)} className="field-control" {...fieldA11y(`${prefix}-keyword-error`, errors.keyword, `${prefix}-keyword-hint`)} />
        <div role="status">{shared && <p className="mt-1.5 break-words text-xs font-medium leading-5 text-[var(--warning-ink)]">Your job {shared.jobName} looks for “{shared.keyword}” too. An event goes to one job only, so give each its own keyword or calendar.</p>}</div>
      </SettingRow>
      <GoogleColorField prefix={prefix} defaultValue={googleColor} error={errors.googleColor} />
      <SettingRow label="Calendar" labelId={`${prefix}-calendar`} hint="Where to look for them." error={errors.calendarId} errorId={`${prefix}-calendar-error`}>
        <PremiumSelect name="calendarId" defaultValue={calendarId ?? ""} options={options} onValueChange={(next) => { setChosenCalendar(next); schedule(PICK_DELAY_MS); }} labelledBy={`${prefix}-calendar`} invalid={Boolean(errors.calendarId)} describedBy={errors.calendarId ? `${prefix}-calendar-error` : undefined} />
      </SettingRow>
      <SettingRow label="Every event in this calendar is a shift" labelFor={`${prefix}-whole`} hint={canTakeWholeCalendar ? "For a calendar that holds only this job's shifts, like a work app's feed. Titles don't need a keyword." : "Choose one calendar above, used only for this job's shifts, like a work app's feed."} hintId={`${prefix}-whole-hint`} error={errors.wholeCalendar} errorId={`${prefix}-whole-error`} wide>
        <input id={`${prefix}-whole`} type="checkbox" name="wholeCalendar" defaultChecked={wholeCalendar} disabled={!canTakeWholeCalendar} className="size-5 accent-[var(--primary)] disabled:opacity-40" {...fieldA11y(`${prefix}-whole-error`, errors.wholeCalendar, `${prefix}-whole-hint`)} />
      </SettingRow>
      <SettingRow label="Add shifts automatically" labelFor={`${prefix}-sync`} hint="Matching events become shifts and follow changes in Google. An invite counts once you accept it. Worked shifts and ones you typed never change." hintId={`${prefix}-sync-hint`} wide>
        <input id={`${prefix}-sync`} type="checkbox" name="sync" defaultChecked={sync} aria-describedby={`${prefix}-sync-hint`} className="size-5 accent-[var(--primary)]" />
      </SettingRow>
    </div>
    <FormError message={state.message} />
    <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs leading-5 text-[var(--muted-foreground)]">Changing the keywords, color or calendar stops matching old events; their shifts are kept.</p>
      <AutoSaveStatus state={state} pending={pending} queued={queued} />
    </div>
  </form>;
}

/**
 * Google's eleven event colours as a native radio group (arrows move the
 * choice, one tab stop), plus None. Posted as `googleColor`, the colour's id;
 * the form's change handler saves it like any other pick. The ring follows
 * `:checked`, so the row needs no state of its own.
 */
function GoogleColorField({ prefix, defaultValue, error }: { prefix: string; defaultValue: number | null; error?: string }) {
  const labelId = `${prefix}-color`;
  const hintId = `${prefix}-color-hint`;
  const errorId = `${prefix}-color-error`;
  const swatchClass = "group relative grid size-11 cursor-pointer place-items-center rounded-full sm:size-9 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-[var(--primary)]";
  const dotClass = "grid size-7 place-items-center rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] transition-[transform,box-shadow] duration-150 group-hover:scale-110 group-has-[:checked]:scale-100 group-has-[:checked]:ring-2 group-has-[:checked]:ring-offset-2 group-has-[:checked]:ring-offset-[var(--card)] sm:size-6";
  return <SettingRow label="Event color" labelId={labelId} hint="Events you give this color in Google Calendar are this job's, whatever the title. Only a color set on the event counts." hintId={hintId} error={error} errorId={errorId} wide>
    <div className="flex flex-wrap items-center gap-0.5 sm:justify-end" role="radiogroup" aria-labelledby={labelId} aria-describedby={error ? `${hintId} ${errorId}` : hintId}>
      <label title="None" className={swatchClass}>
        <input type="radio" name="googleColor" value="" defaultChecked={defaultValue === null} aria-label="None" className="sr-only" />
        <span aria-hidden="true" className={cn(dotClass, "bg-[var(--card)] text-[var(--muted-foreground)] shadow-[inset_0_0_0_1.5px_var(--border)] [--tw-ring-color:var(--muted-foreground)]")}>
          <span className="block h-0.5 w-3.5 rotate-45 rounded-full bg-current" />
        </span>
      </label>
      <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-[var(--border)]" />
      {GOOGLE_EVENT_COLORS.map((color) => <label key={color.id} title={color.name} className={swatchClass}>
        <input type="radio" name="googleColor" value={String(color.id)} defaultChecked={defaultValue === color.id} aria-label={color.name} className="sr-only" />
        <span aria-hidden="true" className={dotClass} style={{ background: color.hex, "--tw-ring-color": `color-mix(in srgb, ${color.hex} 72%, var(--foreground))` } as CSSProperties}>
          <Check className="hidden size-3.5 group-has-[:checked]:block" style={{ color: textOn(color.hex) }} strokeWidth={3} />
        </span>
      </label>)}
    </div>
  </SettingRow>;
}
