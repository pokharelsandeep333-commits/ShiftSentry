import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import Link from "next/link";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { TONE_TEXT } from "@/components/dashboard/classic/week-card";
import { useDisplay } from "@/components/display-provider";
import { IntentLink } from "@/components/ui/intent-link";
import type { PayClimbStep, WorkDay } from "@/lib/dashboard-insights";
import { formatCents } from "@/lib/earnings";
import { climbCentsAt, climbPoints, crowdedLabels, type ClimbPoint } from "@/lib/pay-climb";
import { withReturn } from "@/lib/return-path";
import type { JobSummary } from "@/lib/types";
import { buildJobLimitRows } from "@/lib/week-meter";
import { cn } from "@/lib/utils";
import styles from "./dashboard.module.css";
import { ClimbToCome } from "./first-look";

const MINUTE = 60_000;
/** The marker moves in half hours. */
const STEP_MINUTES = 30;
/** How long the marker takes back to now. */
const HOME_MS = 320;

type PayClimbProps = {
  steps: PayClimbStep[];
  days: WorkDay[];
  jobs: JobSummary[];
  weekStartsAt: string;
  weekEndsAt: string;
  snapshotAt: string;
  timeZone: string;
  rangeLabel: string;
  remainingShiftCount: number;
};

/**
 * This week's pay as one line, a step up with every shift: solid and filled up
 * to now, dashed after. The upright marker stands at now. Held and dragged, or
 * moved with the arrow keys, it runs along the line and the large figure says
 * what the week had paid, or should have, by that moment. Let go, it glides
 * back to now. Resting a mouse on the card moves nothing.
 */
export function PayClimb({ steps, days, jobs, weekStartsAt, weekEndsAt, snapshotAt, timeZone, rangeLabel, remainingShiftCount }: PayClimbProps) {
  const { stamp } = useDisplay();
  const weekStart = Date.parse(weekStartsAt);
  const weekEnd = Date.parse(weekEndsAt);
  const now = Date.parse(snapshotAt);
  /** Where the marker is; null is now. */
  const [at, setAt] = useState<number | null>(null);
  const [hold, setHold] = useState<"held" | "homeward" | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  /** How far from the marker it was taken hold of, so it does not jump to the pointer. */
  const grip = useRef(0);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const earned = steps.reduce((total, step) => total + step.earnedNetCents, 0);
  const planned = steps.reduce((total, step) => total + step.plannedNetCents, 0);
  const projected = earned + planned;
  const line = climbPoints(steps, weekStart, weekEnd, now);
  const cents = at === null ? earned : climbCentsAt(line, at);
  const expected = at !== null && at > now && cents > earned;

  const scale = Math.max(projected, 1);
  const x = (t: number) => ((t - weekStart) / (weekEnd - weekStart)) * 100;
  // Headroom above the top step for its label.
  const y = (value: number) => 94 - (value / scale) * 72;
  const path = (points: ClimbPoint[]) => points.map((point, index) => `${index === 0 ? "M" : "L"}${(x(point.t) * 10).toFixed(2)},${y(point.cents).toFixed(2)}`).join(" ");
  const area = (points: ClimbPoint[]) => points.length < 2 ? "" : `${path(points)} L${(x(points[points.length - 1].t) * 10).toFixed(2)},94 L${(x(points[0].t) * 10).toFixed(2)},94 Z`;

  const next = steps.find((step) => Date.parse(step.endsAt) > now && step.plannedNetCents > 0);
  const lastDay = days[days.length - 1];
  const endDay = lastDay ? formatInTimeZone(`${lastDay.date}T12:00:00Z`, "UTC", "EEEE") : "the end of the week";
  // The week's last midnight belongs to its last day.
  const momentLabel = (t: number) => stamp(new Date(Math.min(t, weekEnd - MINUTE)), timeZone, "EEEE h:mm a");

  // One label a day, over that day's last step.
  const labels = days.flatMap((day) => {
    const dayStart = fromZonedTime(`${day.date}T00:00:00`, timeZone).getTime();
    const dayEnd = fromZonedTime(`${day.date}T23:59:59.999`, timeZone).getTime();
    const onDay = steps.filter((step) => { const end = Date.parse(step.endsAt); return end > dayStart && end <= dayEnd + 1; });
    const value = onDay.reduce((total, step) => total + step.earnedNetCents + step.plannedNetCents, 0);
    if (value <= 0) return [];
    const last = onDay[onDay.length - 1];
    const top = steps.slice(0, steps.indexOf(last) + 1).reduce((total, step) => total + step.earnedNetCents + step.plannedNetCents, 0);
    return [{
      date: day.date, value, left: Math.min(92, Math.max(8, x(Date.parse(last.endsAt)) - 2)), top: y(top), bottom: 100 - y(top),
      colors: [...new Set(onDay.map((step) => step.jobColor))],
      worked: onDay.every((step) => step.plannedNetCents === 0),
      isNext: next !== undefined && onDay.includes(next),
    }];
  });
  const crowded = crowdedLabels(labels);

  const cursor = at ?? now;

  function take(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    cancelAnimationFrame(frame.current);
    const box = plot.current!.getBoundingClientRect();
    grip.current = event.clientX - box.left - x(cursor) / 100 * box.width;
    event.currentTarget.setPointerCapture(event.pointerId);
    setHold("held");
  }

  function drag(event: PointerEvent<HTMLElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = plot.current!.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (event.clientX - grip.current - box.left) / box.width));
    const stepMs = STEP_MINUTES * MINUTE;
    setAt(weekStart + Math.round(share * (weekEnd - weekStart) / stepMs) * stepMs);
  }

  /** By hand, so it also plays with the device's animations turned off. */
  function letGo() {
    if (at === null) { setHold(null); return; }
    setHold("homeward");
    const startedAt = performance.now();
    const tick = () => {
      const progress = Math.min(1, (performance.now() - startedAt) / HOME_MS);
      if (progress === 1) { setAt(null); setHold(null); return; }
      setAt(at + (now - at) * (1 - (1 - progress) ** 3));
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }

  return <section aria-labelledby="pay-climb-title" className={styles.card}>
    <div className={styles.head}>
      <h2 id="pay-climb-title" className="text-sm font-medium text-[var(--muted-foreground)]">Your pay this week, {rangeLabel}</h2>
      {remainingShiftCount > 0 && <span className={styles.badge}>{remainingShiftCount} shift{remainingShiftCount === 1 ? "" : "s"} to go</span>}
    </div>
    <p className={cn(styles.amount, (expected || cents <= 0) && styles.quiet)}>{formatCents(cents)}</p>
    <p className={styles.sub} title="After tax and deductions">
      {at !== null && hold !== "homeward" ? `${at > now ? "expected" : "earned"} by ${momentLabel(at)}`
        : steps.length === 0 ? "Every shift you plan adds a step."
        : planned > 0 ? <>earned so far, <span className={styles.plan}>{formatCents(projected)}</span> by {endDay} if you work what&apos;s planned</>
        : "earned this week, with nothing else planned."}
    </p>

    <div ref={plot} className={styles.plot}>
      <div aria-hidden="true" className={styles.drawn}>
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
          {steps.length === 0 && <ClimbToCome />}
          <path d={area(line.past)} className={styles.areaEarned} />
          <path d={area(line.future)} className={styles.areaPlanned} />
          <line x1="0" y1="94" x2="1000" y2="94" className={styles.baseline} vectorEffect="non-scaling-stroke" />
          <path d={path(line.past)} className={styles.lineEarned} vectorEffect="non-scaling-stroke" />
          {line.future.length > 1 && <path d={path(line.future)} className={styles.linePlanned} vectorEffect="non-scaling-stroke" />}
        </svg>
        {labels.map((label) => <span key={label.date} className={cn(styles.step, !label.worked && styles.stepPlanned, crowded.has(label) && styles.stepCrowded)} style={{ left: `${label.left}%`, top: `calc(${label.top}% - 12px)` }}>
          {label.colors.map((color) => <i key={color} style={{ background: color }} />)}+{formatCents(label.value)}
        </span>)}
      </div>
      <input type="range" min={0} max={Math.round((weekEnd - weekStart) / MINUTE)} step={STEP_MINUTES} value={Math.round((cursor - weekStart) / MINUTE / STEP_MINUTES) * STEP_MINUTES}
        aria-label="Your pay by this point in the week" aria-valuetext={`${formatCents(cents)} ${cursor > now ? "expected" : "earned"} by ${momentLabel(cursor)}`}
        onChange={(event) => setAt(weekStart + Number(event.target.value) * MINUTE)} onBlur={() => setAt(null)} />
      <span aria-hidden="true" data-grip="" data-held={hold === "held" || undefined} className={styles.grip} style={{ left: `${x(cursor)}%`, "--dot": `${y(cents)}%` } as CSSProperties}
        onPointerDown={take} onPointerMove={drag} onLostPointerCapture={letGo}><span className={styles.cursor}><i /></span></span>
    </div>
    <ol className={styles.days} aria-hidden="true">
      {days.map((day) => <li key={day.date} className={day.isToday ? styles.today : undefined}><span>{day.weekday}</span><b>{day.dayNumber}</b></li>)}
    </ol>

    {steps.length > 0 && <ol className="sr-only" aria-label="Pay by shift this week">
      {steps.map((step) => <li key={step.id}>{step.jobName}, {stamp(step.startsAt, timeZone, "EEEE h:mm a")}: {step.plannedNetCents > 0 ? `${formatCents(step.earnedNetCents + step.plannedNetCents)} planned` : `${formatCents(step.earnedNetCents)} earned`}</li>)}
    </ol>}

    <div className={styles.foot}>
      {next ? <p className="min-w-0 [overflow-wrap:anywhere]">Next: <IntentLink href={withReturn(`/shifts/${next.id}/edit`, "/")} className="font-semibold text-[var(--foreground)] transition-colors hover:text-[var(--primary)]">{stamp(next.startsAt, timeZone, "EEE h:mm a")}</IntentLink>, {next.jobName}, <span className={styles.plan}>+{formatCents(next.plannedNetCents)}</span></p>
        : steps.length === 0 ? jobs.length === 0 ? <p>Add a job to start the week.</p> : <Link href={withReturn("/shifts/new", "/")} className={styles.link}>Add a shift</Link>
        : <p>That&apos;s the week. Nothing else planned.</p>}
      <JobLimits jobs={jobs} />
    </div>
  </section>;
}

/** Jobs with a limit of their own: planned hours against it, in the warning tone when one is close or past it. */
function JobLimits({ jobs }: { jobs: JobSummary[] }) {
  const { formatMinutes } = useDisplay();
  const rows = buildJobLimitRows(jobs.map((job) => ({ ...job, limitMinutes: job.weeklyLimitMinutes }))).filter((row) => row.limitMinutes !== null);
  if (rows.length === 0) return null;
  return <ul aria-label="Weekly limits by job" className="flex flex-wrap gap-x-5 gap-y-1.5">
    {rows.map((row) => <li key={row.id} title={row.name} className="flex items-center gap-2 tabular-nums">
      <i aria-hidden="true" className={styles.dot} style={{ background: row.color }} />
      <span className="sr-only">{row.name}: </span>
      <span><b className={cn("font-semibold", TONE_TEXT[row.tone])}>{formatMinutes(row.plannedMinutes)}</b> of {formatMinutes(row.limitMinutes ?? 0)}</span>
    </li>)}
  </ul>;
}
