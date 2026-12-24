"use client";

import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { updateSettings } from "@/app/actions/work";
import { useDisplay } from "@/components/display-provider";
import { ProfilePhotoField } from "@/components/settings/profile-photo-field";
import { CardField } from "@/components/settings/setting-row";
import { PaneStatus } from "@/components/settings/settings-section";
import { Button } from "@/components/ui/button";
import { ChoiceTiles } from "@/components/ui/choice-tiles";
import { FieldError, fieldA11y } from "@/components/ui/field-error";
import { NumberStepper } from "@/components/ui/number-stepper";
import { PremiumSelect, type SelectOption } from "@/components/ui/premium-select";
import { AutoSaveProblem, AutoSaveStatus, PICK_DELAY_MS, TYPING_PAUSE_MS, useAutoSave } from "@/components/ui/use-auto-save";
import type { FormValues } from "@/lib/auto-saver";
import { sameFieldValue, settingsFormValues } from "@/lib/form-values";
import { accountInitials } from "@/lib/initials";
import { localToInstant } from "@/lib/time";
import { MAX_WEEKLY_HOURS, readWeeklyLimit } from "@/lib/weekly-limit";

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** What the change does to the shifts already saved, with one of today's hours as the example. */
function TimeZoneWarning({ from, to, options, onKeep, onChange }: { from: string; to: string; options: SelectOption[]; onKeep: () => void; onChange: () => void }) {
  const { stamp } = useDisplay();
  const nine = localToInstant(`${formatInTimeZone(new Date(), from, "yyyy-MM-dd")}T09:00`, from);
  const before = stamp(nine, from, "h:mm a"), after = stamp(nine, to, "h:mm a");
  // The city as the list shows it: a runtime can still call Kathmandu "Katmandu".
  const nameOf = (zone: string) => (options.find((option) => option.value === zone)?.label ?? zone).split(" · ")[0].split("/").at(-1);
  return <div role="alert" className="mt-3 rounded-xl border border-[color-mix(in_srgb,var(--warning)_45%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_10%,transparent)] p-3.5 text-[13px] leading-5">
    <p>{before === after ? "Your saved shifts can read differently in this zone at other times of the year." : <>Your saved shifts move with it: one that reads <b className="font-semibold">{before}</b> will read <b className="font-semibold">{after}</b>, and some can land on another day or week.</>}</p>
    <div className="mt-3 flex flex-wrap gap-2">
      <Button type="button" size="sm" onClick={onChange}>Change to {nameOf(to)}</Button>
      <Button type="button" size="sm" variant="outline" onClick={onKeep}>Keep {nameOf(from)}</Button>
    </div>
  </div>;
}

/**
 * Some of the profile's fields, saved as they change. There is no Save button: a
 * pick saves at once and a typed field saves when typing pauses or the field is
 * left (`useAutoSave`). A save sends only what changed, and `updateSettings`
 * writes only that, so Profile and Week and limit each save their own. The field
 * names are the contract of the action and of `/settings/values`, so keep them.
 */
function useProfileFields(initial: FormValues) {
  const [fields, setFields] = useState(initial);
  const latest = useRef(fields);
  // The time zone's select keeps its own value, so one that changed elsewhere is drawn anew.
  const [drawn, setDrawn] = useState(0);
  const save = useAutoSave(updateSettings, () => {
    const data = new FormData();
    for (const [name, value] of Object.entries(latest.current)) data.set(name, value);
    return data;
  }, {
    same: sameFieldValue,
    latest: "/settings/values",
    onLatest: (names, values) => {
      latest.current = { ...latest.current, ...Object.fromEntries(names.filter((name) => name in latest.current).map((name) => [name, values[name]])) };
      setFields(latest.current);
      if (names.includes("timeZone")) setDrawn((count) => count + 1);
    },
  });
  function change(field: string, value: string, delay: number) {
    latest.current = { ...latest.current, [field]: value };
    setFields(latest.current);
    save.schedule(delay);
  }
  return { fields, change, save, drawn, redraw: () => setDrawn((count) => count + 1), errors: save.state.fieldErrors ?? {} };
}

function PaneForm({ save, children }: { save: ReturnType<typeof useAutoSave>; children: ReactNode }) {
  return <form onSubmit={(event) => { event.preventDefault(); save.flush(); }} onBlur={save.flush} className="grid grid-cols-[minmax(0,1fr)] gap-6">
    {children}
    <AutoSaveProblem {...save} />
    <PaneStatus><AutoSaveStatus {...save} /></PaneStatus>
  </form>;
}

/** Settings > Profile: the photo, the name and the account's email. */
export function ProfileForm({ email, displayName, photoVersion = null }: { email: string; displayName: string; /** The stored photo's version (`getProfilePhotoVersion`), or null for none. */ photoVersion?: string | null }) {
  const { fields, change, save, errors } = useProfileFields({ displayName });
  return <PaneForm save={save}>
    <ProfilePhotoField version={photoVersion} initials={accountInitials(fields.displayName, email ?? "")} />
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:grid-cols-2">
      <CardField label="Display name" labelFor="settings-display-name" hint="Shown in your greeting and in Imposter rooms." hintId="settings-display-name-hint">
        <input id="settings-display-name" name="displayName" value={fields.displayName} onChange={(event) => change("displayName", event.target.value, TYPING_PAUSE_MS)} maxLength={100} autoComplete="name" {...fieldA11y("settings-display-name-error", errors.displayName, "settings-display-name-hint")} className="field-control" />
        <FieldError id="settings-display-name-error" message={errors.displayName} />
      </CardField>
      {email && <CardField label="Email" hint="The account you sign in with.">
        <p className="field-static gap-2 text-sm" title={email}><Lock className="size-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{email}</span></p>
      </CardField>}
    </div>
  </PaneForm>;
}

/** The slider's top. A higher limit can be typed or stepped to. */
const SLIDER_HOURS = 60;

/** Settings > Week and limit: the limit across all jobs, and how the week is counted. */
export function WeekForm({ timeZone, timeZones, weekStartsOn, globalWeeklyLimitMinutes, hasShifts = false }: {
  timeZone: string;
  timeZones: SelectOption[];
  weekStartsOn: number;
  globalWeeklyLimitMinutes: number | null;
  /** Saved shifts keep their moment in time, so another zone changes how every one of them reads. */
  hasShifts?: boolean;
}) {
  const [initial] = useState(() => {
    const all = settingsFormValues({ display_name: "", time_zone: timeZone, week_starts_on: weekStartsOn, global_weekly_limit_minutes: globalWeeklyLimitMinutes });
    return { timeZone: all.timeZone, weekStartsOn: all.weekStartsOn, globalWeeklyLimitHours: all.globalWeeklyLimitHours };
  });
  const { fields, change, save, drawn, redraw, errors } = useProfileFields(initial);
  // A zone picked while there are shifts waits for a second yes.
  const [proposedZone, setProposedZone] = useState<string | null>(null);
  const weekStart = Number(fields.weekStartsOn);
  const limit = readWeeklyLimit(fields.globalWeeklyLimitHours);
  const hours = "error" in limit || limit.minutes === null ? 0 : Math.min(SLIDER_HOURS, limit.minutes / 60);

  return <PaneForm save={save}>
    {/* First, so the time zone list has the window below it to open into. */}
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:grid-cols-2">
      <CardField label="Week starts on" labelId="week-start-label" hint={<span aria-live="polite">Your week runs {weekdays[weekStart]} to {weekdays[(weekStart + 6) % 7]}.</span>}>
        <ChoiceTiles name="weekStartsOn" value={fields.weekStartsOn} options={weekdays.map((day, value) => ({ value: String(value), label: day.slice(0, 2), name: day }))} onChange={(value) => change("weekStartsOn", value, PICK_DELAY_MS)} labelledBy="week-start-label" describedBy={errors.weekStartsOn ? "settings-week-start-error" : undefined} className="grid-cols-7 gap-1" tileClassName="px-0" />
        <FieldError id="settings-week-start-error" message={errors.weekStartsOn} />
      </CardField>
      <CardField label="Time zone" labelId="time-zone-label" hint="Every total, limit and pay period is worked out here.">
        <PremiumSelect key={drawn} name="timeZone" defaultValue={fields.timeZone} options={timeZones} labelledBy="time-zone-label" searchLabel="Search by city or region" onValueChange={(value) => {
          if (hasShifts && value !== fields.timeZone) { setProposedZone(value); return; }
          setProposedZone(null);
          if (value !== fields.timeZone) change("timeZone", value, 0);
        }} invalid={Boolean(errors.timeZone)} describedBy={errors.timeZone ? "settings-time-zone-error" : undefined} />
        <FieldError id="settings-time-zone-error" message={errors.timeZone} />
        {proposedZone && <TimeZoneWarning from={fields.timeZone} to={proposedZone} options={timeZones}
          onKeep={() => { setProposedZone(null); redraw(); }}
          onChange={() => { setProposedZone(null); change("timeZone", proposedZone, 0); }} />}
      </CardField>
    </div>
    <CardField label="Weekly limit, all jobs together" labelFor="settings-weekly-limit" hint={<>Leave it blank for no limit. A job can have its own on <Link href="/jobs" className="font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]">its page</Link>.</>} hintId="settings-weekly-limit-hint">
      <NumberStepper id="settings-weekly-limit" name="globalWeeklyLimitHours" value={fields.globalWeeklyLimitHours} onChange={(next) => change("globalWeeklyLimitHours", next, TYPING_PAUSE_MS)} unit="hours" what="weekly limit" blank="No limit" min={1} max={MAX_WEEKLY_HOURS} start={20} {...fieldA11y("settings-weekly-limit-error", errors.globalWeeklyLimitHours, "settings-weekly-limit-hint")} />
      <input type="range" min={0} max={SLIDER_HOURS} value={hours} onChange={(event) => change("globalWeeklyLimitHours", event.target.value === "0" ? "" : event.target.value, TYPING_PAUSE_MS)} aria-label="Weekly limit slider" aria-valuetext={hours ? `${hours} hours` : "No limit"} className="slider" style={{ "--filled": `${(hours / SLIDER_HOURS) * 100}%` } as CSSProperties} />
      <FieldError id="settings-weekly-limit-error" message={errors.globalWeeklyLimitHours} />
    </CardField>
  </PaneForm>;
}
