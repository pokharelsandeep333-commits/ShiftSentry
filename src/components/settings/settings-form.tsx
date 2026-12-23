"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { updateSettings } from "@/app/actions/work";
import { PremiumSelect, type SelectOption } from "@/components/ui/premium-select";
import { fieldA11y } from "@/components/ui/field-error";
import { FieldAffix, SettingRow } from "@/components/settings/setting-row";
import { ProfilePhotoField } from "@/components/settings/profile-photo-field";
import { accountInitials } from "@/lib/initials";
import { AutoSaveProblem, AutoSaveStatus, TYPING_PAUSE_MS, useAutoSave } from "@/components/ui/use-auto-save";
import { formatInTimeZone } from "date-fns-tz";
import { useDisplay } from "@/components/display-provider";
import { Button } from "@/components/ui/button";
import { localToInstant } from "@/lib/time";
import { sameFieldValue, settingsFormValues } from "@/lib/form-values";

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type SettingsFormProps = {
  email: string;
  displayName: string;
  timeZone: string;
  timeZones: SelectOption[];
  weekStartsOn: number;
  globalWeeklyLimitMinutes: number | null;
  /** The stored photo's version (`getProfilePhotoVersion`), or null for none. */
  photoVersion?: string | null;
  /** Saved shifts keep their moment in time, so another zone changes how every one of them reads. */
  hasShifts?: boolean;
};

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
 * Profile and work week, as setting rows (label and hint left, control right).
 * There is no Save button: a pick saves at once and a typed field saves when
 * typing pauses or the field is left (`useAutoSave`). A save sends only what
 * changed, and `updateSettings` writes only that. The field names are the
 * contract of the action and of `/settings/values`, so keep them.
 */
export function SettingsForm({ email, displayName, timeZone, timeZones, weekStartsOn, globalWeeklyLimitMinutes, photoVersion = null, hasShifts = false }: SettingsFormProps) {
  const [fields, setFields] = useState(() => settingsFormValues({ display_name: displayName, time_zone: timeZone, week_starts_on: weekStartsOn, global_weekly_limit_minutes: globalWeeklyLimitMinutes }));
  const latest = useRef(fields);
  // The selects keep their own value, so one that changed elsewhere is drawn anew.
  const [drawn, setDrawn] = useState(0);
  const { state, pending, queued, schedule, flush, retry } = useAutoSave(updateSettings, () => {
    const data = new FormData();
    for (const [name, value] of Object.entries(latest.current)) data.set(name, value);
    return data;
  }, {
    same: sameFieldValue,
    latest: "/settings/values",
    onLatest: (names, values) => {
      latest.current = { ...latest.current, ...Object.fromEntries(names.map((name) => [name, values[name]])) };
      setFields(latest.current);
      if (names.includes("timeZone") || names.includes("weekStartsOn")) setDrawn((count) => count + 1);
    },
  });
  // A zone picked while there are shifts waits for a second yes.
  const [proposedZone, setProposedZone] = useState<string | null>(null);
  const weekStart = Number(fields.weekStartsOn);
  const errors = state.fieldErrors ?? {};

  function change<Field extends keyof typeof fields>(field: Field, value: (typeof fields)[Field], delay: number) {
    latest.current = { ...latest.current, [field]: value };
    setFields(latest.current);
    schedule(delay);
  }

  const jobsLink = <Link href="/jobs" className="font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]">Jobs</Link>;

  return <form onSubmit={(event) => { event.preventDefault(); flush(); }} className="grid gap-4">
    <div className="min-w-0 divide-y">
      <ProfilePhotoField version={photoVersion} initials={accountInitials(fields.displayName, email ?? "")} />
      <SettingRow label="Display name" labelFor="settings-display-name" hint="Shown in your greeting and in Imposter rooms." hintId="settings-display-name-hint" error={errors.displayName} errorId="settings-display-name-error">
        <input id="settings-display-name" name="displayName" value={fields.displayName} onChange={(event) => change("displayName", event.target.value, TYPING_PAUSE_MS)} onBlur={flush} maxLength={100} autoComplete="name" {...fieldA11y("settings-display-name-error", errors.displayName, "settings-display-name-hint")} className="field-control" />
      </SettingRow>
      {email && <SettingRow label="Email" hint="The account you sign in with.">
        <p className="field-static gap-2 text-sm" title={email}><Lock className="size-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{email}</span></p>
      </SettingRow>}
      <SettingRow label="Time zone" labelId="time-zone-label" hint="Every total, limit and pay period is worked out here." error={errors.timeZone} errorId="settings-time-zone-error">
        <PremiumSelect key={drawn} name="timeZone" defaultValue={fields.timeZone} options={timeZones} labelledBy="time-zone-label" searchLabel="Search by city or region" onValueChange={(value) => {
          if (hasShifts && value !== fields.timeZone) { setProposedZone(value); return; }
          setProposedZone(null);
          if (value !== fields.timeZone) change("timeZone", value, 0);
        }} invalid={Boolean(errors.timeZone)} describedBy={errors.timeZone ? "settings-time-zone-error" : undefined} />
        {proposedZone && <TimeZoneWarning from={fields.timeZone} to={proposedZone} options={timeZones}
          onKeep={() => { setProposedZone(null); setDrawn((count) => count + 1); }}
          onChange={() => { setProposedZone(null); change("timeZone", proposedZone, 0); }} />}
      </SettingRow>
      <SettingRow label="Week starts on" labelId="week-start-label" hint={<span aria-live="polite">Your week runs {weekdays[weekStart]} to {weekdays[(weekStart + 6) % 7]}.</span>} error={errors.weekStartsOn} errorId="settings-week-start-error">
        <PremiumSelect key={drawn} name="weekStartsOn" defaultValue={fields.weekStartsOn} options={weekdays.map((day, value) => ({ value: String(value), label: day }))} labelledBy="week-start-label" onValueChange={(value) => change("weekStartsOn", value, 0)} invalid={Boolean(errors.weekStartsOn)} describedBy={errors.weekStartsOn ? "settings-week-start-error" : undefined} />
      </SettingRow>
      <SettingRow label="Weekly limit" labelFor="settings-weekly-limit" hint={<>All jobs combined. Leave blank for none; a job can have its own on {jobsLink}.</>} hintId="settings-weekly-limit-hint" error={errors.globalWeeklyLimitHours} errorId="settings-weekly-limit-error">
        <div className="relative">
          <input id="settings-weekly-limit" name="globalWeeklyLimitHours" inputMode="decimal" autoComplete="off" value={fields.globalWeeklyLimitHours} onChange={(event) => change("globalWeeklyLimitHours", event.target.value, TYPING_PAUSE_MS)} onBlur={flush} {...fieldA11y("settings-weekly-limit-error", errors.globalWeeklyLimitHours, "settings-weekly-limit-hint")} className="field-control !pr-16" placeholder="No limit" />
          <FieldAffix>hours</FieldAffix>
        </div>
      </SettingRow>
    </div>

    <AutoSaveProblem state={state} pending={pending} retry={retry} />
    <AutoSaveStatus state={state} pending={pending} queued={queued} />
  </form>;
}
