"use client";

import { useActionState, useEffect, useRef, useState, type RefObject } from "react";
import { putJobPayOnPlannedShifts } from "@/app/actions/work";
import { useDisplay } from "@/components/display-provider";
import styles from "@/components/jobs/job-settings.module.css";
import { useCountTo } from "@/components/jobs/use-count-to";
import { Button, PendingLabel } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { FormError } from "@/components/ui/field-error";
import { useToast } from "@/components/ui/toast-provider";
import { useActionForm } from "@/components/ui/use-action-form";
import { formatCents, type PaySnapshot } from "@/lib/earnings";
import { emptyPlannedPayState, type PlannedPayState } from "@/lib/form-state";
import { olderPayLine, payChangeFrom, plannedShifts, type OlderPay } from "@/lib/planned-pay";
import { keepForm, type SaveFailure } from "@/lib/save-failure";
import { cn } from "@/lib/utils";

const lost = ({ message }: SaveFailure): PlannedPayState => ({ message, changed: null });

/** Typing in the pay's own boxes has stopped for this long: they are done, even if they stay in the box. */
const TYPED_MS = 900;
/** Lets the press that left a field land before the pop-up opens. */
const SETTLE_MS = 250;
/** `.dialog-pop` has left by then. */
const LEAVE_MS = 200;
/** The new amount starts rolling once the pop-up has landed. */
const ROLL_MS = 340;
const PAY_BOXES = "[name=hourlyRate], [name=taxRate]";

type Props = { jobId: string; name: string; pay: PaySnapshot; older: OlderPay[]; today: string; unsaved: boolean };

/**
 * Asks whether planned shifts should use the job's new pay. The pop-up opens by
 * itself when the pay is changed on this page. One line at the foot of the Pay
 * card says that shifts are still at older pay, so it can be done later too.
 * Nothing is drawn when every planned shift has the job's pay.
 *
 * `pay` is the job's pay as saved. `unsaved` is while other figures are typed.
 */
export function PlannedPay({ jobId, name, pay, older, today, unsaved }: Props) {
  const sheet = useRef<HTMLDialogElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  /** The press that ends on the scrim also began there, with no calendar open over it. */
  const pressedScrim = useRef(false);
  const busyRef = useRef(false);
  /** What is asked about, kept as it was until the pop-up has left: a save empties `older` at once. */
  const [asked, setAsked] = useState<OlderPay[] | null>(null);
  const [leaving, setLeaving] = useState(false);

  const saved = `${pay.hourlyRateCents}/${pay.taxRateBasisPoints}/${pay.deductions.map((deduction) => deduction.rateBasisPoints).join("+")}`;
  const [seen, setSeen] = useState(saved);
  /** The pay was changed here, and nobody has been asked yet. */
  const [due, setDue] = useState(false);
  if (saved !== seen) { setSeen(saved); setDue(true); }

  // Never over someone who is still typing: it would take the keys meant for the box.
  const waiting = due && !unsaved && older.length > 0 && asked === null;
  useEffect(() => {
    if (!waiting) return;
    let timer = 0;
    const ask = () => {
      const box = document.activeElement;
      const typing = box instanceof HTMLInputElement && !box.matches(PAY_BOXES) && box.type !== "radio" && box.type !== "checkbox";
      // Another window is open, or a deduction is being typed: when that ends.
      if (typing || document.querySelector("dialog[open]")) { wait(); return; }
      setDue(false);
      setAsked(older);
    };
    const wait = () => { clearTimeout(timer); timer = window.setTimeout(ask, document.activeElement instanceof HTMLInputElement ? TYPED_MS : SETTLE_MS); };
    const signs = ["input", "keydown", "pointerdown", "focusout"] as const;
    for (const sign of signs) document.addEventListener(sign, wait);
    wait();
    return () => { clearTimeout(timer); for (const sign of signs) document.removeEventListener(sign, wait); };
  }, [waiting, older]);

  useEffect(() => {
    if (!asked || sheet.current!.open) return;
    // Left first, or closing hands the focus back to the box and a phone opens its keyboard.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    sheet.current!.showModal();
  }, [asked]);

  useEffect(() => {
    if (!leaving) return;
    openButton.current?.focus({ preventScroll: true });
    const timer = window.setTimeout(() => { setLeaving(false); setAsked(null); }, LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  const close = () => sheet.current?.close();

  return <>
    {older.length > 0 && <div className={cn(styles.cutIn, "mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 rounded-2xl bg-[var(--surface-subtle)] px-4 py-3")}>
      <p className="min-w-0 text-sm">{olderPayLine(older, pay.hourlyRateCents)}</p>
      <Button ref={openButton} type="button" variant="outline" aria-haspopup="dialog" className="h-11 sm:h-10" disabled={unsaved} onClick={() => { setDue(false); setAsked(older); }}>Use the new pay</Button>
    </div>}
    <dialog ref={sheet} aria-labelledby="planned-pay-title" className={cn(styles.ask, "dialog-pop text-[var(--foreground)]")}
      onPointerDown={(event) => { pressedScrim.current = event.target === sheet.current && !sheet.current.querySelector("[aria-expanded=true]"); }}
      onClick={(event) => { if (event.target === sheet.current && pressedScrim.current && !busyRef.current) close(); }}
      onCancel={(event) => { if (busyRef.current) event.preventDefault(); }}
      onClose={() => setLeaving(true)}>
      {asked && <Question jobId={jobId} name={name} pay={pay} older={asked} today={today} busyRef={busyRef} onClose={close} />}
    </dialog>
  </>;
}

/** The question on a slip of the same paper as the pay stub: what the shifts pay now, and what they would. */
function Question({ jobId, name, pay, older, today, busyRef, onClose }: Omit<Props, "unsaved"> & { busyRef: RefObject<boolean>; onClose: () => void }) {
  const { toast } = useToast();
  const { dayLabel } = useDisplay();
  const [from, setFrom] = useState(today);
  const [state, action, pending] = useActionState(keepForm<PlannedPayState>(async (previous, form) => {
    const result = await putJobPayOnPlannedShifts(previous, form);
    if (result.changed !== null) { onClose(); toast(result.changed ? `New pay on ${plannedShifts(result.changed)}` : "No planned shifts needed a change"); }
    return result;
  }, lost), emptyPlannedPayState);
  const onSubmit = useActionForm(action);
  useEffect(() => { busyRef.current = pending; return () => { busyRef.current = false; }; }, [busyRef, pending]);

  const change = payChangeFrom(older, from);
  const day = (value: string) => dayLabel(value, "MMM d");
  const days = change.first && change.last ? change.first === change.last ? day(change.first) : `${day(change.first)} to ${day(change.last)}` : null;

  // It opens on what the shifts pay now, and rolls from there to what they would.
  const [landed, setLanded] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => setLanded(true), ROLL_MS); return () => clearTimeout(timer); }, []);
  const amount = useCountTo(landed ? change.newNetCents : change.netCents);

  return <form action={action} onSubmit={onSubmit} className="relative">
    <span aria-hidden="true" className={styles.slip}><span className={styles.slipPaper} /></span>
    <input type="hidden" name="jobId" value={jobId} />
    {/* Takes the focus as it opens, so an Enter meant for the box that was typed in changes nothing. */}
    <div tabIndex={-1} autoFocus className="px-5 pb-4 pt-[1.1875rem] outline-none">
      <p className="flex items-center gap-2.5 text-sm font-semibold">
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-[var(--job)]" />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <span className="text-[13px] font-medium text-[var(--muted-foreground)]">New pay</span>
      </p>
      <h3 id="planned-pay-title" className="mt-3.5 text-balance font-display text-xl font-semibold leading-[1.2] tracking-[-0.03em]">Use the new pay for planned shifts too?</h3>
      <p className="mt-1.5 text-pretty text-[13px] leading-5 text-[var(--muted-foreground)]">{olderPayLine(older, pay.hourlyRateCents)} Shifts that have already started keep their pay.</p>
    </div>

    <div className={styles.slipPart}>
      <label htmlFor="planned-pay-from" className="mb-1.5 block text-sm font-semibold">New pay starts on</label>
      <DateField id="planned-pay-from" name="from" value={from} onChange={setFrom} today={today} min={today} ariaLabel="New pay starts on" describedBy="planned-pay-change" compactLabel />
    </div>

    <div className={styles.slipPart}>
      <p id="planned-pay-change" aria-live="polite" className="sr-only">
        {days ? `${plannedShifts(change.count)}, ${days}. Take-home goes from ${formatCents(change.netCents)} to ${formatCents(change.newNetCents)}.` : `No planned shifts from ${day(from)} on.`}
      </p>
      <div aria-hidden="true" className="text-sm leading-[1.375rem]">
        <p className="flex justify-between gap-3 font-semibold"><span>{plannedShifts(change.count)}</span><span className="tabular-nums">{days ?? `from ${day(from)}`}</span></p>
        <p className="flex justify-between gap-3 py-px text-[var(--muted-foreground)]"><span>Take-home now</span><span className="tabular-nums">{formatCents(change.netCents)}</span></p>
        <p className="mt-1.5 flex items-end justify-between gap-3 font-semibold"><span>With the new pay</span><span className={cn(styles.money, "text-[2.375rem] leading-none")}>{formatCents(amount)}</span></p>
      </div>
    </div>

    <div className={styles.slipPart}>
      {state.message && <div className="mb-3"><FormError message={state.message} /></div>}
      <div className="flex gap-2">
        <Button className="h-11 min-w-0 flex-1" disabled={pending || !change.count}><PendingLabel pending={pending} label={`Update ${change.count === 1 ? "1 shift" : `${change.count} shifts`}`} pendingLabel="Updating…" /></Button>
        <Button type="button" variant="ghost" className="h-11" disabled={pending} onClick={onClose}>Not now</Button>
      </div>
    </div>
  </form>;
}
