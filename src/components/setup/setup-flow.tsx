"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, BriefcaseBusiness, CalendarPlus, CalendarSync, Check, ChevronRight, Globe } from "lucide-react";
import { updateSettings } from "@/app/actions/work";
import { useDisplay } from "@/components/display-provider";
import { SetupFrame } from "@/components/setup/frame";
import { SetupStage } from "@/components/setup/stage";
import { PendingLabel } from "@/components/ui/button";
import { PremiumSelect, type SelectOption } from "@/components/ui/premium-select";
import type { PaySnapshot } from "@/lib/earnings";
import { emptySavedFormState, type FieldErrors } from "@/lib/form-state";
import { guideHref } from "@/lib/page-guides";
import { withReturn } from "@/lib/return-path";
import { keepForm } from "@/lib/save-failure";
import { SETUP_QUESTIONS, SETUP_STEPS, cityOf, setupHref, setupStepFor, weekDaysFrom, type SetupProgress, type SetupQuestion, type SetupStep } from "@/lib/setup";
import { readWeeklyLimit } from "@/lib/weekly-limit";
import styles from "./setup.module.css";

export type SetupAccount = { name: string; timeZone: string; weekStartsOn: number; limitMinutes: number | null };
export type SetupJob = { id: string; name: string; color: string; pay: PaySnapshot };

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const STEP_NAMES: Record<SetupQuestion, string> = { you: "You", limit: "Limit" };
const COMMON_LIMITS = [10, 20, 30, 40];
/** What the slider covers. More can be typed. */
const SLIDER_HOURS = 60;
/** What the limit opens on: a common cap for student jobs, and only a suggestion until its step is passed. */
const SUGGESTED_HOURS = "20";

/** The picture before a first job: nothing to price. */
const NO_JOB = { name: "Your first job", color: "#3b82f6" };
const NO_PAY: PaySnapshot = { hourlyRateCents: 0, taxRateBasisPoints: 0, deductions: [] };
const NO_PLAN = { parts: [], usedMinutes: 0, netCents: 0 };

type Problem = { message: string; field?: string };

function formOf(values: Record<string, string | null | undefined>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) if (value !== undefined && value !== null) form.set(name, value);
  return form;
}

const saveSettings = keepForm(updateSettings, ({ message }) => ({ ...emptySavedFormState, message }));

/** The first thing wrong in an answer from the server, with the field it is about. */
function problemIn(state: { message: string; fieldErrors?: FieldErrors }): Problem | null {
  const [field, message] = Object.entries(state.fieldErrors ?? {}).find(([, text]) => text) ?? [];
  return message ? { message, field } : state.message ? { message: state.message } : null;
}

/**
 * The first setup: the person, their weekly limit, and then what to do next,
 * on the real pages. Each step saves as it is left, so stopping half way keeps
 * what was answered, and the address holds the step, so the browser's Back
 * button works. `google` is null where the calendar is not offered.
 */
export function SetupFlow({ account, job, progress, step: firstStep, now: openedAt, timeZones, google }: { account: SetupAccount; job: SetupJob | null; progress: SetupProgress; step: SetupStep; now: string; timeZones: SelectOption[]; google: { connected: boolean } | null }) {
  const router = useRouter();
  const asked = useSearchParams().get("step");
  const { stamp } = useDisplay();
  const id = useId();
  const [now] = useState(() => new Date(openedAt));

  const [saved, setSaved] = useState(account);
  const [name, setName] = useState(account.name);
  const [weekStartsOn, setWeekStartsOn] = useState(account.weekStartsOn);
  const [timeZone, setTimeZone] = useState(account.timeZone);
  const [choosingZone, setChoosingZone] = useState(false);

  const [limit, setLimit] = useState(account.limitMinutes === null ? SUGGESTED_HOURS : String(account.limitMinutes / 60));
  // Until the limit has been answered, its figure is a suggestion and counts for nothing.
  const [limitChosen, setLimitChosen] = useState(account.limitMinutes !== null);

  /** The next step being pointed at, which the picture acts out. */
  const [hint, setHint] = useState<"job" | "shift" | "calendar" | null>(null);

  const step = asked ? setupStepFor(asked, progress) : firstStep;
  const index = SETUP_STEPS.indexOf(step);
  const [shown, setShown] = useState({ step, forward: true, furthest: index, entered: false });
  if (shown.step !== step) setShown({ step, forward: index >= SETUP_STEPS.indexOf(shown.step), furthest: Math.max(shown.furthest, index), entered: true });

  const [problem, setProblem] = useState<Problem | null>(null);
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

  const typedLimit = readWeeklyLimit(limit);
  const limitMinutes = "minutes" in typedLimit ? typedLimit.minutes : null;
  const shownLimit = step !== "you" || limitChosen ? limitMinutes : null;
  const week = useMemo(() => weekDaysFrom(now, timeZone, weekStartsOn), [now, timeZone, weekStartsOn]);
  const firstName = name.trim().split(/\s+/)[0];

  const say = (next: Problem | null) => { setProblem(next && { ...next }); if (next?.field) document.getElementById(`${id}-${next.field}`)?.focus(); };
  const edited = () => setProblem(null);
  const go = (to: SetupStep) => { edited(); if (to !== step) window.history.pushState(null, "", setupHref(to)); };

  /** What keeps a step from being left forward. */
  function problemAt(at: SetupStep): Problem | null {
    if (at === "you" && !name.trim()) return { message: "Type a name to go on.", field: "displayName" };
    if (at === "limit" && "error" in typedLimit) return { message: typedLimit.error, field: "limit" };
    return null;
  }

  /** Saves the answers that changed and can be saved. Says what went wrong, if anything did. */
  async function save(withLimit: boolean): Promise<Problem | null> {
    const display = name.trim();
    const newLimit = withLimit && "minutes" in typedLimit && typedLimit.minutes !== saved.limitMinutes;
    const settings = {
      displayName: display && display !== saved.name.trim() ? display : undefined,
      timeZone: timeZone !== saved.timeZone ? timeZone : undefined,
      weekStartsOn: weekStartsOn !== saved.weekStartsOn ? String(weekStartsOn) : undefined,
      globalWeeklyLimitHours: newLimit ? limit.trim() : undefined,
    };
    if (Object.values(settings).every((value) => value === undefined)) return null;
    const failure = problemIn(await saveSettings(emptySavedFormState, formOf(settings)));
    if (failure) return failure.field === "globalWeeklyLimitHours" ? { ...failure, field: "limit" } : failure;
    setSaved({ name: display || saved.name, timeZone, weekStartsOn, limitMinutes: newLimit ? limitMinutes : saved.limitMinutes });
    return null;
  }

  /** Goes on to `to`, saving first. */
  function goOn(to: SetupStep) {
    const wrong = problemAt(step);
    if (wrong) { say(wrong); return; }
    setProblem(null);
    start(async () => {
      const failure = await save(limitChosen || step === "limit");
      if (failure) { start(() => say(failure)); return; }
      start(() => {
        if (step === "limit") setLimitChosen(true);
        go(to);
      });
    });
  }

  const next = SETUP_STEPS[Math.min(index + 1, SETUP_STEPS.length - 1)];
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!busy) goOn(next);
  }

  /** Saves what is answered and leaves. */
  function skipSetup() {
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
        <p className={styles.hint}>Hours count from {WEEKDAYS[weekStartsOn]} to {WEEKDAYS[(weekStartsOn + 6) % 7]}.</p>
      </div>
      {choosingZone ? <div className={styles.group}>
        <p className={styles.label} id={`${id}-zone`}>Time zone</p>
        <PremiumSelect name="timeZone" defaultValue={timeZone} options={timeZones} labelledBy={`${id}-zone`} searchLabel="Search city, state or zone" onValueChange={setTimeZone} />
      </div> : <p className={styles.zone}><Globe aria-hidden="true" /><span>Times are in {cityOf(timeZones.find((zone) => zone.value === timeZone)?.label ?? timeZone)} time.</span><button type="button" onClick={() => setChoosingZone(true)}>Change<span className="sr-only"> time zone</span></button></p>}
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
    done: () => {
      // The pages open with their first tip: a first job, or a first shift, guides itself.
      const rows = [
        { about: "job" as const, icon: BriefcaseBusiness, done: Boolean(job), href: job ? `/jobs/${job.id}/settings` : "/jobs/new", label: job ? `${job.name} is added` : "Add your first job", text: job ? "Open it to change its pay or hours" : "Name and hourly rate" },
        { about: "shift" as const, icon: CalendarPlus, done: false, href: job ? withReturn(`/shifts/new?jobId=${job.id}`, "/") : "/jobs/new", label: "Plan your first shift", text: job ? `At ${job.name}` : "Comes right after your job" },
        ...(google ? [{ about: "calendar" as const, icon: CalendarSync, done: google.connected, href: google.connected ? "/settings#google-calendar" : guideHref("/settings#google-calendar", "google"), label: google.connected ? "Google Calendar connected" : "Connect Google Calendar", text: google.connected ? "Your events show beside your shifts" : "Optional. Your events beside your shifts" }] : []),
      ];
      const first = rows.findIndex((row) => !row.done);
      return <>
        {title(`You're set${firstName ? `, ${firstName}` : ""}`)}
        <p className={styles.lead}>{job ? "One more thing and your week counts itself." : "Now add where you work. It's the one thing ShiftSentry needs to count your hours and pay."}</p>
        <ul className={styles.more} onPointerLeave={() => setHint(null)}>{rows.map(({ about, icon: Icon, done, href, label, text }, at) => <li key={about} data-first={at === first || undefined} data-done={done || undefined}>
          <Link href={href} onPointerEnter={() => setHint(about)} onFocus={() => setHint(about)} onBlur={() => setHint(null)}>
            <span className={styles.moreIcon}>{done ? <Check strokeWidth={3} aria-hidden="true" /> : <Icon aria-hidden="true" />}</span>
            <span><b>{label}</b><small>{text}</small></span>
            {at === first && <span className={styles.moreTag}>{at ? "Next" : "Start here"}</span>}
            <ChevronRight aria-hidden="true" />
          </Link>
        </li>)}</ul>
      </>;
    },
  };

  return <SetupFrame scrollRef={left} stage={<SetupStage pose={arrived ? step : "terms"} hint={step === "done" ? hint : null} title={firstName ? `${firstName}'s week` : "Your week"} week={week} today={stamp(now, timeZone, "yyyy-MM-dd")} blocks={[]} plan={NO_PLAN} limitMinutes={shownLimit} noJob={!job} job={job ?? NO_JOB} pay={job?.pay ?? NO_PAY} />}>
    <ol className={styles.progress} aria-label="Setup steps">{SETUP_QUESTIONS.map((question, at) => <li key={question}><button type="button" data-state={at === index ? "now" : at < index || progress[question] ? "done" : undefined} aria-current={at === index ? "step" : undefined} disabled={at > shown.furthest || busy}
      onClick={() => { if (at > index) goOn(question); else go(question); }}><i aria-hidden="true" />{STEP_NAMES[question]}</button></li>)}</ol>
    <form key={step} id={`${id}-form`} className={styles.question} data-back={!shown.forward || undefined} onSubmit={submit} noValidate>{questions[step]()}</form>
    <div className={styles.foot}>
      <p role="alert" id={`${id}-problem`} className={styles.problem}>{problem && <span key={problem.message}>{problem.message}</span>}</p>
      {index > 0 && <button type="button" className={styles.back} onClick={() => go(SETUP_STEPS[index - 1])} disabled={busy}><ArrowLeft aria-hidden="true" /><span>Back</span></button>}
      {step === "done" ? <Link href="/" className={styles.go}>Go to Overview<ArrowRight aria-hidden="true" /></Link> : <>
        <button type="submit" form={`${id}-form`} className={styles.go} disabled={busy}><PendingLabel pending={pending} label={<>Continue<ArrowRight aria-hidden="true" /></>} pendingLabel="Saving…" /></button>
        <button type="button" className={styles.skip} onClick={skipSetup} disabled={busy}><PendingLabel pending={leaving} label="Skip setup" pendingLabel="Saving…" /></button>
      </>}
    </div>
  </SetupFrame>;
}
