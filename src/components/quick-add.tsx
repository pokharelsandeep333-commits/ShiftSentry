"use client";

import { useActionState, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BriefcaseBusiness, CalendarPlus, ChevronRight, LoaderCircle, Play, Plus, type LucideIcon } from "lucide-react";
import { useDisplay } from "@/components/display-provider";
import { clockJobPreference, startClock, stopClock } from "@/components/shifts/clock-actions";
import { Button, PendingLabel, buttonVariants } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-provider";
import { useActionForm } from "@/components/ui/use-action-form";
import { emptyTimerState, type TimerActionState } from "@/lib/form-state";
import { quickAddRows, type QuickAddRow } from "@/lib/quick-add";
import { withReturn } from "@/lib/return-path";
import { LONG_TIMER_MS, formatElapsed } from "@/lib/shift-timer";
import { breakThatFits } from "@/lib/time";
import { unpaidBreakLabel } from "@/lib/unpaid-break";
import { cn } from "@/lib/utils";
import type { WeekMeterSource } from "@/lib/week-meter";

/** Every page has the plus button but the two that are already the shift form. */
export const hasQuickAdd = (pathname: string) => !/^\/shifts\/(new|[^/]+\/edit)$/.test(pathname);

const roundButton = "press pointer-events-auto grid size-[3.625rem] shrink-0 place-items-center rounded-full bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[0_12px_28px_-10px_var(--primary-glow),0_4px_12px_-4px_rgb(16_24_40/0.3)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)]";
const rowClass = "flex w-full items-center gap-3 px-5 text-left outline-none transition-colors hover:bg-[var(--surface-subtle)] focus-visible:bg-[var(--surface-subtle)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)]";

/**
 * The round button beside the phone's tab bar, and the sheet it opens: clock
 * into a job in two taps from any page, clock out, or go to the shift form.
 *
 * `week` is the header's own figures (`useLatestWeek`), so the hours here are
 * the hours there. It is undefined until they arrive and null when they could
 * not be read; the sheet then still offers the form. The sheet is a modal
 * `<dialog>`, for its focus trap, Escape and the return of focus, and it draws
 * the button again as a cross in the same place, because everything outside a
 * modal is out of reach.
 */
export function QuickAdd({ week }: { week: WeekMeterSource | null | undefined }) {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // What the sheet was opened on. A new one each time, so a refusal read last time is gone.
  const [opened, setOpened] = useState<{ at: Date; from: string } | null>(null);
  const close = () => dialog.current?.close();

  // Once the sheet is drawn. The focus is put on its first job, because the
  // browser would pick the list itself when the list is long enough to scroll.
  useLayoutEffect(() => {
    const sheet = dialog.current;
    if (!opened || !sheet || sheet.open) return;
    sheet.showModal();
    sheet.querySelector<HTMLElement>("button, a")?.focus({ preventScroll: true });
  }, [opened]);

  // The browser's Back goes to another page under an open sheet.
  useEffect(() => () => { dialog.current?.close(); }, [pathname]);

  const open = () => setOpened({ at: new Date(), from: `${window.location.pathname}${window.location.search}` });
  const onPress = (event: MouseEvent<HTMLDialogElement>) => { if (event.target === dialog.current) close(); };

  return <>
    <button type="button" onClick={open} aria-haspopup="dialog" aria-label="Add a shift or clock in" className={roundButton}><Plus className="size-6" strokeWidth={2.2} aria-hidden="true" /></button>
    <dialog ref={dialog} aria-labelledby={titleId} onClick={onPress} className="quick-add dialog-pop pointer-events-auto text-[var(--foreground)] lg:hidden">
      <div className="flex min-h-0 flex-col overflow-hidden rounded-[1.375rem] border bg-[var(--card)] shadow-2xl shadow-black/25">
        {opened && <Sheet key={opened.at.getTime()} titleId={titleId} week={week} openedAt={opened.at} from={opened.from} close={close} />}
      </div>
      <button type="button" onClick={close} aria-label="Close" className={cn(roundButton, "quick-add-close justify-self-end")}><Plus className="size-6" strokeWidth={2.2} aria-hidden="true" /></button>
    </dialog>
  </>;
}

function Sheet({ titleId, week, openedAt, from, close }: { titleId: string; week: WeekMeterSource | null | undefined; openedAt: Date; from: string; close: () => void }) {
  const noJobs = week?.clockJobs.length === 0;
  return <>
    {week?.timer
      ? <Running titleId={titleId} week={week} timer={week.timer} openedAt={openedAt} from={from} close={close} />
      : week && !noJobs
        ? <ClockIn titleId={titleId} rows={quickAddRows(week, openedAt)} timeZone={week.timeZone} from={from} close={close} />
        : <h2 id={titleId} className="sr-only">Add</h2>}
    {noJobs
      ? <SheetLink href="/jobs/new" icon={BriefcaseBusiness} label="Add a job" detail="Every shift belongs to a job" close={close} />
      : <SheetLink href={withReturn("/shifts/new", from)} icon={CalendarPlus} label="Add a shift" detail="Worked or planned, once or every week" close={close} />}
  </>;
}

/** One tap clocks in. The list scrolls when the jobs do not fit, so adding a shift stays in reach below it. */
function ClockIn({ titleId, rows, timeZone, from, close }: { titleId: string; rows: QuickAddRow[]; timeZone: string; from: string; close: () => void }) {
  const { toast } = useToast();
  const [state, action, pending] = useActionState(async (previous: TimerActionState, form: FormData) => {
    const result = await startClock(previous, form);
    if (!result.message) {
      const job = rows.find((row) => row.id === form.get("jobId"));
      if (job) clockJobPreference.write(job.id);
      close();
      toast(job ? `Clocked in at ${job.name}` : "Clocked in");
    }
    return result;
  }, emptyTimerState);
  const onSubmit = useActionForm(action);
  const [chosen, setChosen] = useState("");

  return <>
    <h2 id={titleId} className="px-5 pb-1 pt-4 font-display text-base font-semibold">Clock in now</h2>
    <form action={action} onSubmit={onSubmit} className="min-h-0 overflow-y-auto overscroll-contain pb-1.5">
      {rows.map((row) => <button key={row.id} type="submit" name="jobId" value={row.id} onClick={() => setChosen(row.id)} aria-disabled={pending || undefined} className={cn(rowClass, "min-h-14 py-2", pending && "pointer-events-none", pending && chosen !== row.id && "opacity-50")} style={{ "--job": row.color } as CSSProperties}>
        <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-[var(--job)]" />
        <span className="sr-only">Clock in at </span>
        <span className="min-w-0 flex-1 text-[15px] font-medium leading-tight wrap-anywhere">{row.name}</span>
        <RowNote row={row} timeZone={timeZone} />
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--primary-soft)] text-[var(--primary)]">{pending && chosen === row.id ? <LoaderCircle className="size-4 animate-spin" /> : <Play className="size-4 translate-x-px" fill="currentColor" strokeWidth={0} />}</span>
      </button>)}
    </form>
    <Problem state={state} from={from} linkLabel="Edit that shift" close={close} />
  </>;
}

function RowNote({ row: { note, tone }, timeZone }: { row: QuickAddRow; timeZone: string }) {
  const { formatMinutes, stamp } = useDisplay();
  const words = note.kind === "planned" ? `Planned until ${stamp(note.until, timeZone, "h:mm a")}` : note.kind === "left" ? `${formatMinutes(note.minutes)} left` : `${formatMinutes(note.minutes)} this week`;
  return <span className={cn("shrink-0 text-[13px] tabular-nums text-[var(--muted-foreground)]", tone === "warning" && "font-semibold text-[var(--warning-ink)]", tone === "danger" && "font-semibold text-[var(--danger-ink)]")}>{words}</span>;
}

/**
 * The running clock, and one tap to stop it. A clock left on for half a day was
 * probably forgotten, and one at an archived job cannot be logged, so those go
 * to the card on the Overview, which explains and offers the ways out.
 */
function Running({ titleId, week, timer, openedAt, from, close }: { titleId: string; week: WeekMeterSource; timer: NonNullable<WeekMeterSource["timer"]>; openedAt: Date; from: string; close: () => void }) {
  const { toast } = useToast();
  const [now, setNow] = useState(openedAt.getTime());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const [state, action, pending] = useActionState(async (previous: TimerActionState, form: FormData) => {
    const result = await stopClock(previous, form);
    if (!result.message) { close(); toast(result.logged); }
    return result;
  }, emptyTimerState);
  const onSubmit = useActionForm(action);
  const active = week.clockJobs.find((job) => job.id === timer.jobId);
  const job = active ?? week.jobs.find((candidate) => candidate.id === timer.jobId);
  const elapsed = now - Date.parse(timer.startedAt);
  const unpaidBreak = breakThatFits(timer.unpaidBreakMinutes, Math.floor(elapsed / 60_000));
  const needsCard = elapsed > LONG_TIMER_MS || (!active && !timer.adopted);

  return <>
    <div className="flex items-center gap-3 px-5 py-4" style={{ "--clock-job": job?.color ?? "var(--primary)" } as CSSProperties}>
      <div className="min-w-0 flex-1">
        <h2 id={titleId} className="flex items-center gap-2.5 text-[15px] font-medium leading-tight">
          <span aria-hidden="true" className="relative flex size-2.5 shrink-0"><span className="absolute inset-0 animate-ping rounded-full bg-[var(--clock-job)] opacity-60" /><span className="relative size-2.5 rounded-full bg-[var(--clock-job)]" /></span>
          <span className="min-w-0 wrap-anywhere"><span className="sr-only">On the clock at </span>{job?.name ?? "On the clock"}</span>
        </h2>
        <p className="mt-1 font-display text-2xl font-semibold leading-none tracking-[-0.02em] tabular-nums">{formatElapsed(elapsed)}</p>
        {unpaidBreak > 0 && !needsCard && <p className="mt-1.5 text-[13px] leading-snug text-[var(--muted-foreground)]">{unpaidBreakLabel(unpaidBreak)} unpaid break comes off</p>}
      </div>
      {needsCard
        ? <Link href="/#clock" onClick={close} className={cn(buttonVariants(), "shrink-0 rounded-full")}>Open the clock</Link>
        : <form action={action} onSubmit={onSubmit} className="shrink-0">
            <input type="hidden" name="startedAt" value={timer.startedAt} />
            <Button type="submit" disabled={pending} className="rounded-full"><PendingLabel pending={pending} label="Clock out" pendingLabel="Logging…" /></Button>
          </form>}
    </div>
    <Problem state={state} from={from} linkLabel="Fix the times" close={close} />
  </>;
}

function SheetLink({ href, icon: Icon, label, detail, close }: { href: string; icon: LucideIcon; label: string; detail: string; close: () => void }) {
  return <Link href={href} onClick={close} className={cn(rowClass, "min-h-16 shrink-0 border-t py-2.5 first:border-t-0 [h2.sr-only+&]:border-t-0")}>
    <Icon aria-hidden="true" className="size-5 shrink-0 text-[var(--primary)]" />
    <span className="min-w-0 flex-1 text-[15px] font-medium leading-tight">{label}<span className="mt-0.5 block text-[13px] font-normal text-[var(--muted-foreground)]">{detail}</span></span>
    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[var(--muted-foreground)]" />
  </Link>;
}

/** Why the clock would not start or stop, with the shift to fix. */
function Problem({ state, from, linkLabel, close }: { state: TimerActionState; from: string; linkLabel: string; close: () => void }) {
  if (!state.message) return null;
  return <p role="alert" className="mx-4 mb-3.5 shrink-0 rounded-xl bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2.5 text-sm leading-6 text-[var(--danger-ink)]">
    {state.message}{state.editHref && <> <Link href={withReturn(state.editHref, from)} onClick={close} className="font-semibold underline underline-offset-2">{linkLabel}</Link></>}
  </p>;
}
