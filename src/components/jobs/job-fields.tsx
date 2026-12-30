"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { ChevronUp, X } from "lucide-react";
import { useDisplay } from "@/components/display-provider";
import { CanWait, GuideButton, GuideTip, useGuide } from "@/components/guide/guide";
import { CutAmount } from "@/components/jobs/job-deductions";
import { ColorSwatches } from "@/components/jobs/color-swatches";
import styles from "@/components/jobs/job-settings.module.css";
import { PayCalendar } from "@/components/jobs/pay-calendar";
import { PayDays } from "@/components/jobs/pay-days";
import { PayStub, type StubPart } from "@/components/jobs/pay-stub";
import { SettingsCard } from "@/components/jobs/settings-card";
import { CardField, FieldAffix } from "@/components/settings/setting-row";
import { Button } from "@/components/ui/button";
import { ChoiceTiles } from "@/components/ui/choice-tiles";
import { FieldError, fieldA11y } from "@/components/ui/field-error";
import { NumberStepper } from "@/components/ui/number-stepper";
import { PICK_DELAY_MS, TYPING_PAUSE_MS } from "@/components/ui/use-auto-save";
import { glidePageTo } from "@/lib/animate-scroll";
import type { FormValues } from "@/lib/auto-saver";
import { calculateEarnings, formatCents, parseMoneyToCents, parsePercentToBasisPoints, type PaySnapshot } from "@/lib/earnings";
import type { FieldErrors } from "@/lib/form-state";
import { scheduleOfValues } from "@/lib/form-values";
import type { GuideStep } from "@/lib/page-guides";
import { cycleOf, offsetFor, pickWords, type PayDayPick } from "@/lib/pay-days";
import { addDays, type PayFrequency } from "@/lib/pay-period";
import { UNPAID_BREAK_CHOICES, unpaidBreakLabel } from "@/lib/unpaid-break";
import { MAX_WEEKLY_HOURS, readWeeklyLimit } from "@/lib/weekly-limit";
import { cn } from "@/lib/utils";

/*
 * What a job is set to, as cards with a pay stub beside them. A saved job's Pay
 * and settings (`job-settings.tsx`, which saves by itself) and Add a job
 * (`new-job.tsx`, one form with a button) both draw these.
 */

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

/** The cards drawn here. A saved job's save says how it went in the one last changed. */
export type DetailCard = "details" | "pay" | "hours" | "pay-period";

/** The part of the stub each card belongs to. The rest light none. */
export const STUB_PARTS: Record<string, StubPart> = { details: "pay", pay: "pay", hours: "hours", "pay-period": "pay-period" };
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
export function useCardScroll() {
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

/** Moves the page to the card a part of the stub belongs to. */
export function goToCard(part: StubPart) {
  const card = document.getElementById(part);
  if (!card) return;
  card.focus({ preventScroll: true });
  glidePageTo(card, GLIDE_GAP);
}

/**
 * The inputs' values by name, and the figures the stub prices from them: a
 * half-typed rate leaves the last one that could be read. `latest` is for a
 * save that runs after the render it was asked in.
 */
export function useJobValues(initial: () => FormValues) {
  const [values, setValues] = useState(initial);
  const [figures, setFigures] = useState(() => figuresOf(values, { rate: 0, tax: 0, limit: null }));
  const latest = useRef(values);

  function show(changes: FormValues) {
    latest.current = { ...latest.current, ...changes };
    setValues(latest.current);
    const next = latest.current;
    setFigures((before) => figuresOf(next, before));
  }
  return { values, figures, latest, show };
}

type Figures = { rate: number; tax: number; limit: number | null };

function figuresOf({ hourlyRate, taxRate, weeklyLimitHours }: FormValues, before: Figures): Figures {
  const limit = readWeeklyLimit(weeklyLimitHours);
  return {
    rate: hourlyRate.trim() ? parseMoneyToCents(hourlyRate) ?? before.rate : 0,
    tax: taxRate.trim() ? parsePercentToBasisPoints(taxRate) ?? before.tax : 0,
    limit: "error" in limit ? before.limit : limit.minutes,
  };
}

/**
 * The four cards: name and color, pay, hours, pay period. The field names are
 * the contract of `createJob`, `updateJobDetails` and `/jobs/[id]/values`.
 * `change` gets how long a save may wait, `underTax` is what else comes off the
 * hour (a saved job's deductions), `underPay` is about shifts planned at older
 * pay, and `isNew` is for a job not created yet.
 */
export function JobCards({ values, pay, errors, today, change, underTax, underPay, status, problem, isNew = false, payNew = false }: {
  values: FormValues;
  pay: PaySnapshot;
  errors: FieldErrors;
  today: string;
  change: (card: DetailCard, changes: FormValues, delay: number) => void;
  underTax?: ReactNode;
  /** The foot of the Pay card. */
  underPay?: ReactNode;
  status?: (card: DetailCard) => ReactNode;
  problem?: (card: DetailCard) => ReactNode;
  isNew?: boolean;
  /** No job of the account has a pay schedule yet. */
  payNew?: boolean;
}) {
  const { weekStartsOn } = useDisplay();
  // The schedule's first day was filled in for them and not clicked yet.
  const [, setGuessed] = useState(false);
  /** Which of the two days a click on the calendar sets. */
  const [pick, setPick] = useState<PayDayPick>("start");
  const guide = useGuide(), at = guide?.at;
  /** Marks a field while the tip about it is open. */
  const tip = (step: GuideStep<"job">) => at?.guide === "job" && at.step === step || undefined;
  const payStep = at?.guide === "pay-period" ? at.step : null;
  // The first schedule on an account is explained as soon as there is a calendar to explain, once.
  const [explain, setExplain] = useState(payNew);
  const paySchedule = scheduleOfValues(values);
  const field = (name: string) => `job-${name}`;

  function chooseFrequency(payFrequency: PayFrequency) {
    const needsDay = payFrequency !== "none" && payFrequency !== "monthly" && !values.payAnchorDate;
    const needsMonthDay = payFrequency === "monthly" && !values.payMonthDay;
    setGuessed(needsDay || needsMonthDay);
    setPick("start");
    if (payFrequency === "none") { if (payStep) guide?.open("pay-period"); }
    else if (payStep || explain) guide?.open("pay-period", "start");
    if (payFrequency !== "none") setExplain(false);
    // A start to correct on the calendar: this week's first day, or the 1st.
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
    change("pay-period", {
      payFrequency,
      ...(needsDay ? { payAnchorDate: addDays(today, -((weekday - weekStartsOn + 7) % 7)) } : {}),
      ...(needsMonthDay ? { payMonthDay: "1" } : {}),
    }, PICK_DELAY_MS);
  }

  function pickDay(day: string) {
    if (pick === "payday" && paySchedule) return change("pay-period", { paydayOffsetDays: String(offsetFor(day, today, paySchedule)) }, PICK_DELAY_MS);
    setGuessed(false);
    change("pay-period", values.payFrequency === "monthly" ? { payMonthDay: String(Number(day.slice(8))) } : { payAnchorDate: day }, PICK_DELAY_MS);
  }

  function choosePick(next: PayDayPick) {
    setPick(next);
    if (payStep) guide?.open("pay-period", next);
  }

  return <>
    <SettingsCard id="details" title="Name and color" hint="How you spot this job everywhere in the app." status={status?.("details")}>
      <div className={styles.pair}>
        <CardField label="Job name" labelFor={field("name")}>
          <input id={field("name")} name="name" required={isNew} value={values.name} maxLength={80} autoComplete="off" placeholder={isNew ? "e.g. Campus desk" : undefined} onChange={(event) => change("details", { name: event.target.value }, TYPING_PAUSE_MS)} data-guide-on={tip("name")} className="field-control" {...fieldA11y(field("name-error"), errors.name)} />
          <FieldError id={field("name-error")} message={errors.name} />
          <GuideTip guide="job" step="name" title="Name the job" text="Any name you'll recognize. It shows on every shift." next="Next" field={field("name")} need={!values.name.trim() && "Type a name first, such as Campus desk."} />
        </CardField>
        <CardField label="Color" labelId={field("color")}>
          <ColorSwatches alone={!isNew} value={values.color} onChange={(next, picked) => change("details", { color: next }, picked ? PICK_DELAY_MS : TYPING_PAUSE_MS)} labelledBy={field("color")} describedBy={errors.color ? field("color-error") : undefined} className="-ml-1.5" />
          <FieldError id={field("color-error")} message={errors.color} />
        </CardField>
      </div>
      {problem?.("details")}
    </SettingsCard>

    <SettingsCard id="pay" title="Pay" hint={isNew ? "Copied onto every shift you add for this job." : "Used for shifts you add from now on. Shifts you already worked keep their pay."} status={status?.("pay")}>
      <label className={styles.rate} data-guide-on={tip("rate") && "line"} data-invalid={errors.hourlyRate ? "" : undefined}>
        <span aria-hidden="true" className="text-3xl text-[var(--muted-foreground)]">$</span>
        <span className="sr-only">Hourly rate</span>
        <span className={styles.rateBox}>
          {/* The hidden copy sets the width, so "an hour" stays beside the amount. */}
          <span aria-hidden="true" className="invisible whitespace-pre pr-1">{values.hourlyRate || "0.00"}</span>
          <input id={field("rate")} name="hourlyRate" required={isNew} value={values.hourlyRate} placeholder="0.00" inputMode="decimal" autoComplete="off" maxLength={9} onChange={(event) => change("pay", { hourlyRate: event.target.value }, TYPING_PAUSE_MS)} {...fieldA11y(field("rate-error"), errors.hourlyRate)} />
        </span>
        <span className="whitespace-nowrap font-sans text-[0.9375rem] font-normal text-[var(--muted-foreground)]">an hour</span>
      </label>
      <FieldError id={field("rate-error")} message={errors.hourlyRate} />
      <GuideTip guide="job" step="rate" title="Type the hourly rate" text="Before tax. Your take-home is worked out from this." next="Next" field={field("rate")} need={!values.hourlyRate.trim() && "Type the hourly rate first, such as 16.00."} />

      <div className="mt-6">
        <div className={styles.cut}>
          <label htmlFor={field("tax")} className="min-w-0 py-1.5"><span className="block text-sm font-semibold">Tax</span><span id={field("tax-hint")} className="block text-[13px] leading-5 text-[var(--muted-foreground)]">Withheld from gross pay</span></label>
          <span className="relative">
            <input id={field("tax")} name="taxRate" value={values.taxRate} inputMode="decimal" autoComplete="off" onChange={(event) => change("pay", { taxRate: event.target.value }, TYPING_PAUSE_MS)} data-guide-on={tip("tax")} className="field-control !pl-2 !pr-8 text-right tabular-nums" {...fieldA11y(field("tax-error"), errors.taxRate, field("tax-hint"))} />
            <FieldAffix>%</FieldAffix>
          </span>
          <CutAmount cents={calculateEarnings(60, pay).taxCents} />
          <span />
        </div>
        <FieldError id={field("tax-error")} message={errors.taxRate} />
        <GuideTip guide="job" step="tax" title="Tax taken out" text="Look at a pay stub, or leave 0 if you're not sure. You can change it later." next="Next" field={field("tax")} />
        {underTax}
      </div>
      {problem?.("pay")}
      {underPay}
    </SettingsCard>

    <SettingsCard id="hours" title="Hours" hint="Your weekly limit here, and the unpaid break you usually take." status={isNew ? <CanWait guide="job" /> : status?.("hours")}>
      <div className={styles.pair}>
        <CardField label="Weekly limit for this job" labelFor={field("limit")} hintId={field("limit-hint")} hint={<>Leave it blank for none. Your limit across all jobs is in <Link href="/settings#week" className={linkClass}>Settings</Link>.</>}>
          <NumberStepper id={field("limit")} name="weeklyLimitHours" value={values.weeklyLimitHours} onChange={(next) => change("hours", { weeklyLimitHours: next }, TYPING_PAUSE_MS)} unit="hours" what="weekly limit" blank="No limit" min={1} max={MAX_WEEKLY_HOURS} start={20} {...fieldA11y(field("limit-error"), errors.weeklyLimitHours, field("limit-hint"))} />
          <FieldError id={field("limit-error")} message={errors.weeklyLimitHours} />
        </CardField>
        <CardField label="Usual unpaid break" labelId={field("unpaid-break")} hintId={field("unpaid-break-hint")} hint={isNew ? "Filled in on each shift you add. You can change it on any shift." : "Filled in on shifts you add from now on. Saved shifts stay as they are."}>
          <ChoiceTiles alone={!isNew} name="usualUnpaidBreak" value={values.usualUnpaidBreak} options={UNPAID_BREAKS} onChange={(next) => change("hours", { usualUnpaidBreak: next }, PICK_DELAY_MS)} labelledBy={field("unpaid-break")} describedBy={field("unpaid-break-hint")} className="grid-cols-5 gap-1.5" tileClassName="px-0 text-[13px] whitespace-nowrap" />
          <FieldError id={field("unpaid-break-error")} message={errors.usualUnpaidBreak} />
        </CardField>
      </div>
      {problem?.("hours")}
    </SettingsCard>

    <SettingsCard id="pay-period" title="Pay period" status={<>{isNew ? <CanWait guide="job" /> : status?.("pay-period")}<GuideButton guide="pay-period" fresh={payNew} /></>} hint="The days one paycheck covers.">
      <div className={paySchedule ? styles.pair : undefined}>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-5.5">
          <CardField label="How often you're paid" labelId={field("frequency")}>
            <ChoiceTiles alone={!isNew} name="payFrequency" value={values.payFrequency as PayFrequency} options={FREQUENCIES} onChange={chooseFrequency} labelledBy={field("frequency")} className={paySchedule ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"} tileClassName="px-1 text-[13px]" />
            <GuideTip guide="pay-period" step="often" title="How often are you paid?" text={paySchedule ? "Choose the one on your pay stub." : "Choose the one on your pay stub. A calendar opens for the days."} next={paySchedule ? "Next" : undefined} onNext={() => setPick("start")} />
            <FieldError id={field("frequency-error")} message={errors.payFrequency ?? errors.payAnchorDate ?? errors.payMonthDay} />
          </CardField>
          {paySchedule && <CardField label="Set on the calendar" labelId={field("days")}>
            <PayDays schedule={paySchedule} today={today} pick={pick} onPick={choosePick} onClear={() => change("pay-period", { paydayOffsetDays: "" }, PICK_DELAY_MS)} labelledBy={field("days")} />
            <GuideTip guide="pay-period" step="start" on={field("calendar")} title={`First, the day your ${cycleOf(paySchedule)} starts`} text={paySchedule.kind === "monthly_day" ? "Click it on the calendar. Every month then starts on that day." : "Click it on the calendar. The rest follow from that day."} next="Next" onNext={() => setPick("payday")} />
            <GuideTip guide="pay-period" step="payday" on={field("calendar")} title="Now the day you're paid" text={paySchedule.paydayOffsetDays === null ? "Click it on the calendar. Not sure? Skip it and set it after your next paycheck." : "That's set. Click another day to change it."} next={paySchedule.paydayOffsetDays === null ? "Skip" : "Done"} />
            <input type="hidden" name="paydayOffsetDays" value={values.paydayOffsetDays ?? ""} />
            <FieldError id={field("payday-error")} message={errors.paydayOffsetDays} />
          </CardField>}
        </div>
        {paySchedule && <div id={field("calendar")} className={styles.cutIn} data-guide-on={payStep && payStep !== "often" ? "group" : undefined}>
          <p id={field("day")} aria-live="polite" className="mb-1.5 text-sm font-semibold">{pickWords(paySchedule, pick)}</p>
          <PayCalendar pick={pick} schedule={paySchedule} today={today} onPick={pickDay} labelledBy={field("day")} />
        </div>}
      </div>
      {problem?.("pay-period")}
    </SettingsCard>
  </>;
}

/** On a phone, or any page too narrow for the stub: an hour's take-home at the foot, which opens the whole stub. */
export function StubBar({ color, onGo, ...stub }: Omit<Parameters<typeof PayStub>[0], "active"> & { color: CSSProperties }) {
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
