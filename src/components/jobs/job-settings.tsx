"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { ChevronUp, X } from "lucide-react";
import { updateJobDetails } from "@/app/actions/work";
import { textOn } from "@/components/calendar/item-style";
import { useDisplay } from "@/components/display-provider";
import { BackToJobs } from "@/components/jobs/back-to-jobs";
import type { EditorJob } from "@/components/jobs/job-editor";
import { CutAmount, JobDeductions } from "@/components/jobs/job-deductions";
import { ColorSwatches } from "@/components/jobs/job-forms";
import styles from "@/components/jobs/job-settings.module.css";
import { JobAvatar } from "@/components/jobs/job-summary";
import { JobTabs } from "@/components/jobs/job-tabs";
import { PayCalendar } from "@/components/jobs/pay-calendar";
import { PayStub, type StubPart } from "@/components/jobs/pay-stub";
import { SettingsCard } from "@/components/jobs/settings-card";
import { CardField, FieldAffix } from "@/components/settings/setting-row";
import { Button, buttonVariants } from "@/components/ui/button";
import { ChoiceTiles } from "@/components/ui/choice-tiles";
import { FieldError, fieldA11y } from "@/components/ui/field-error";
import { NumberStepper } from "@/components/ui/number-stepper";
import { AutoSaveProblem, AutoSaveStatus, PICK_DELAY_MS, TYPING_PAUSE_MS, useAutoSave } from "@/components/ui/use-auto-save";
import { glidePageTo } from "@/lib/animate-scroll";
import type { FormValues } from "@/lib/auto-saver";
import { calculateEarnings, formatCents, parseMoneyToCents, parsePercentToBasisPoints, type PaySnapshot } from "@/lib/earnings";
import { PAY_FIELDS, jobFormValues, postedJobValues, sameFieldValue, scheduleOfValues } from "@/lib/form-values";
import { addDays, type PayFrequency } from "@/lib/pay-period";
import { UNPAID_BREAK_CHOICES, unpaidBreakLabel } from "@/lib/unpaid-break";
import { MAX_WEEKLY_HOURS, readWeeklyLimit } from "@/lib/weekly-limit";
import { cn } from "@/lib/utils";

const linkClass = "font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]";

const FREQUENCIES: { value: PayFrequency; label: string }[] = [
  { value: "none", label: "No schedule" },
  { value: "1w", label: "Every week" },
  { value: "2w", label: "Every 2 weeks" },
  { value: "3w", label: "Every 3 weeks" },
  { value: "4w", label: "Every 4 weeks" },
  { value: "monthly", label: "Monthly" },
];
const UNPAID_BREAKS = UNPAID_BREAK_CHOICES.map((minutes) => ({ value: String(minutes), label: minutes === 60 ? "1h" : minutes ? `${minutes}m` : "None", name: minutes ? unpaidBreakLabel(minutes) : "None" }));

/** The cards whose fields save together. The save says how it went in the one last changed. */
type DetailCard = "details" | "pay" | "hours" | "pay-period";

/** The part of the stub each card belongs to. The rest light none. */
const STUB_PARTS: Record<string, StubPart> = { details: "pay", pay: "pay", hours: "hours", "pay-period": "pay-period" };
/** How far below the top of the screen a card stops when its part of the stub is pressed. */
const GLIDE_GAP = 16;
/** How far a card rises, and over how much of the screen, as it is scrolled into view. */
const RISE_PX = 44;
const RISE_SCREEN = 0.28;

/**
 * Lights the stub's part for the card being read, and lets cards further down
 * rise as they are scrolled into view, by the scroll itself. A card that has
 * arrived drops its styles for good, because a transform left on it would trap
 * the lists that open inside. Set by hand, not by CSS, so it moves with the
 * computer's own animations turned off.
 */
function useCardScroll() {
  const cards = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<StubPart | null>("pay");

  useEffect(() => {
    const list = [...(cards.current?.querySelectorAll<HTMLElement>("[data-card]") ?? [])];
    const waiting = new Set(list.filter((card) => card.getBoundingClientRect().top > window.innerHeight));
    let frame = 0;
    const settle = (card: HTMLElement) => { card.style.translate = ""; card.style.opacity = ""; waiting.delete(card); };
    const draw = () => {
      frame = 0;
      const height = window.innerHeight;
      let reading = list[0];
      for (const card of list) if (card.offsetTop - list[0].offsetTop + list[0].getBoundingClientRect().top < height * 0.5) reading = card;
      setActive(STUB_PARTS[reading?.id] ?? null);
      for (const card of waiting) {
        const moved = Number.parseFloat(card.style.translate.split(" ")[1] ?? "0") || 0;
        const arrived = Math.min(1, Math.max(0, (height - (card.getBoundingClientRect().top - moved)) / (height * RISE_SCREEN)));
        if (arrived >= 1) settle(card);
        else { card.style.translate = `0 ${(RISE_PX * (1 - arrived)).toFixed(1)}px`; card.style.opacity = String(0.2 + 0.8 * arrived); }
      }
    };
    const schedule = () => { frame ||= requestAnimationFrame(draw); };
    draw();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
      waiting.forEach(settle);
    };
  }, []);

  return { cards, active, setActive };
}

/**
 * A job's pay and settings: its banner, a card for each thing it is set to, and
 * a pay stub beside them that follows every change as it is typed. There is no
 * Save button: a pick saves at once and typing after a pause or when the field
 * is left (`useAutoSave`). A save sends only the fields that changed, and one
 * changed elsewhere is shown here if nobody has touched it. The field names are
 * the contract of `updateJobDetails` and of `/jobs/[id]/values`.
 *
 * `children` are the cards that save on their own (Google Calendar, archiving).
 */
export function JobSettings({ job, shifts, today, children }: { job: EditorJob; shifts: number; today: string; children: ReactNode }) {
  const { weekStartsOn } = useDisplay();
  const [values, setValues] = useState<FormValues>(() => jobFormValues(job));
  // What the stub shows: a half-typed rate leaves the last one that could be read.
  const [figures, setFigures] = useState({ rate: job.hourly_rate_cents, tax: job.tax_rate_basis_points, limit: job.weekly_limit_minutes });
  const [edited, setEdited] = useState<DetailCard>("details");
  // The schedule's first day was filled in for them and not clicked yet.
  const [guessed, setGuessed] = useState(false);
  const latest = useRef(values);
  const { state, pending, queued, schedule, flush, retry } = useAutoSave(updateJobDetails, () => {
    const form = new FormData();
    form.set("id", job.id);
    for (const [name, value] of Object.entries(postedJobValues(latest.current))) form.set(name, value);
    return form;
  }, {
    always: ["id"],
    groups: [PAY_FIELDS],
    same: sameFieldValue,
    latest: `/jobs/${job.id}/values`,
    onLatest: (names, fresh) => {
      // Only the fields named: the rest may hold something typed since.
      show(Object.fromEntries((PAY_FIELDS.some((name) => names.includes(name)) ? [...new Set([...names, ...PAY_FIELDS])] : names).flatMap((name) => (name in fresh ? [[name, fresh[name]]] : []))));
    },
  });
  const { cards, active, setActive } = useCardScroll();
  const errors = state.fieldErrors ?? {};
  const field = (name: string) => `job-${name}`;

  function show(changes: FormValues) {
    latest.current = { ...latest.current, ...changes };
    setValues(latest.current);
    const { hourlyRate, taxRate, weeklyLimitHours } = latest.current;
    const limit = readWeeklyLimit(weeklyLimitHours);
    setFigures((before) => ({
      rate: hourlyRate.trim() ? parseMoneyToCents(hourlyRate) ?? before.rate : 0,
      tax: taxRate.trim() ? parsePercentToBasisPoints(taxRate) ?? before.tax : 0,
      limit: "error" in limit ? before.limit : limit.minutes,
    }));
  }

  function change(card: DetailCard, changes: FormValues, delay: number) {
    setEdited(card);
    show(changes);
    schedule(delay);
  }

  function chooseFrequency(payFrequency: PayFrequency) {
    const needsDay = payFrequency !== "none" && payFrequency !== "monthly" && !latest.current.payAnchorDate;
    const needsMonthDay = payFrequency === "monthly" && !latest.current.payMonthDay;
    setGuessed(needsDay || needsMonthDay);
    // A start to correct on the calendar: this week's first day, or the 1st.
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
    change("pay-period", {
      payFrequency,
      ...(needsDay ? { payAnchorDate: addDays(today, -((weekday - weekStartsOn + 7) % 7)) } : {}),
      ...(needsMonthDay ? { payMonthDay: "1" } : {}),
    }, PICK_DELAY_MS);
  }

  function pickDay(day: string) {
    setGuessed(false);
    change("pay-period", values.payFrequency === "monthly" ? { payMonthDay: String(Number(day.slice(8))) } : { payAnchorDate: day }, PICK_DELAY_MS);
  }

  function goTo(part: StubPart) {
    const card = document.getElementById(part);
    if (!card) return;
    card.focus({ preventScroll: true });
    glidePageTo(card, GLIDE_GAP);
  }

  const name = values.name.trim() || "Untitled job";
  const pay: PaySnapshot = { hourlyRateCents: figures.rate, taxRateBasisPoints: figures.tax, deductions: job.job_deductions.map((deduction) => ({ name: deduction.name, rateBasisPoints: deduction.rate_basis_points })) };
  const paySchedule = scheduleOfValues(values);
  const stub = { name, pay, limitMinutes: figures.limit, schedule: paySchedule, today };
  const status = (card: DetailCard) => edited === card && <AutoSaveStatus state={state} pending={pending} queued={queued} />;
  const problem = (card: DetailCard) => edited === card && state.message && <div className="mt-4"><AutoSaveProblem state={state} pending={pending} retry={retry} /></div>;
  const color = { "--job": values.color, "--job-ink": textOn(values.color) } as CSSProperties;

  return <div className={styles.page} style={color}>
    <BackToJobs />
    <header className={styles.banner}>
      <div className="flex min-h-13 min-w-0 items-center gap-3.5">
        <JobAvatar name={name} color={values.color} size="lg" />
        <h1 className="min-w-0 font-display text-2xl font-semibold leading-[1.1] tracking-[-0.035em] wrap-anywhere sm:text-[1.8125rem]">{name}</h1>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <JobTabs id={job.id} current="settings" className="mb-0 bg-[var(--card)]" />
        {shifts === 0 && <Link href={`/shifts/new?jobId=${encodeURIComponent(job.id)}`} className={cn(buttonVariants(), "sm:h-10")}>Plan your first shift</Link>}
      </div>
    </header>

    <div className={styles.columns}>
      <div ref={cards} className={styles.cards} onFocus={(event) => { const card = event.target.closest("[data-card]"); if (card) setActive(STUB_PARTS[card.id] ?? null); }}>
        <div className="contents" onBlur={flush} onKeyDown={(event: KeyboardEvent) => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) flush(); }}>
          <SettingsCard id="details" title="Name and color" hint="How you spot this job everywhere in the app." status={status("details")}>
            <div className={styles.pair}>
              <CardField label="Job name" labelFor={field("name")}>
                <input id={field("name")} name="name" value={values.name} maxLength={80} autoComplete="off" onChange={(event) => change("details", { name: event.target.value }, TYPING_PAUSE_MS)} className="field-control" {...fieldA11y(field("name-error"), errors.name)} />
                <FieldError id={field("name-error")} message={errors.name} />
              </CardField>
              <CardField label="Color" labelId={field("color")}>
                <ColorSwatches value={values.color} onChange={(next, picked) => change("details", { color: next }, picked ? PICK_DELAY_MS : TYPING_PAUSE_MS)} labelledBy={field("color")} describedBy={errors.color ? field("color-error") : undefined} className="-ml-1.5" />
                <FieldError id={field("color-error")} message={errors.color} />
              </CardField>
            </div>
            {problem("details")}
          </SettingsCard>

          <SettingsCard id="pay" title="Pay" hint="Changes apply to shifts you add from now on. Logged shifts keep their pay." status={status("pay")}>
            <label className={styles.rate} data-invalid={errors.hourlyRate ? "" : undefined}>
              <span aria-hidden="true" className="text-3xl text-[var(--muted-foreground)]">$</span>
              <span className="sr-only">Hourly rate</span>
              <span className={styles.rateBox}>
                {/* The hidden copy sets the width, so "an hour" stays beside the amount. */}
                <span aria-hidden="true" className="invisible whitespace-pre pr-1">{values.hourlyRate || "0.00"}</span>
                <input name="hourlyRate" value={values.hourlyRate} placeholder="0.00" inputMode="decimal" autoComplete="off" maxLength={9} onChange={(event) => change("pay", { hourlyRate: event.target.value }, TYPING_PAUSE_MS)} {...fieldA11y(field("rate-error"), errors.hourlyRate)} />
              </span>
              <span className="whitespace-nowrap font-sans text-[0.9375rem] font-normal text-[var(--muted-foreground)]">an hour</span>
            </label>
            <FieldError id={field("rate-error")} message={errors.hourlyRate} />

            <div className="mt-6">
              <div className={styles.cut}>
                <label htmlFor={field("tax")} className="min-w-0 py-1.5"><span className="block text-sm font-semibold">Tax</span><span id={field("tax-hint")} className="block text-[13px] leading-5 text-[var(--muted-foreground)]">Withheld from gross pay</span></label>
                <span className="relative">
                  <input id={field("tax")} name="taxRate" value={values.taxRate} inputMode="decimal" autoComplete="off" onChange={(event) => change("pay", { taxRate: event.target.value }, TYPING_PAUSE_MS)} className="field-control !pl-2 !pr-8 text-right tabular-nums" {...fieldA11y(field("tax-error"), errors.taxRate, field("tax-hint"))} />
                  <FieldAffix>%</FieldAffix>
                </span>
                <CutAmount cents={calculateEarnings(60, pay).taxCents} />
                <span />
              </div>
              <FieldError id={field("tax-error")} message={errors.taxRate} />
              <JobDeductions jobId={job.id} deductions={job.job_deductions} hourCents={figures.rate} taxBasisPoints={figures.tax} />
            </div>
            {problem("pay")}
          </SettingsCard>

          <SettingsCard id="hours" title="Hours" hint="Your weekly limit here, and the unpaid break you usually take." status={status("hours")}>
            <div className={styles.pair}>
              <CardField label="Weekly limit for this job" labelFor={field("limit")} hintId={field("limit-hint")} hint={<>Leave it blank for none. Your limit across all jobs is in <Link href="/settings#week" className={linkClass}>Settings</Link>.</>}>
                <NumberStepper id={field("limit")} name="weeklyLimitHours" value={values.weeklyLimitHours} onChange={(next) => change("hours", { weeklyLimitHours: next }, TYPING_PAUSE_MS)} unit="hours" what="weekly limit" blank="No limit" min={1} max={MAX_WEEKLY_HOURS} start={20} {...fieldA11y(field("limit-error"), errors.weeklyLimitHours, field("limit-hint"))} />
                <FieldError id={field("limit-error")} message={errors.weeklyLimitHours} />
              </CardField>
              <CardField label="Usual unpaid break" labelId={field("unpaid-break")} hintId={field("unpaid-break-hint")} hint="Filled in on shifts you add from now on. Saved shifts stay as they are.">
                <ChoiceTiles name="usualUnpaidBreak" value={values.usualUnpaidBreak} options={UNPAID_BREAKS} onChange={(next) => change("hours", { usualUnpaidBreak: next }, PICK_DELAY_MS)} labelledBy={field("unpaid-break")} describedBy={field("unpaid-break-hint")} className="grid-cols-5 gap-1.5" tileClassName="px-0 text-[13px] whitespace-nowrap" />
                <FieldError id={field("unpaid-break-error")} message={errors.usualUnpaidBreak} />
              </CardField>
            </div>
            {problem("hours")}
          </SettingsCard>

          <SettingsCard id="pay-period" title="Pay period" status={status("pay-period")} hint={paySchedule ? <span id={field("day")}>Click any day a period started, like the first day on a pay stub.</span> : "Optional. Shows each pay period's hours and pay."}>
            <div className={paySchedule ? styles.pair : undefined}>
              <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-5.5">
                <CardField label="How often you're paid" labelId={field("frequency")}>
                  <ChoiceTiles name="payFrequency" value={values.payFrequency as PayFrequency} options={FREQUENCIES} onChange={chooseFrequency} labelledBy={field("frequency")} className={paySchedule ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"} tileClassName="px-1 text-[13px]" />
                  <FieldError id={field("frequency-error")} message={errors.payFrequency ?? errors.payAnchorDate ?? errors.payMonthDay} />
                </CardField>
                {paySchedule && <CardField label="Payday" labelFor={field("payday")} hintId={field("payday-hint")} hint="Days after a period ends. Optional.">
                  <NumberStepper id={field("payday")} name="paydayOffsetDays" value={values.paydayOffsetDays ?? ""} onChange={(next) => change("pay-period", { paydayOffsetDays: next }, TYPING_PAUSE_MS)} unit={values.paydayOffsetDays?.trim() === "1" ? "day after" : "days after"} what="days until payday" blank="Not set" min={0} max={31} {...fieldA11y(field("payday-error"), errors.paydayOffsetDays, field("payday-hint"))} />
                  <FieldError id={field("payday-error")} message={errors.paydayOffsetDays} />
                </CardField>}
              </div>
              {paySchedule && <div className={styles.cutIn}>
                <PayCalendar schedule={paySchedule} today={today} onPick={pickDay} labelledBy={field("day")} />
                <p role="status" className="mt-2 text-[13px] font-medium leading-5 text-[var(--primary-ink)] empty:hidden">{guessed && "We started with this one. Click the right day if it's different."}</p>
              </div>}
            </div>
            {problem("pay-period")}
          </SettingsCard>
        </div>

        {children}
      </div>

      <aside aria-label="What this job pays" className={styles.side}><PayStub {...stub} active={active} onGo={goTo} /></aside>
    </div>

    <StubBar {...stub} color={color} onGo={goTo} />
  </div>;
}

/** On a phone, or any page too narrow for the stub: an hour's take-home at the foot, which opens the whole stub. */
function StubBar({ color, onGo, ...stub }: Omit<Parameters<typeof PayStub>[0], "active"> & { color: CSSProperties }) {
  const { formatMinutes } = useDisplay();
  const sheet = useRef<HTMLDialogElement>(null);
  const close = () => sheet.current?.close();
  const { pay, limitMinutes } = stub;

  return <>
    <button type="button" aria-haspopup="dialog" onClick={() => sheet.current?.showModal()} className={cn(styles.bar, "press")}>
      <span className={cn(styles.money, "text-2xl")}>{formatCents(calculateEarnings(60, pay).netCents)}</span>
      <span className="min-w-0 flex-1 text-[13px] leading-[1.3] text-[var(--muted-foreground)]">
        you keep per hour
        <span className="block font-semibold text-[var(--foreground)]">{limitMinutes ? `≈ ${formatCents(calculateEarnings(limitMinutes, pay).netCents)} for ${formatMinutes(limitMinutes)}` : "No weekly limit"}</span>
      </span>
      <ChevronUp className="size-4 shrink-0 text-[var(--muted-foreground)]" aria-hidden="true" />
    </button>
    <dialog ref={sheet} aria-label="What this job pays" style={color} onClick={(event) => { if (event.target === sheet.current) close(); }} className={cn(styles.sheet, "dialog-pop text-[var(--foreground)]")}>
      <PayStub {...stub} active={null} onGo={(part) => { close(); onGo(part); }} />
      <Button type="button" variant="outline" autoFocus onClick={close} className="mx-auto mt-3 flex gap-2 bg-[var(--card)]"><X className="size-4" aria-hidden="true" />Close</Button>
    </dialog>
  </>;
}
