"use client";

import { useActionState, useId, useState, type CSSProperties } from "react";
import Link from "next/link";
import { Check, Plus } from "lucide-react";
import { createJob } from "@/app/actions/work";
import { emptyFormState, type FieldErrors, type FormActionState } from "@/lib/form-state";
import { Button, PendingLabel } from "@/components/ui/button";
import { FormError, fieldA11y } from "@/components/ui/field-error";
import { useActionForm } from "@/components/ui/use-action-form";
import { PremiumSelect } from "@/components/ui/premium-select";
import { textOn } from "@/components/calendar/item-style";
import { JOB_COLORS, JOB_COLOR_NAMES } from "@/components/jobs/job-colors";
import { PayScheduleFields } from "@/components/jobs/pay-schedule-fields";
import { FieldAffix, SettingRow } from "@/components/settings/setting-row";
import { sendOnce } from "@/lib/add-once";
import type { FormValues } from "@/lib/auto-saver";
import { keepForm, type SaveFailure } from "@/lib/save-failure";
import { UNPAID_BREAK_CHOICES, unpaidBreakLabel } from "@/lib/unpaid-break";
import { cn } from "@/lib/utils";

const linkClass = "font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]";

/** The row of buttons under every job form: one primary button, right-aligned, over a hairline. */
export function FormFooter({ note, children }: { note?: React.ReactNode; children: React.ReactNode }) {
  return <div className={cn("flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:items-center", note ? "sm:justify-between" : "sm:justify-end")}>
    {note && <p className="text-xs leading-5 text-[var(--muted-foreground)]">{note}</p>}
    {children}
  </div>;
}

/** The chosen swatch's ring: its own colour, pulled toward the text colour so a pale custom colour still shows a ring. */
const ringFor = (color: string) => `color-mix(in srgb, ${color} 72%, var(--foreground))`;

/**
 * The job's color: a native radio group of circles (arrows move the choice, one
 * tab stop), each ringed in its own color when chosen. The last circle opens
 * the native color well; it shows the custom color once one is picked, and the
 * conic wheel until then. `picked` is false while a color is still being
 * dragged around in that well.
 */
export function ColorSwatches({ value: color, onChange, labelledBy, describedBy, className }: { value: string; onChange: (color: string, picked: boolean) => void; labelledBy: string; describedBy?: string; className?: string }) {
  const radioName = `${useId()}-swatch`;
  const custom = !JOB_COLORS.some((swatch) => swatch.toLowerCase() === color.toLowerCase());
  const swatchClass = "relative grid size-11 cursor-pointer place-items-center rounded-full sm:size-9";
  const dotClass = "grid size-7 place-items-center rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] transition-[transform,box-shadow] duration-150 sm:size-6";
  const ringClass = "ring-2 ring-offset-2 ring-offset-[var(--card)]";
  const focusClass = "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-[var(--primary)]";

  return <div className={cn("flex flex-wrap items-center gap-0.5", className)} role="radiogroup" aria-labelledby={labelledBy} aria-describedby={describedBy}>
    {JOB_COLORS.map((swatch) => {
      const selected = swatch.toLowerCase() === color.toLowerCase();
      const name = JOB_COLOR_NAMES[swatch] ?? swatch;
      return <label key={swatch} title={name} className={cn(swatchClass, focusClass, "group")}>
        <input type="radio" name={radioName} value={swatch} checked={selected} onChange={() => onChange(swatch, true)} aria-label={name} className="sr-only" />
        <span aria-hidden="true" className={cn(dotClass, selected ? ringClass : "group-hover:scale-110")} style={{ background: swatch, ...(selected ? { "--tw-ring-color": ringFor(swatch) } : {}) } as CSSProperties}>
          {selected && <Check className="size-3.5" style={{ color: textOn(swatch) }} strokeWidth={3} />}
        </span>
      </label>;
    })}
    <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-[var(--border)]" />
    <label title={custom ? `Custom color ${color}` : "Pick a custom color"} className={cn(swatchClass, focusClass, "group")}>
      <input type="color" value={color} onChange={(event) => onChange(event.target.value, false)} aria-label="Custom color" className="absolute inset-0 size-full cursor-pointer opacity-0" />
      <span aria-hidden="true" className={cn(dotClass, "pointer-events-none", custom ? ringClass : "group-hover:scale-110")} style={custom ? { background: color, "--tw-ring-color": ringFor(color) } as CSSProperties : { background: "conic-gradient(from 90deg, #f04438, #f79009, #facc15, #12b76a, #0ea5e9, #6d5ce7, #ec4899, #f04438)" }}>
        {custom ? <Check className="size-3.5" style={{ color: textOn(color) }} strokeWidth={3} /> : <Plus className="size-3.5 text-white drop-shadow-[0_0_1.5px_rgb(0_0_0/0.6)]" strokeWidth={3} />}
      </span>
    </label>
  </div>;
}

function ColorField({ defaultValue, error, errorId }: { defaultValue: string; error?: string; errorId: string }) {
  const [color, setColor] = useState(defaultValue);
  const labelId = useId();
  return <SettingRow label="Color" labelId={labelId} hint="Marks this job on charts and the calendar." wide error={error} errorId={errorId}>
    <input type="hidden" name="color" value={color} />
    <ColorSwatches value={color} onChange={setColor} labelledBy={labelId} describedBy={error ? errorId : undefined} className="sm:justify-end" />
  </SettingRow>;
}

const UNPAID_BREAK_OPTIONS = UNPAID_BREAK_CHOICES.map((minutes) => ({ value: String(minutes), label: minutes ? unpaidBreakLabel(minutes) : "None" }));

/** The new job's fields, as setting rows. The input names are the contract of `createJob` and the keys of `errors`. */
function JobFields({ prefix, values, today, errors }: { prefix: string; values: FormValues; today: string; errors: FieldErrors }) {
  const fieldId = (field: string) => `${prefix}-${field}`;
  const errorId = (field: string) => `${prefix}-${field}-error`;
  const hintId = (field: string) => `${prefix}-${field}-hint`;

  return <div className="divide-y">
    <SettingRow label="Job name" labelFor={fieldId("name")} hint="How it shows on shifts, charts and the calendar." hintId={hintId("name")} error={errors.name} errorId={errorId("name")}>
      <input id={fieldId("name")} name="name" defaultValue={values.name} required maxLength={80} className="field-control" placeholder="e.g. Campus desk" {...fieldA11y(errorId("name"), errors.name, hintId("name"))} />
    </SettingRow>

    <ColorField defaultValue={values.color} error={errors.color} errorId={errorId("color")} />

    <SettingRow label="Hourly rate" labelFor={fieldId("rate")} hint="Copied onto every shift you log for this job." hintId={hintId("rate")} error={errors.hourlyRate} errorId={errorId("rate")}>
      <div className="relative">
        <FieldAffix side="left">$</FieldAffix>
        <input id={fieldId("rate")} name="hourlyRate" required inputMode="decimal" defaultValue={values.hourlyRate} placeholder="18.50" className="field-control !pl-8" {...fieldA11y(errorId("rate"), errors.hourlyRate, hintId("rate"))} />
      </div>
    </SettingRow>

    <SettingRow label="Tax rate" labelFor={fieldId("tax")} hint="The share of gross pay withheld for tax." hintId={hintId("tax")} error={errors.taxRate} errorId={errorId("tax")}>
      <div className="relative">
        <input id={fieldId("tax")} name="taxRate" required inputMode="decimal" defaultValue={values.taxRate} className="field-control !pr-10" {...fieldA11y(errorId("tax"), errors.taxRate, hintId("tax"))} />
        <FieldAffix>%</FieldAffix>
      </div>
    </SettingRow>

    <SettingRow label="Weekly limit" labelFor={fieldId("limit")} hint={<>Most hours for this job in a week. Blank for none; your limit across all jobs is in <Link href="/settings#week" className={linkClass}>Settings</Link>.</>} hintId={hintId("limit")} error={errors.weeklyLimitHours} errorId={errorId("limit")}>
      <div className="relative">
        <input id={fieldId("limit")} name="weeklyLimitHours" inputMode="decimal" autoComplete="off" defaultValue={values.weeklyLimitHours} placeholder="No limit" className="field-control !pr-16" {...fieldA11y(errorId("limit"), errors.weeklyLimitHours, hintId("limit"))} />
        <FieldAffix>hours</FieldAffix>
      </div>
    </SettingRow>

    <SettingRow label="Usual unpaid break" labelId={fieldId("unpaid-break")} hint="Filled in on each shift you add for this job. You can change it on any shift." error={errors.usualUnpaidBreak} errorId={errorId("unpaid-break")}>
      <PremiumSelect name="usualUnpaidBreak" labelledBy={fieldId("unpaid-break")} defaultValue={values.usualUnpaidBreak ?? "0"} options={UNPAID_BREAK_OPTIONS} invalid={Boolean(errors.usualUnpaidBreak)} describedBy={errors.usualUnpaidBreak ? errorId("unpaid-break") : undefined} />
    </SettingRow>

    <PayScheduleFields values={values} today={today} errors={errors} />
  </div>;
}

const lostForm = ({ message }: SaveFailure): FormActionState => ({ message });

export function CreateJobForm({ today, defaultColor = JOB_COLORS[0] }: { today: string; defaultColor?: string }) {
  const [save] = useState(() => keepForm(sendOnce(createJob), lostForm));
  const [state, formAction, pending] = useActionState(save, emptyFormState);
  const onSubmit = useActionForm(formAction, state);

  return <form action={formAction} onSubmit={onSubmit} className="grid gap-5">
    <JobFields prefix="new-job" today={today} errors={state.fieldErrors ?? {}} values={{ name: "", color: defaultColor, hourlyRate: "", taxRate: "0", weeklyLimitHours: "", usualUnpaidBreak: "0", payFrequency: "none" }} />
    <FormError message={state.message} />
    <FormFooter note={<>Next, you can add deductions and calendar settings on the job&apos;s page.</>}>
      <Button type="submit" disabled={pending}><PendingLabel pending={pending} label="Create job" pendingLabel="Creating…" /></Button>
    </FormFooter>
  </form>;
}
