"use client";

import { useEffect, useRef, useState } from "react";
import { saveJobGoogleSettings } from "@/app/actions/calendar";
import { runSync } from "@/components/google-sync-trigger";
import { SettingRow } from "@/components/settings/setting-row";
import { FormError, fieldA11y } from "@/components/ui/field-error";
import { PremiumSelect } from "@/components/ui/premium-select";
import { AutoSaveStatus, PICK_DELAY_MS, autoSaveDelayFor, useAutoSave } from "@/components/ui/use-auto-save";

type Props = {
  jobId: string;
  jobName: string;
  keyword: string | null;
  calendarId: string | null;
  wholeCalendar: boolean;
  sync: boolean;
  calendars: { id: string; summary: string; primary: boolean }[];
};

/**
 * Which Google events are this job's, and whether they become shifts on their
 * own. Saves on change, with no button (`useAutoSave`); the keyword waits for a
 * typing pause, since each save checks the calendar with Google.
 */
export function JobGoogleForm({ jobId, jobName, keyword, calendarId, wholeCalendar, sync, calendars }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  // Saved with sync on: pull this job's events in now rather than on the next
  // page visit, which could fall inside the five-minute throttle. Read when
  // the save is sent, from the checkbox as it was sent.
  const syncOnSave = useRef(false);
  const { state, pending, queued, schedule, flush } = useAutoSave(saveJobGoogleSettings, () => {
    if (!formRef.current) return null;
    const box = formRef.current.elements.namedItem("sync");
    syncOnSave.current = box instanceof HTMLInputElement && box.checked;
    return new FormData(formRef.current);
  });
  const errors = state.fieldErrors ?? {};
  const prefix = `google-${jobId}`;
  // "Every event" needs one calendar, and never the primary one (it holds classes too).
  const [chosenCalendar, setChosenCalendar] = useState(calendarId ?? "");
  const canTakeWholeCalendar = chosenCalendar !== "" && chosenCalendar !== "primary";
  useEffect(() => {
    if (state.savedAt && !state.message && syncOnSave.current) runSync(true).catch(() => {});
  }, [state]);
  const options = [{ value: "", label: "Any selected calendar" }, ...calendars.map((calendar) => ({ value: calendar.primary ? "primary" : calendar.id, label: calendar.primary ? `${calendar.summary} (primary)` : calendar.summary }))];
  // Google may be unreachable: keep the saved choice selectable rather than silently dropping it.
  if (calendarId && !options.some((option) => option.value === calendarId)) options.push({ value: calendarId, label: calendarId === "primary" ? "Primary calendar" : "Saved calendar" });

  return <form ref={formRef} onSubmit={(event) => { event.preventDefault(); flush(); }} onChange={(event) => schedule(autoSaveDelayFor(event.target))} onBlur={flush} className="grid gap-5">
    <input type="hidden" name="jobId" value={jobId} />
    <div className="divide-y">
      <SettingRow label="Title keyword" labelFor={`${prefix}-keyword`} hint="Events with it as whole words in the title (2 characters or more). Blank uses the job name." hintId={`${prefix}-keyword-hint`} error={errors.keyword} errorId={`${prefix}-keyword-error`}>
        <input id={`${prefix}-keyword`} name="keyword" defaultValue={keyword ?? ""} maxLength={80} placeholder={jobName} className="field-control" {...fieldA11y(`${prefix}-keyword-error`, errors.keyword, `${prefix}-keyword-hint`)} />
      </SettingRow>
      <SettingRow label="Calendar" labelId={`${prefix}-calendar`} hint="Where to look for them." error={errors.calendarId} errorId={`${prefix}-calendar-error`}>
        <PremiumSelect name="calendarId" defaultValue={calendarId ?? ""} options={options} onValueChange={(next) => { setChosenCalendar(next); schedule(PICK_DELAY_MS); }} labelledBy={`${prefix}-calendar`} invalid={Boolean(errors.calendarId)} describedBy={errors.calendarId ? `${prefix}-calendar-error` : undefined} />
      </SettingRow>
      <SettingRow label="Every event in this calendar is a shift" labelFor={`${prefix}-whole`} hint={canTakeWholeCalendar ? "For a calendar that holds only this job's shifts, like a work app's feed. Titles don't need the keyword." : "Choose one calendar above, used only for this job's shifts, like a work app's feed."} hintId={`${prefix}-whole-hint`} error={errors.wholeCalendar} errorId={`${prefix}-whole-error`} wide>
        <input id={`${prefix}-whole`} type="checkbox" name="wholeCalendar" defaultChecked={wholeCalendar} disabled={!canTakeWholeCalendar} className="size-5 accent-[var(--primary)] disabled:opacity-40" {...fieldA11y(`${prefix}-whole-error`, errors.wholeCalendar, `${prefix}-whole-hint`)} />
      </SettingRow>
      <SettingRow label="Add shifts automatically" labelFor={`${prefix}-sync`} hint="Matching events become shifts and follow changes in Google. Worked shifts and ones you typed never change." hintId={`${prefix}-sync-hint`} wide>
        <input id={`${prefix}-sync`} type="checkbox" name="sync" defaultChecked={sync} aria-describedby={`${prefix}-sync-hint`} className="size-5 accent-[var(--primary)]" />
      </SettingRow>
    </div>
    <FormError message={state.message} />
    <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs leading-5 text-[var(--muted-foreground)]">Changing the keyword or calendar stops matching old events; their shifts are kept.</p>
      <AutoSaveStatus state={state} pending={pending} queued={queued} />
    </div>
  </form>;
}
