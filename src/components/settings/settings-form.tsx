"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { updateSettings } from "@/app/actions/work";
import { PremiumSelect, type SelectOption } from "@/components/ui/premium-select";
import { FormError, fieldA11y } from "@/components/ui/field-error";
import { FieldAffix, SettingRow } from "@/components/settings/setting-row";
import { ProfilePhotoField } from "@/components/settings/profile-photo-field";
import { accountInitials } from "@/lib/initials";
import { AutoSaveStatus, TYPING_PAUSE_MS, useAutoSave } from "@/components/ui/use-auto-save";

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
};

/**
 * Profile and work week, as setting rows (label and hint left, control right).
 * There is no Save button: a pick saves at once and a typed field saves when
 * typing pauses or the field is left (`useAutoSave`). Each save still sends all
 * four fields, because `updateSettings` validates and writes them together. The
 * field names are the action's contract, so keep them.
 */
export function SettingsForm({ email, displayName, timeZone, timeZones, weekStartsOn, globalWeeklyLimitMinutes, photoVersion = null }: SettingsFormProps) {
  const globalWeeklyLimitHours = globalWeeklyLimitMinutes ? String(globalWeeklyLimitMinutes / 60) : "";
  const [fields, setFields] = useState({ displayName, timeZone, weekStartsOn, globalWeeklyLimitHours });
  const latest = useRef(fields);
  const { state, pending, queued, schedule, flush } = useAutoSave(updateSettings, () => {
    const data = new FormData();
    data.set("displayName", latest.current.displayName);
    data.set("timeZone", latest.current.timeZone);
    data.set("weekStartsOn", String(latest.current.weekStartsOn));
    data.set("globalWeeklyLimitHours", latest.current.globalWeeklyLimitHours);
    return data;
  });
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
        <PremiumSelect name="timeZone" defaultValue={timeZone} options={timeZones} labelledBy="time-zone-label" onValueChange={(value) => change("timeZone", value, 0)} invalid={Boolean(errors.timeZone)} describedBy={errors.timeZone ? "settings-time-zone-error" : undefined} />
      </SettingRow>
      <SettingRow label="Week starts on" labelId="week-start-label" hint={<span aria-live="polite">Your week runs {weekdays[fields.weekStartsOn]} to {weekdays[(fields.weekStartsOn + 6) % 7]}.</span>} error={errors.weekStartsOn} errorId="settings-week-start-error">
        <PremiumSelect name="weekStartsOn" defaultValue={String(weekStartsOn)} options={weekdays.map((day, value) => ({ value: String(value), label: day }))} labelledBy="week-start-label" onValueChange={(value) => change("weekStartsOn", Number(value), 0)} invalid={Boolean(errors.weekStartsOn)} describedBy={errors.weekStartsOn ? "settings-week-start-error" : undefined} />
      </SettingRow>
      <SettingRow label="Weekly hour limit" labelFor="settings-weekly-limit" hint={<>All jobs combined. Leave blank for none; a job can have its own on {jobsLink}.</>} hintId="settings-weekly-limit-hint" error={errors.globalWeeklyLimitHours} errorId="settings-weekly-limit-error">
        <div className="relative">
          <input id="settings-weekly-limit" name="globalWeeklyLimitHours" type="number" min={1} max={168} value={fields.globalWeeklyLimitHours} onChange={(event) => change("globalWeeklyLimitHours", event.target.value, TYPING_PAUSE_MS)} onBlur={flush} {...fieldA11y("settings-weekly-limit-error", errors.globalWeeklyLimitHours, "settings-weekly-limit-hint")} className="field-control !pr-16" placeholder="No limit" />
          <FieldAffix>hours</FieldAffix>
        </div>
      </SettingRow>
    </div>

    <FormError message={state.message} />
    <AutoSaveStatus state={state} pending={pending} queued={queued} />
  </form>;
}
