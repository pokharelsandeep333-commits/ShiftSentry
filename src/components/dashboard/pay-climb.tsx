import { useDisplay } from "@/components/display-provider";
import Link from "next/link";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { IntentLink } from "@/components/ui/intent-link";
import type { PayClimbStep, WorkDay } from "@/lib/dashboard-insights";
import { formatCents } from "@/lib/earnings";
import { withReturn } from "@/lib/return-path";
import type { JobSummary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Amount } from "./money-tone";
import { JobLimits } from "./week-card";
import styles from "./dashboard.module.css";

type Point = { t: number; cents: number };

/**
 * The week's pay as a line over time: flat between shifts, rising across each
 * one. Everything before now is earned; the rest is what the planned shifts
 * would add. A shift under way gets a point at now, so the line turns from
 * solid to dashed exactly where the earned figure stops.
 */
function climbPoints(steps: PayClimbStep[], weekStart: number, weekEnd: number, now: number) {
  const points: Point[] = [{ t: weekStart, cents: 0 }];
  let cents = 0;
  for (const step of steps) {
    const start = Date.parse(step.startsAt);
    const end = Date.parse(step.endsAt);
    points.push({ t: start, cents });
    if (start < now && now < end) points.push({ t: now, cents: cents + step.earnedNetCents });
    cents += step.earnedNetCents + step.plannedNetCents;
    points.push({ t: end, cents });
  }
  points.push({ t: weekEnd, cents });
  const split = points.findIndex((point) => point.t >= now);
  const earned = steps.reduce((total, step) => total + step.earnedNetCents, 0);
  if (split === -1) return { past: points, future: [] };
  if (points[split].t !== now) points.splice(split, 0, { t: now, cents: earned });
  return { past: points.slice(0, split + 1), future: points.slice(split) };
}

type PayClimbProps = {
  steps: PayClimbStep[];
  days: WorkDay[];
  /** Jobs whose own limits to list here; empty when the cap card lists them. */
  jobs: JobSummary[];
  weekStartsAt: string;
  weekEndsAt: string;
  snapshotAt: string;
  timeZone: string;
  rangeLabel: string;
  remainingShiftCount: number;
};

/**
 * This week's pay, climbing a step with every shift. The cap card above is the
 * guardrail and carries the hours; this one is the reward and carries only
 * money, so the two never compete.
 */
export function PayClimb({ steps, days, jobs, weekStartsAt, weekEndsAt, snapshotAt, timeZone, rangeLabel, remainingShiftCount }: PayClimbProps) {
  const { stamp } = useDisplay();
  const weekStart = Date.parse(weekStartsAt);
  const weekEnd = Date.parse(weekEndsAt);
  const now = Date.parse(snapshotAt);
  const earned = steps.reduce((total, step) => total + step.earnedNetCents, 0);
  const planned = steps.reduce((total, step) => total + step.plannedNetCents, 0);
  const projected = earned + planned;
  const { past, future } = climbPoints(steps, weekStart, weekEnd, now);
  // Leave headroom above the top step for its label.
  const scale = Math.max(projected, 1);
  const x = (t: number) => ((t - weekStart) / (weekEnd - weekStart)) * 100;
  const y = (cents: number) => 100 - (cents / scale) * 82;
  const line = (points: Point[]) => points.map((point, index) => `${index === 0 ? "M" : "L"}${(x(point.t) * 10).toFixed(2)},${y(point.cents).toFixed(2)}`).join(" ");
  const area = (points: Point[]) => points.length < 2 ? "" : `${line(points)} L${(x(points[points.length - 1].t) * 10).toFixed(2)},100 L${(x(points[0].t) * 10).toFixed(2)},100 Z`;
  const next = steps.find((step) => Date.parse(step.endsAt) > now && step.plannedNetCents > 0);
  const lastDay = days[days.length - 1];
  const endDay = lastDay ? formatInTimeZone(`${lastDay.date}T12:00:00Z`, "UTC", "EEEE") : "the end of the week";

  // One label per day, over the day's last step, so two short shifts on one
  // day do not stack two pills on top of each other.
  const labels = days.flatMap((day) => {
    const dayStart = fromZonedTime(`${day.date}T00:00:00`, timeZone).getTime();
    const dayEnd = fromZonedTime(`${day.date}T23:59:59.999`, timeZone).getTime();
    const onDay = steps.filter((step) => { const end = Date.parse(step.endsAt); return end > dayStart && end <= dayEnd + 1; });
    if (onDay.length === 0) return [];
    const cents = onDay.reduce((total, step) => total + step.earnedNetCents + step.plannedNetCents, 0);
    if (cents <= 0) return [];
    const last = onDay[onDay.length - 1];
    const top = steps.slice(0, steps.indexOf(last) + 1).reduce((total, step) => total + step.earnedNetCents + step.plannedNetCents, 0);
    const isNext = next ? onDay.includes(next) : false;
    const worked = onDay.every((step) => step.plannedNetCents === 0);
    return [{ date: day.date, cents, left: Math.min(93, Math.max(7, x(Date.parse(last.endsAt)))), bottom: 100 - y(top), color: last.jobColor, isNext, worked }];
  });

  return <section data-ink aria-labelledby="pay-climb-title" className={cn("premium-card", styles.card, styles.climb)}>
    <div className={styles.head}>
      <h2 id="pay-climb-title" className={styles.title}>Your pay this week</h2>
      <span className={cn(styles.sub, "whitespace-nowrap tabular-nums")}>{rangeLabel}</span>
    </div>
    <dl className={styles.climbFigures} title="After tax and deductions">
      <div><dt>Earned so far</dt><dd className={styles.figure}><Amount cents={earned} tone="earned" /></dd></div>
      {planned > 0 && <div><dt>By {endDay}, with what&apos;s planned</dt><dd className={styles.figureSide}><Amount cents={projected} tone="planned" /></dd></div>}
    </dl>

    <div className={styles.climbPlot} aria-hidden="true">
      <div className={styles.climbDraw}>
        <svg className={styles.climbSvg} viewBox="0 0 1000 100" preserveAspectRatio="none">
          <path d={area(past)} className={styles.climbAreaEarned} />
          <line x1="0" y1="100" x2="1000" y2="100" className={styles.climbBaseline} vectorEffect="non-scaling-stroke" />
          {future.length > 1 && <path d={line(future)} className={styles.climbLinePlanned} vectorEffect="non-scaling-stroke" />}
          <path d={line(past)} className={styles.climbLineEarned} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className={styles.climbNow} style={{ left: `${x(now)}%`, top: `${y(earned)}%` }} />
        {labels.map((label) => <span key={label.date} className={cn(styles.climbStep, !label.worked && styles.climbStepPlanned)} style={{ left: `${label.left}%`, bottom: `calc(${label.bottom}% + 9px)` }}>+{formatCents(label.cents)}</span>)}
      </div>
      <div className={styles.climbZones}>
        {days.map((day) => {
          const onDay = steps.filter((step) => formatInTimeZone(step.startsAt, timeZone, "yyyy-MM-dd") === day.date);
          return <div key={day.date} className={cn(styles.climbZone, day.isToday && styles.climbToday)}>
            {onDay.length > 0 && <div className={styles.climbTip}>
              <p className="font-semibold">{day.weekday} {day.dayNumber}</p>
              <ul>{onDay.map((step) => <li key={step.id}><span className={styles.dot} style={{ background: step.jobColor }} /><span className="truncate">{step.jobName}</span><b>{formatCents(step.earnedNetCents + step.plannedNetCents)}</b></li>)}</ul>
            </div>}
          </div>;
        })}
      </div>
    </div>
    <ol className={styles.climbDays} aria-hidden="true">
      {days.map((day) => <li key={day.date} className={cn(styles.dayName, day.isToday && styles.dayToday)}><span>{day.weekday}</span><b>{day.dayNumber}</b></li>)}
    </ol>

    {steps.length > 0 && <ol className="sr-only" aria-label="Pay by shift this week">
      {steps.map((step) => <li key={step.id}>{step.jobName}, {stamp(step.startsAt, timeZone, "EEEE h:mm a")}: {step.plannedNetCents > 0 ? `${formatCents(step.earnedNetCents + step.plannedNetCents)} planned` : `${formatCents(step.earnedNetCents)} earned`}</li>)}
    </ol>}

    <div className={styles.foot}>
      {next ? <p className="min-w-0 [overflow-wrap:anywhere]">Next step: <IntentLink href={withReturn(`/shifts/${next.id}/edit`, "/")}>{stamp(next.startsAt, timeZone, "EEE h:mm a")}</IntentLink>, {next.jobName}, +{formatCents(next.plannedNetCents)}</p>
        : steps.length === 0 ? <Link href={withReturn("/shifts/new", "/")}>Add a shift</Link>
        : <p>That&apos;s the week. Nothing else planned.</p>}
      {remainingShiftCount > 0 && <p className="whitespace-nowrap tabular-nums">{remainingShiftCount} shift{remainingShiftCount === 1 ? "" : "s"} to go</p>}
    </div>
    <JobLimits jobs={jobs} />
  </section>;
}
