"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Check } from "lucide-react";
import { saveJobGoogleSettings } from "@/app/actions/calendar";
import { syncAfterChange, useRefreshAfterSync } from "@/components/google-sync-trigger";
import { GuideButton, GuideTip, useGuideStep } from "@/components/guide/guide";
import styles from "@/components/jobs/job-settings.module.css";
import { KeywordChips } from "@/components/jobs/keyword-chips";
import { SettingsCard } from "@/components/jobs/settings-card";
import { CardField } from "@/components/settings/setting-row";
import { FieldError, fieldA11y } from "@/components/ui/field-error";
import { PremiumSelect } from "@/components/ui/premium-select";
import { Switch } from "@/components/ui/switch";
import { AutoSaveProblem, AutoSaveStatus, PICK_DELAY_MS, useAutoSave } from "@/components/ui/use-auto-save";
import { textOn } from "@/components/calendar/item-style";
import { GOOGLE_EVENT_COLORS } from "@/lib/google-event-colors";
import { sharedKeyword, type JobClaim } from "@/lib/shift-match";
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
 * their box is left: a list half changed would find other events, and a sync at
 * that moment would let go of the shifts.
 */
export function JobGoogleForm({ jobId, jobName, keyword, googleColor, calendarId, wholeCalendar, sync, calendars, otherJobs }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  useRefreshAfterSync();
  const wordsTip = useGuideStep("job-google", "words"), whereTip = useGuideStep("job-google", "where"), syncTip = useGuideStep("job-google", "sync");
  // The list as it stands, for a save sent before React has drawn it.
  const words = useRef(keyword ?? "");
  const [shownWords, setShownWords] = useState(keyword ?? "");
  const { state, pending, queued, schedule, flush, retry } = useAutoSave(saveAndSync, () => {
    if (!formRef.current) return null;
    const form = new FormData(formRef.current);
    form.set("keyword", words.current);
    return form;
  });
  const errors = state.fieldErrors ?? {};
  const prefix = `google-${jobId}`;
  // "Every event" needs one calendar, and never the primary one (it holds classes too).
  const [chosenCalendar, setChosenCalendar] = useState(calendarId ?? "");
  // A rename above can put the old name here, and a save tidies the list. Shown
  // unless someone is in the box or their own change is still on its way.
  const [saved, setSaved] = useState(keyword);
  const settled = !queued && !pending;
  useEffect(() => {
    if (saved === keyword || !settled || document.activeElement?.id === `${prefix}-keyword`) return;
    words.current = keyword ?? "";
    setShownWords(words.current);
    setSaved(keyword);
  }, [keyword, saved, settled, prefix]);
  function changeWords(next: string) {
    words.current = next;
    setShownWords(next);
    schedule(UNTIL_LEFT_MS);
  }
  // Two jobs may share a keyword, so this only says what happens; it stops nothing from saving.
  const shared = sharedKeyword({ name: jobName, keyword: shownWords, calendarId: chosenCalendar || null }, otherJobs);
  const canTakeWholeCalendar = chosenCalendar !== "" && chosenCalendar !== "primary";
  const options = [{ value: "", label: "Any selected calendar" }, ...calendars.map((calendar) => ({ value: calendar.primary ? "primary" : calendar.id, label: calendar.primary ? `${calendar.summary} (primary)` : calendar.summary }))];
  // Google may be unreachable: keep the saved choice selectable rather than silently dropping it.
  if (calendarId && !options.some((option) => option.value === calendarId)) options.push({ value: calendarId, label: calendarId === "primary" ? "Primary calendar" : "Saved calendar" });

  return <SettingsCard id="google-calendar" title="Google Calendar" hint="Which of your calendar events are this job's shifts, and whether they become shifts on their own." status={<><AutoSaveStatus state={state} pending={pending} queued={queued} /><GuideButton guide="job-google" fresh={!sync} /></>}>
    <form ref={formRef} onSubmit={(event) => { event.preventDefault(); flush(); }} onChange={(event) => { if ((event.target as EventTarget as HTMLInputElement).name) schedule(PICK_DELAY_MS); }} onBlur={flush} className="grid grid-cols-[minmax(0,1fr)] gap-5.5">
      <input type="hidden" name="jobId" value={jobId} />
      <CardField label="Words in the event title" labelFor={`${prefix}-keyword`} hintId={`${prefix}-keyword-hint`} hint="An event with any of these whole words is this job's. Press Enter after each. Blank uses the job name.">
        <div data-guide-on={wordsTip ? "group" : undefined}><KeywordChips id={`${prefix}-keyword`} value={shownWords} onChange={changeWords} onLeave={(next) => { words.current = next; flush(); }} placeholder={jobName} invalid={Boolean(errors.keyword)} describedBy={errors.keyword ? `${prefix}-keyword-hint ${prefix}-keyword-error` : `${prefix}-keyword-hint`} /></div>
        <FieldError id={`${prefix}-keyword-error`} message={errors.keyword} />
        <GuideTip guide="job-google" step="words" title="Which events are this job's?" text={<>Type a word from their titles, then press Enter. Left blank, it looks for “{jobName}”.</>} next="Next" />
        <div role="status">{shared && <p className="text-xs font-medium leading-5 text-[var(--warning-ink)] wrap-anywhere">Your job {shared.jobName} looks for “{shared.keyword}” too. An event goes to one job only, so give each its own keyword or calendar.</p>}</div>
      </CardField>
      <div>
      <div className={styles.pair} data-guide-on={whereTip ? "group" : undefined}>
        <GoogleColorField prefix={prefix} defaultValue={googleColor} error={errors.googleColor} />
        <CardField label="Calendar" labelId={`${prefix}-calendar`} hint="Where to look for them.">
          <PremiumSelect name="calendarId" defaultValue={calendarId ?? ""} options={options} onValueChange={(next) => { setChosenCalendar(next); schedule(PICK_DELAY_MS); }} labelledBy={`${prefix}-calendar`} invalid={Boolean(errors.calendarId)} describedBy={errors.calendarId ? `${prefix}-calendar-error` : undefined} />
          <FieldError id={`${prefix}-calendar-error`} message={errors.calendarId} />
        </CardField>
      </div>
      <GuideTip guide="job-google" step="where" title="Or find them another way" text="Pick a color you give them in Google, or look in one calendar only. Both are optional." next="Next" />
      </div>
      <div>
        <div data-guide-on={syncTip ? "group" : undefined}><SwitchRow id={`${prefix}-sync`} label="Add shifts automatically" hint="Matching events become shifts and follow changes in Google. An invite counts once you accept it. Worked shifts and ones you typed never change.">
          <Switch id={`${prefix}-sync`} name="sync" defaultChecked={sync} aria-describedby={`${prefix}-sync-hint`} />
        </SwitchRow></div>
        <GuideTip guide="job-google" step="sync" title="Turn this on, and that's it" text="Matching events become shifts from then on. You can turn it off any time." next="Done" />
        <SwitchRow id={`${prefix}-whole`} label="Every event in this calendar is a shift" off={!canTakeWholeCalendar} hint={canTakeWholeCalendar ? "For a calendar that holds only this job's shifts, like a work app's feed. Titles don't need a keyword." : "Choose one calendar above, used only for this job's shifts, like a work app's feed."}>
          <Switch id={`${prefix}-whole`} name="wholeCalendar" defaultChecked={wholeCalendar} disabled={!canTakeWholeCalendar} {...fieldA11y(`${prefix}-whole-error`, errors.wholeCalendar, `${prefix}-whole-hint`)} />
        </SwitchRow>
        <FieldError id={`${prefix}-whole-error`} message={errors.wholeCalendar} />
      </div>
      <AutoSaveProblem state={state} pending={pending} retry={retry} />
      <p className="text-xs leading-5 text-[var(--muted-foreground)]">Changing the words, color or calendar stops matching old events; their shifts are kept.</p>
    </form>
  </SettingsCard>;
}

function SwitchRow({ id, label, hint, off = false, children }: { id: string; label: string; hint: string; off?: boolean; children: ReactNode }) {
  return <div className="flex items-center justify-between gap-4 border-t py-3.5">
    <label htmlFor={id} className={cn("min-w-0 flex-1", !off && "cursor-pointer")}>
      <span className="block text-sm font-semibold">{label}</span>
      <span id={`${id}-hint`} className="mt-0.5 block text-[13px] leading-5 text-[var(--muted-foreground)]">{hint}</span>
    </label>
    {children}
  </div>;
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
  return <CardField label="Event color" labelId={labelId} hint="Events you give this color in Google Calendar are this job's, whatever the title." hintId={hintId}>
    <div className="-ml-1.5 flex flex-wrap items-center gap-0.5" role="radiogroup" aria-labelledby={labelId} aria-describedby={error ? `${hintId} ${errorId}` : hintId}>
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
    <FieldError id={errorId} message={error} />
  </CardField>;
}
