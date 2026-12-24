"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Bookmark, BriefcaseBusiness, CalendarSync, ChevronRight, Globe, Wallet } from "lucide-react";
import { createFirstJob, planFirstWeek, updateJobDetails, updateSettings } from "@/app/actions/work";
import { ColorSwatches } from "@/components/jobs/color-swatches";
import { useDisplay } from "@/components/display-provider";
import { SetupFrame } from "@/components/setup/frame";
import { HoursTrack } from "@/components/setup/hours-track";
import { SetupStage, type StagePose } from "@/components/setup/stage";
import { PendingLabel } from "@/components/ui/button";
import { PremiumSelect, type SelectOption } from "@/components/ui/premium-select";
import { sendOnce } from "@/lib/add-once";
import { weekdayOf } from "@/lib/day-track";
import { formatCents, parseMoneyToCents, parsePercentToBasisPoints, type PaySnapshot } from "@/lib/earnings";
import { emptyFormState, emptySavedFormState, type FieldErrors, type SetupJobState } from "@/lib/form-state";
import { keepForm } from "@/lib/save-failure";
import { SETUP_QUESTIONS, SETUP_STEPS, USUAL_HOURS, cityOf, daysOn, opensOnNextWeek, planWeek, setupHref, setupStepFor, shortClock, weekDaysFrom, type Hours, type SetupProgress, type SetupQuestion, type SetupStep } from "@/lib/setup";
import { readWeeklyLimit } from "@/lib/weekly-limit";
import styles from "./setup.module.css";

export type SetupAccount = { name: string; timeZone: string; weekStartsOn: number; limitMinutes: number | null };
export type SetupJob = { id: string; name: string; color: string; unpaidBreakMinutes: number; pay: PaySnapshot };

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const STEP_NAMES: Record<SetupQuestion, string> = { you: "You", job: "Job", limit: "Limit", shifts: "Shifts" };
const COMMON_LIMITS = [10, 20, 30, 40];
/** What the slider covers. More can be typed. */
const SLIDER_HOURS = 60;
/** What the limit opens on: a common cap for student jobs, and only a suggestion until its step is passed. */
const SUGGESTED_HOURS = "20";

/** An amount without the zeros nobody typed: 1600 is "16", 1650 is "16.50". */
const plainAmount = (hundredths: number) => (hundredths % 100 ? (hundredths / 100).toFixed(2) : String(hundredths / 100));

type Problem = { message: string; field?: string };
type JobDraft = { name: string; color: string; rate: string; tax: string };

function formOf(values: Record<string, string | null | undefined>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) if (value !== undefined && value !== null) form.set(name, value);
  return form;
}

const lostSetting = ({ message }: { message: string }) => ({ ...emptySavedFormState, message });
const saveSettings = keepForm(updateSettings, lostSetting);
const saveJob = keepForm(updateJobDetails, lostSetting);
const saveShifts = keepForm(planFirstWeek, ({ message }) => ({ message }));

/** The first thing wrong in an answer from the server, with the field it is about. */
function problemIn(state: { message: string; fieldErrors?: FieldErrors }): Problem | null {
  const [field, message] = Object.entries(state.fieldErrors ?? {}).find(([, text]) => text) ?? [];
  return message ? { message, field } : state.message ? { message: state.message } : null;
}

function readJob(draft: JobDraft): { pay: { rate: number; tax: number }; problem: Problem | null } {
  const rate = parseMoneyToCents(draft.rate);
  const tax = draft.tax.trim() ? parsePercentToBasisPoints(draft.tax) : 0;
  const problem = !draft.name.trim() ? { message: "Name the job to go on.", field: "name" }
    : rate === null ? { message: "Enter the hourly rate, such as 16.00.", field: "hourlyRate" }
    : tax === null ? { message: "Enter a percentage from 0 to 100.", field: "taxRate" } : null;
  return { pay: { rate: rate ?? 0, tax: tax ?? 0 }, problem };
}

/**
 * The first setup, one question at a time beside the week it fills in. Each
 * step saves as it is left, so stopping half way keeps what was answered, and
 * the address holds the step, so the browser's Back button works.
 */
export function SetupFlow({ account, job: storedJob, color, progress: storedProgress, step: firstStep, now: openedAt, timeZones, calendarEnabled }: { account: SetupAccount; job: SetupJob | null; color: string; progress: SetupProgress; step: SetupQuestion; now: string; timeZones: SelectOption[]; calendarEnabled: boolean }) {
  const router = useRouter();
  const asked = useSearchParams().get("step");
  const { formatMinutes, stamp, is24 } = useDisplay();
  const id = useId();
  const [now] = useState(() => new Date(openedAt));

  const [saved, setSaved] = useState(account);
  const [name, setName] = useState(account.name);
  const [weekStartsOn, setWeekStartsOn] = useState(account.weekStartsOn);
  const [timeZone, setTimeZone] = useState(account.timeZone);
  const [choosingZone, setChoosingZone] = useState(false);

  const [job, setJob] = useState(storedJob);
  const [draft, setDraft] = useState<JobDraft>(() => storedJob
    ? { name: storedJob.name, color: storedJob.color, rate: plainAmount(storedJob.pay.hourlyRateCents), tax: storedJob.pay.taxRateBasisPoints ? plainAmount(storedJob.pay.taxRateBasisPoints) : "" }
    : { name: "", color, rate: "", tax: "" });
  const [addJob] = useState(() => keepForm(sendOnce(createFirstJob, (state) => state.jobId !== null), ({ message }): SetupJobState => ({ message, jobId: null })));

  const [limit, setLimit] = useState(account.limitMinutes === null ? SUGGESTED_HOURS : String(account.limitMinutes / 60));
  // Until the limit has been answered, its figure is a suggestion and counts for nothing.
  const [limitChosen, setLimitChosen] = useState(account.limitMinutes !== null);

  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [hours, setHours] = useState<Hours>({ from: 540, to: 780 });
  const [ahead, setAhead] = useState<number | null>(null);
  const [planned, setPlanned] = useState(false);

  const [progress, setProgress] = useState(storedProgress);
  const step: SetupStep = asked === "done" && progress.job ? "done" : planned ? "done" : asked ? setupStepFor(asked, progress) : firstStep;
  const index = SETUP_STEPS.indexOf(step);
  const [shown, setShown] = useState({ step, forward: true, furthest: index, entered: false });
  if (shown.step !== step) setShown({ step, forward: index >= SETUP_STEPS.indexOf(shown.step), furthest: Math.max(shown.furthest, index), entered: true });

  const [problem, setProblem] = useState<Problem | null>(null);
  const [warned, setWarned] = useState("");
  const [pending, start] = useTransition();
  const [leaving, startLeaving] = useTransition();
  const busy = pending || leaving;

  // The picture opens where the agreement left it, and then moves to the first question.
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setArrived(true)));
    return () => cancelAnimationFrame(frame);
  }, []);

  const left = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!shown.entered) return;
    left.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [shown.step, shown.entered]);

  const readDraft = readJob(draft);
  const pay = useMemo<PaySnapshot>(() => ({ hourlyRateCents: readDraft.pay.rate, taxRateBasisPoints: readDraft.pay.tax, deductions: job?.pay.deductions ?? [] }), [readDraft.pay.rate, readDraft.pay.tax, job]);
  const typedLimit = readWeeklyLimit(limit);
  const limitMinutes = "minutes" in typedLimit ? typedLimit.minutes : null;
  const plannedLimit = step === "limit" || limitChosen ? limitMinutes : null;

  const weekAhead = ahead ?? (opensOnNextWeek(now, timeZone, weekStartsOn) ? 1 : 0);
  const week = useMemo(() => weekDaysFrom(now, timeZone, weekStartsOn, weekAhead), [now, timeZone, weekStartsOn, weekAhead]);
  const today = stamp(now, timeZone, "yyyy-MM-dd");
  const days = daysOn(week, weekdays);
  const plan = planWeek({ week, days, hours, timeZone, pay, unpaidBreakMinutes: job?.unpaidBreakMinutes, limitMinutes: plannedLimit });
  const overBy = plannedLimit === null ? 0 : Math.max(0, plan.usedMinutes - plannedLimit);
  const firstName = name.trim().split(/\s+/)[0];
  const shiftCount = `${days.length} ${days.length === 1 ? "shift" : "shifts"}`;

  const say = (next: Problem | null) => { setProblem(next && { ...next }); if (next?.field) document.getElementById(`${id}-${next.field}`)?.focus(); };
  const edited = () => { setProblem(null); setWarned(""); };
  const go = (to: SetupStep) => { edited(); if (to !== step) window.history.pushState(null, "", setupHref(to)); };

  /** What keeps a step from being left forward. */
  function problemAt(at: SetupStep): Problem | null {
    if (at === "you" && !name.trim()) return { message: "Type a name to go on.", field: "displayName" };
    if (at === "job") return readDraft.problem;
    if (at === "limit" && "error" in typedLimit) return { message: typedLimit.error, field: "limit" };
    if (at === "shifts" && days.length && overBy) return { message: `${formatMinutes(overBy)} over your weekly limit. Take off a day or shorten the hours.` };
    return null;
  }

  /** Saves every answer that changed and can be saved, wherever it was given. Says what went wrong, if anything did. */
  async function save(withLimit: boolean): Promise<Problem | null> {
    const display = name.trim();
    const newLimit = withLimit && "minutes" in typedLimit && typedLimit.minutes !== saved.limitMinutes;
    const settings = {
      displayName: display && display !== saved.name.trim() ? display : undefined,
      timeZone: timeZone !== saved.timeZone ? timeZone : undefined,
      weekStartsOn: weekStartsOn !== saved.weekStartsOn ? String(weekStartsOn) : undefined,
      globalWeeklyLimitHours: newLimit ? limit.trim() : undefined,
    };
    if (Object.values(settings).some((value) => value !== undefined)) {
      const failure = problemIn(await saveSettings(emptySavedFormState, formOf(settings)));
      if (failure) return failure.field === "globalWeeklyLimitHours" ? { ...failure, field: "limit" } : failure;
      setSaved({ name: display || saved.name, timeZone, weekStartsOn, limitMinutes: newLimit ? limitMinutes : saved.limitMinutes });
      setProgress((all) => ({ ...all, you: Boolean(display) || all.you, limit: newLimit ? limitMinutes !== null : all.limit }));
    }
    if (readDraft.problem) return null;
    const values = { name: draft.name.trim(), color: draft.color, hourlyRate: draft.rate.trim(), taxRate: draft.tax.trim() || "0" };
    const kept = { name: values.name, color: values.color, pay };
    if (!job) {
      const state = await addJob({ ...emptyFormState, jobId: null }, formOf(values));
      if (!state.jobId) return problemIn(state) ?? { message: "Unable to create the job. Please try again." };
      setJob({ id: state.jobId, unpaidBreakMinutes: 0, ...kept });
      setProgress((all) => ({ ...all, job: true }));
      return null;
    }
    const changes = {
      name: values.name !== job.name ? values.name : undefined,
      color: values.color !== job.color ? values.color : undefined,
      hourlyRate: pay.hourlyRateCents !== job.pay.hourlyRateCents ? values.hourlyRate : undefined,
      taxRate: pay.taxRateBasisPoints !== job.pay.taxRateBasisPoints ? values.taxRate : undefined,
    };
    if (Object.values(changes).every((value) => value === undefined)) return null;
    const failure = problemIn(await saveJob(emptySavedFormState, formOf({ id: job.id, ...changes })));
    if (failure) return failure;
    setJob({ ...job, ...kept });
    return null;
  }

  /** Goes on to `to`, saving first. Shifts are added only by their own button. */
  function goOn(to: SetupStep) {
    const wrong = problemAt(step);
    if (wrong) { say(wrong); return; }
    setProblem(null);
    start(async () => {
      const failure = await save(limitChosen || step === "limit");
      if (failure) { start(() => say(failure)); return; }
      if (step === "shifts" && days.length && job) {
        const form = formOf({ jobId: job.id, from: String(hours.from), to: String(hours.to) });
        for (const day of days) form.append("day", day);
        const answer = await saveShifts(emptyFormState, form);
        if (answer.message) { start(() => say({ message: answer.message })); return; }
      }
      start(() => {
        if (step === "limit") setLimitChosen(true);
        if (step === "shifts" && days.length) { setPlanned(true); setProgress((all) => ({ ...all, shifts: true })); }
        go(to);
      });
    });
  }

  const next = SETUP_STEPS[Math.min(index + 1, SETUP_STEPS.length - 1)];
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!busy) goOn(next);
  }

  /** Saves what is answered and leaves. Half a job or an unsaved week is said once first, since neither is kept. */
  function finishLater() {
    const half = step === "job" && !job && readDraft.problem && (draft.name.trim() || draft.rate.trim()) ? "This job needs a name and an hourly rate to be saved. Press Finish later again to leave it out."
      : step === "shifts" && days.length ? `${days.length === 1 ? "This shift isn't" : `These ${shiftCount} aren't`} added yet. Press Finish later again to leave without ${days.length === 1 ? "it" : "them"}.` : "";
    if (half && warned !== half) { setWarned(half); setProblem({ message: half }); return; }
    setProblem(null);
    startLeaving(async () => {
      const failure = await save(limitChosen);
      startLeaving(() => { if (failure) say(failure); else router.push("/"); });
    });
  }

  const wrongField = (field: string) => problem?.field === field;
  const described = (field: string) => ({ "aria-invalid": wrongField(field) || undefined, "aria-describedby": wrongField(field) ? `${id}-problem` : undefined });
  const title = (text: ReactNode) => <h1 ref={heading} tabIndex={-1} className={styles.title}>{text}</h1>;

  const questions: Record<SetupStep, () => ReactNode> = {
    you: () => <>
      {title("What should we call you?")}
      <label className={styles.field} data-wide data-wrong={wrongField("displayName") || undefined}><span className="sr-only">Your name</span>
        <input id={`${id}-displayName`} name="displayName" value={name} onChange={(event) => { setName(event.target.value); edited(); }} placeholder="Your name" autoComplete="name" maxLength={100} {...described("displayName")} /></label>
      <div className={styles.group}>
        <p className={styles.label} id={`${id}-week`}>Your week starts on</p>
        <div className={styles.tiles} data-count="7" role="group" aria-labelledby={`${id}-week`}>
          {WEEKDAYS.map((day, value) => <button key={day} type="button" className={styles.tile} aria-label={day} aria-pressed={weekStartsOn === value} onClick={() => setWeekStartsOn(value)}>{day.slice(0, 2)}</button>)}
        </div>
      </div>
      {choosingZone ? <div className={styles.group}>
        <p className={styles.label} id={`${id}-zone`}>Time zone</p>
        <PremiumSelect name="timeZone" defaultValue={timeZone} options={timeZones} labelledBy={`${id}-zone`} searchLabel="Search city, state or zone" onValueChange={setTimeZone} />
      </div> : <p className={styles.zone}><Globe aria-hidden="true" /><span>Times are in {cityOf(timeZones.find((zone) => zone.value === timeZone)?.label ?? timeZone)} time.</span><button type="button" onClick={() => setChoosingZone(true)}>Change<span className="sr-only"> time zone</span></button></p>}
    </>,
    job: () => <>
      {title("Where do you work?")}
      <p className={styles.lead}>Start with one job. You can add the others after this.</p>
      <label className={styles.field} data-wide data-size="medium" data-wrong={wrongField("name") || undefined}><span className="sr-only">Job name</span>
        <input id={`${id}-name`} name="name" value={draft.name} onChange={(event) => { setDraft({ ...draft, name: event.target.value }); edited(); }} placeholder="Campus desk" autoComplete="off" maxLength={80} {...described("name")} /></label>
      <div className={styles.colors}><span className="sr-only" id={`${id}-color`}>Color</span><ColorSwatches value={draft.color} onChange={(value) => setDraft({ ...draft, color: value })} labelledBy={`${id}-color`} /></div>
      <div className={styles.pair}>
        <div>
          <label className={styles.label} htmlFor={`${id}-hourlyRate`}>What does it pay?</label>
          <span className={styles.field} data-wrong={wrongField("hourlyRate") || undefined}><span aria-hidden="true">$</span><input id={`${id}-hourlyRate`} name="hourlyRate" data-fit value={draft.rate} onChange={(event) => { setDraft({ ...draft, rate: event.target.value }); edited(); }} placeholder="16.00" inputMode="decimal" autoComplete="off" maxLength={7} {...described("hourlyRate")} /><small>an hour</small></span>
        </div>
        <div>
          <label className={styles.label} htmlFor={`${id}-taxRate`}>Tax taken out</label>
          <span className={styles.field} data-wrong={wrongField("taxRate") || undefined}><input id={`${id}-taxRate`} name="taxRate" data-fit value={draft.tax} onChange={(event) => { setDraft({ ...draft, tax: event.target.value }); edited(); }} placeholder="0" inputMode="decimal" autoComplete="off" maxLength={5} {...described("taxRate")} /><small>%</small></span>
          <p className={styles.hint}>Not sure? Leave it. You can change it later.</p>
        </div>
      </div>
    </>,
    limit: () => {
      const sliderHours = limitMinutes === null ? 0 : Math.min(SLIDER_HOURS, Math.max(1, Math.round(limitMinutes / 60)));
      const choose = (value: string) => { setLimit(value); setLimitChosen(true); edited(); };
      return <>
        {title("How many hours can you work in a week?")}
        <p className={styles.lead}>Across all your jobs. ShiftSentry stops you before you go over.</p>
        <span className={styles.field} data-size="large" data-wrong={wrongField("limit") || undefined}>
          <input id={`${id}-limit`} name="globalWeeklyLimitHours" data-fit aria-label="Weekly limit in hours" value={limit} onChange={(event) => choose(event.target.value)} placeholder="No limit" inputMode="decimal" autoComplete="off" maxLength={5} {...described("limit")} />{limit.trim() && <small>hours a week</small>}</span>
        <input type="range" className={`slider ${styles.slider}`} min={1} max={SLIDER_HOURS} value={sliderHours || 1} onChange={(event) => choose(event.target.value)} aria-label="Weekly limit" aria-valuetext={limitMinutes === null ? "No limit" : `${sliderHours} hours`} style={{ "--filled": sliderHours ? `${((sliderHours - 1) / (SLIDER_HOURS - 1)) * 100}%` : "0%" } as React.CSSProperties} />
        <div className={styles.tiles} data-count="5" role="group" aria-label="Common limits">
          {COMMON_LIMITS.map((value) => <button key={value} type="button" className={styles.tile} aria-pressed={limitMinutes === value * 60} onClick={() => choose(String(value))}>{value}h</button>)}
          <button type="button" className={styles.tile} aria-pressed={!limit.trim()} onClick={() => choose("")}>None</button>
        </div>
      </>;
    },
    shifts: () => <>
      <div className={styles.titleRow}>{title("When do you work?")}
        <span className={styles.switch} role="group" aria-label="Week">{["This week", "Next week"].map((label, value) => <button key={label} type="button" aria-pressed={weekAhead === value} onClick={() => { setAhead(value); edited(); }}>{label}</button>)}</span>
      </div>
      <p className={styles.lead}>Tap every day you work{draft.name.trim() ? <> at <span className="break-words">{draft.name.trim()}</span></> : null}, then set the hours.</p>
      <div className={styles.tiles} data-count="7" role="group" aria-label="Days">
        {week.map((day) => {
          const weekday = weekdayOf(day);
          const on = weekdays.includes(weekday);
          return <button key={day} type="button" className={styles.tile} data-date aria-label={stamp(`${day}T12:00:00Z`, "UTC", "EEEE, MMMM d")} aria-pressed={on} onClick={() => { setWeekdays(on ? weekdays.filter((item) => item !== weekday) : [...weekdays, weekday]); edited(); }}><small>{stamp(`${day}T12:00:00Z`, "UTC", "EEE")}</small><b>{Number(day.slice(8))}</b></button>;
        })}
      </div>
      <div className={styles.tiles} data-count="4" role="group" aria-label="Usual hours">
        {USUAL_HOURS.map(({ name: label, from, to }) => <button key={label} type="button" className={styles.tile} aria-pressed={hours.from === from && hours.to === to} onClick={() => { setHours({ from, to }); edited(); }}>{label}<small>{shortClock(from, is24)} to {shortClock(to, is24)}</small></button>)}
      </div>
      <HoursTrack hours={hours} color={draft.color} onChange={(value) => { setHours(value); edited(); }} />
      <p className={styles.hint}>Drag the ends to set exact times. You can change any day later.</p>
    </>,
    done: () => {
      const more = [
        { href: "/jobs/new", icon: BriefcaseBusiness, label: "Add another job", text: "Its hours count toward the same limit" },
        ...(calendarEnabled ? [{ href: "/settings#google-calendar", icon: CalendarSync, label: "Connect Google Calendar", text: "Shifts on your calendar are added for you" }] : []),
        { href: `/jobs/${job?.id}/settings`, icon: Wallet, label: "Set your payday", text: "See what each paycheck will be" },
      ];
      return <>
        {title(`${planned ? "Your week is ready" : "You're set up"}${firstName ? `, ${firstName}` : ""}`)}
        <p className={styles.lead}>{planned ? <>{shiftCount} planned, {formatMinutes(plan.usedMinutes)} in all. You take home about <b>{formatCents(plan.netCents)}</b>.</> : progress.shifts ? "Your job and your shifts are saved." : "Your job is ready. Add a shift whenever you know your hours."}</p>
        <ul className={styles.more}>{more.map(({ href, icon: Icon, label, text }) => <li key={href}><Link href={href}><span className={styles.moreIcon}><Icon aria-hidden="true" /></span><span><b>{label}</b><small>{text}</small></span><ChevronRight aria-hidden="true" /></Link></li>)}</ul>
      </>;
    },
  };

  const pose: StagePose = arrived ? step : "terms";
  const label = step === "done" ? "Go to Overview" : step !== "shifts" ? "Continue" : days.length ? `Add ${shiftCount}` : "Skip this step";
  const message = problem?.message ?? (step === "shifts" ? problemAt("shifts")?.message : undefined);

  return <SetupFrame scrollRef={left} stage={<SetupStage pose={pose} title={firstName ? `${firstName}'s week` : "Your week"} week={week} today={today} pay={pay} plan={plan} limitMinutes={plannedLimit}
    blocks={plan.shifts.map(({ day, over }) => ({ day, over, ...hours }))} job={{ name: draft.name.trim() || "Your job", color: draft.color }} />}>
    <ol className={styles.progress} aria-label="Setup steps">{SETUP_QUESTIONS.map((question, at) => {
      const reachable = !planned && step !== "done" && at <= shown.furthest;
      return <li key={question}><button type="button" data-state={at === index ? "now" : at < index || progress[question] ? "done" : undefined} aria-current={at === index ? "step" : undefined} disabled={!reachable || busy}
        onClick={() => { if (at > index) goOn(question); else go(question); }}><i aria-hidden="true" />{STEP_NAMES[question]}</button></li>;
    })}</ol>
    <form key={step} id={`${id}-form`} className={styles.question} data-back={!shown.forward || undefined} onSubmit={submit} noValidate>{questions[step]()}</form>
    <div className={styles.foot}>
      <p role="alert" id={`${id}-problem`} className={styles.problem}>{message && <span key={message}>{message}</span>}</p>
      {step === "done" ? <Link href="/" className={styles.go}>{label}<ArrowRight aria-hidden="true" /></Link> : <>
        {index > 0 && <button type="button" className={styles.back} onClick={() => go(SETUP_STEPS[index - 1])} disabled={busy}><ArrowLeft aria-hidden="true" /><span>Back</span></button>}
        <button type="submit" form={`${id}-form`} className={styles.go} disabled={busy}><PendingLabel pending={pending} label={<>{label}<ArrowRight aria-hidden="true" /></>} pendingLabel="Saving…" /></button>
        <button type="button" className={styles.later} onClick={finishLater} disabled={busy}>
          <span className={styles.laterIcon}><Bookmark aria-hidden="true" /></span>
          <span><b>{leaving ? "Saving…" : "Finish later"}</b><small>Pick up where you stopped</small></span>
        </button>
      </>}
    </div>
  </SetupFrame>;
}
