"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { putJobPayOnPlannedShifts } from "@/app/actions/work";
import { useDisplay } from "@/components/display-provider";
import styles from "@/components/jobs/job-settings.module.css";
import { Button, PendingLabel } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { FormError } from "@/components/ui/field-error";
import { useToast } from "@/components/ui/toast-provider";
import { useActionForm } from "@/components/ui/use-action-form";
import { glidePageTo } from "@/lib/animate-scroll";
import { formatCents, type PaySnapshot } from "@/lib/earnings";
import { emptyPlannedPayState, type PlannedPayState } from "@/lib/form-state";
import { olderPayLine, payChangeFrom, plannedShifts, type OlderPay } from "@/lib/planned-pay";
import { keepForm, type SaveFailure } from "@/lib/save-failure";
import { cn } from "@/lib/utils";

const lost = ({ message }: SaveFailure): PlannedPayState => ({ message, changed: null });

/** What floats over the foot of the page: the stub's bar, and on a phone the tab bar under it. */
const FOOT = { phone: 156, computer: 88 };
/** Lets the press that left the field land before the page moves. */
const SETTLE_MS = 250;

type Props = { jobId: string; pay: PaySnapshot; older: OlderPay[]; today: string; unsaved: boolean };

/**
 * Asks whether planned shifts should use the job's new pay. It opens by itself
 * when the pay is changed on this page. Otherwise, and after "Not now", one line
 * says that shifts are still at older pay, so it can be done later too. Nothing
 * is drawn when every planned shift has the job's pay.
 *
 * `pay` is the job's pay as saved. `unsaved` is while other figures are typed.
 */
export function PlannedPay(props: Props) {
  const { pay, older } = props;
  /** `asked`: it opened by itself, so it may be out of sight. */
  const [open, setOpen] = useState<false | "asked" | "pressed">(false);
  const openButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  const saved = `${pay.hourlyRateCents}/${pay.taxRateBasisPoints}/${pay.deductions.map((deduction) => deduction.rateBasisPoints).join("+")}`;
  const [seen, setSeen] = useState(saved);
  if (saved !== seen) { setSeen(saved); setOpen("asked"); }

  // The button that had the focus is gone: back to the line, when it is still there.
  useEffect(() => {
    if (open || !returnFocus.current) return;
    returnFocus.current = false;
    openButton.current?.focus({ preventScroll: true });
  }, [open]);
  const close = () => { returnFocus.current = true; setOpen(false); };

  if (!older.length) return null;
  if (open) return <Question {...props} asked={open === "asked"} onClose={close} />;
  return <div className={cn(styles.cutIn, "mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-2xl bg-[var(--surface-subtle)] px-4 py-3")}>
    <p className="min-w-0 text-sm">{olderPayLine(older, pay.hourlyRateCents)}</p>
    <Button ref={openButton} type="button" variant="outline" className="h-11 sm:h-10" onClick={() => setOpen("pressed")}>Use the new pay</Button>
  </div>;
}

function Question({ jobId, pay, older, today, unsaved, asked, onClose }: Props & { asked: boolean; onClose: () => void }) {
  const box = useRef<HTMLFormElement>(null);
  const { toast } = useToast();
  const { dayLabel } = useDisplay();
  const [from, setFrom] = useState(today);
  const [state, action, pending] = useActionState(keepForm<PlannedPayState>(async (previous, form) => {
    const result = await putJobPayOnPlannedShifts(previous, form);
    if (result.changed !== null) { onClose(); toast(result.changed ? `New pay on ${plannedShifts(result.changed)}` : "No planned shifts needed a change"); }
    return result;
  }, lost), emptyPlannedPayState);
  const onSubmit = useActionForm(action);

  // Under the rate that was typed it can be below the screen, or behind the bars
  // at its foot. Shown once, and never while something is being typed.
  useEffect(() => {
    if (!asked) return;
    let timer = 0;
    let stop = () => {};
    const show = () => {
      if (document.activeElement instanceof HTMLInputElement) return;
      document.removeEventListener("focusout", wait);
      const { top, bottom, height } = box.current!.getBoundingClientRect();
      const room = window.innerHeight - (window.innerWidth < 1024 ? FOOT.phone : FOOT.computer);
      if (top < 0 || bottom > room) stop = glidePageTo(box.current!, Math.max(16, room - height));
    };
    const wait = () => { clearTimeout(timer); timer = window.setTimeout(show, SETTLE_MS); };
    document.addEventListener("focusout", wait);
    wait();
    return () => { clearTimeout(timer); document.removeEventListener("focusout", wait); stop(); };
  }, [asked]);

  const change = payChangeFrom(older, from);
  const day = (value: string) => dayLabel(value, "MMM d");

  return <form ref={box} action={action} onSubmit={onSubmit} aria-labelledby="planned-pay-title" className={cn(styles.cutIn, "mt-5 rounded-2xl bg-[var(--surface-subtle)] p-4")}>
    <input type="hidden" name="jobId" value={jobId} />
    <h3 id="planned-pay-title" className="text-pretty text-[0.9375rem] font-semibold">Use the new pay for planned shifts too?</h3>
    <p className="mt-1 text-pretty text-[13px] leading-5 text-[var(--muted-foreground)]">{olderPayLine(older, pay.hourlyRateCents)} Shifts that have already started keep their pay.</p>
    <div className="mt-3.5 max-w-60">
      <label htmlFor="planned-pay-from" className="mb-1.5 block text-sm font-semibold">New pay starts on</label>
      <DateField id="planned-pay-from" name="from" value={from} onChange={setFrom} today={today} min={today} ariaLabel="New pay starts on" describedBy="planned-pay-change" compactLabel />
    </div>
    <p id="planned-pay-change" aria-live="polite" className="mt-3 text-pretty text-sm">
      {change.first && change.last
        ? <>{plannedShifts(change.count)}, {change.first === change.last ? day(change.first) : <>{day(change.first)} to {day(change.last)}</>}. Take-home goes from <span className="tabular-nums">{formatCents(change.netCents)}</span> to <strong className="font-semibold tabular-nums">{formatCents(change.newNetCents)}</strong>.</>
        : <>No planned shifts from {day(from)} on.</>}
    </p>
    {state.message && <div className="mt-3"><FormError message={state.message} /></div>}
    <div className="mt-4 flex flex-wrap gap-2">
      <Button className="h-11 sm:h-10" disabled={pending || unsaved || !change.count}><PendingLabel pending={pending} label={`Update ${change.count === 1 ? "1 shift" : `${change.count} shifts`}`} pendingLabel="Updating…" /></Button>
      <Button type="button" variant="ghost" className="h-11 sm:h-10" disabled={pending} onClick={onClose}>Not now</Button>
    </div>
  </form>;
}
