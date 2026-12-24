"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { addJobDeduction, deleteJobDeduction } from "@/app/actions/work";
import { formatPercent } from "@/components/jobs/job-summary";
import styles from "@/components/jobs/job-settings.module.css";
import { FieldAffix } from "@/components/settings/setting-row";
import { Button, PendingLabel } from "@/components/ui/button";
import { FieldError, FormError, fieldA11y } from "@/components/ui/field-error";
import { useToast } from "@/components/ui/toast-provider";
import { useActionForm } from "@/components/ui/use-action-form";
import { sendOnce } from "@/lib/add-once";
import { formatCents } from "@/lib/earnings";
import { emptySavedFormState, type SavedFormState } from "@/lib/form-state";
import { keepForm, type SaveFailure } from "@/lib/save-failure";
import { cn } from "@/lib/utils";

export type JobDeduction = { id: string; name: string; rate_basis_points: number };

const lost = ({ message }: SaveFailure): SavedFormState => ({ message, savedAt: null });

/** What a share of the hour comes to, with its minus sign. */
export function CutAmount({ cents, strong = false }: { cents: number; strong?: boolean }) {
  return <span className={cn("text-right text-sm tabular-nums", strong ? "font-semibold" : "font-medium")}>{cents ? `−${formatCents(cents)}` : formatCents(0)}</span>;
}

/**
 * A job's deductions under its tax: each with what it takes from an hour, the
 * total, and a form that opens in place to add one. Both actions answer here,
 * so the page keeps its place; the new list arrives with the answer.
 */
export function JobDeductions({ jobId, deductions, hourCents, taxBasisPoints }: { jobId: string; deductions: JobDeduction[]; hourCents: number; taxBasisPoints: number }) {
  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const share = (basisPoints: number) => Math.round((hourCents * basisPoints) / 10_000);
  const taken = deductions.reduce((total, deduction) => total + share(deduction.rate_basis_points), share(taxBasisPoints));
  const withheld = deductions.reduce((total, deduction) => total + deduction.rate_basis_points, taxBasisPoints);

  // The control that had the focus is gone, so it goes to the button left in its place.
  useEffect(() => {
    if (!returnFocus.current || !addButton.current) return;
    returnFocus.current = false;
    addButton.current.focus({ preventScroll: true });
  });
  const close = () => { returnFocus.current = true; setAdding(false); };

  return <div id="deductions">
    {deductions.map((deduction) => <Deduction key={deduction.id} deduction={deduction} cents={share(deduction.rate_basis_points)} onRemoved={() => { returnFocus.current = true; }} />)}
    <div className={styles.cut}>
      <p className="text-sm font-semibold">Withheld in total</p>
      <p className="pr-3.5 text-right text-sm font-semibold tabular-nums">{formatPercent(withheld)}</p>
      <CutAmount cents={Math.min(taken, hourCents)} strong />
      <span />
    </div>
    {adding ? <AddDeduction jobId={jobId} onClose={close} />
      : <Button ref={addButton} type="button" variant="outline" className="mt-2 h-11 gap-2 sm:h-10" onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden="true" />Add deduction</Button>}
  </div>;
}

function Deduction({ deduction, cents, onRemoved }: { deduction: JobDeduction; cents: number; onRemoved: () => void }) {
  const { toast } = useToast();
  const [state, remove, pending] = useActionState(keepForm<SavedFormState>(async (previous, form) => {
    const result = await deleteJobDeduction(previous, form);
    if (result.savedAt !== null) { onRemoved(); toast(`${deduction.name} removed`); }
    return result;
  }, lost), emptySavedFormState);
  const onSubmit = useActionForm(remove);

  return <div className={styles.cutIn}>
    <div className={cn(styles.cut, "transition-opacity", pending && "opacity-50")}>
      <p className="min-w-0 py-2 text-sm font-semibold wrap-anywhere">{deduction.name}</p>
      <p className="pr-3.5 text-right text-sm font-medium tabular-nums">{formatPercent(deduction.rate_basis_points)}</p>
      <CutAmount cents={cents} />
      <form action={remove} onSubmit={onSubmit}>
        <input type="hidden" name="id" value={deduction.id} />
        <Button variant="ghost" size="icon" disabled={pending} aria-label={`Remove ${deduction.name}`} title={`Remove ${deduction.name}`} className="text-[var(--muted-foreground)]"><X className="size-4" aria-hidden="true" /></Button>
      </form>
    </div>
    <FormError message={state.message} />
  </div>;
}

function AddDeduction({ jobId, onClose }: { jobId: string; onClose: () => void }) {
  const { toast } = useToast();
  const [send] = useState(() => sendOnce(addJobDeduction, (state) => state.savedAt !== null));
  const [state, action, pending] = useActionState(keepForm<SavedFormState>(async (previous, form) => {
    const result = await send(previous, form);
    if (result.savedAt !== null) { onClose(); toast("Deduction added"); }
    return result;
  }, lost), emptySavedFormState);
  const onSubmit = useActionForm(action, state);
  const errors = state.fieldErrors ?? {};

  return <form action={action} onSubmit={onSubmit} aria-label="Add a deduction" onKeyDown={(event) => { if (event.key === "Escape") onClose(); }} className={cn(styles.cutIn, "mt-1 grid gap-3 rounded-2xl bg-[var(--surface-subtle)] p-3.5")}>
    <input type="hidden" name="jobId" value={jobId} />
    <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
      <div className="min-w-0">
        <label htmlFor="deduction-name" className="mb-1.5 block text-sm font-semibold">Name</label>
        <input id="deduction-name" name="name" required autoFocus maxLength={80} placeholder="e.g. Retirement" className="field-control" {...fieldA11y("deduction-name-error", errors.name)} />
      </div>
      <div className="min-w-0">
        <label htmlFor="deduction-rate" className="mb-1.5 block text-sm font-semibold">Rate</label>
        <div className="relative">
          <input id="deduction-rate" name="rate" required placeholder="3.00" inputMode="decimal" className="field-control !pr-9" {...fieldA11y("deduction-rate-error", errors.rate)} />
          <FieldAffix>%</FieldAffix>
        </div>
      </div>
    </div>
    <FieldError id="deduction-name-error" message={errors.name} />
    <FieldError id="deduction-rate-error" message={errors.rate} />
    <FormError message={state.message} />
    <div className="flex justify-end gap-2">
      <Button type="button" variant="ghost" disabled={pending} onClick={onClose}>Cancel</Button>
      <Button disabled={pending}><PendingLabel pending={pending} label="Add deduction" pendingLabel="Adding…" /></Button>
    </div>
  </form>;
}
