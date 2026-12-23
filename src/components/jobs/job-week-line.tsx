"use client";

import { useDisplay } from "@/components/display-provider";
import { useLiveWeekJobs } from "@/components/use-live-week";
import type { LiveTimer } from "@/lib/shift-timer";
import { buildJobLimitRows, type JobLimitRow } from "@/lib/week-meter";
import { cn } from "@/lib/utils";

/** The header meter's ladder: amber from 80% of the cap, coral at it. */
const TONE_TEXT = { calm: "text-[var(--foreground)]", warning: "text-[var(--warning-ink)]", danger: "text-[var(--danger-ink)]" } as const;
const TONE_FILL = { calm: "var(--job)", warning: "var(--warning)", danger: "var(--danger)" } as const;

/** A thin track with the job's colour (or the cap's warning tone) filled in. */
export function Meter({ parts, label }: { parts: { width: number; fill: string; planned?: boolean }[]; label?: string }) {
  return <div className="flex h-1.5 overflow-hidden rounded-full bg-[var(--muted)]" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {parts.filter((part) => part.width > 0).map((part, index) => <span key={index} className="h-full transition-[width] duration-500" style={{ width: `${Math.min(100, part.width)}%`, background: part.fill, opacity: part.planned ? 0.4 : 1 }} />)}
  </div>;
}

/** The clock running on this very job, and what its week was counted at. */
export type JobClock = { timer: LiveTimer; countedAt: string; timeZone: string; weekStartsOn: number };

/** A job card's week against its own cap, moving with the clock while it runs on this job. */
export function JobWeekLine({ week, clock }: { week: JobLimitRow; clock: JobClock | null }) {
  return clock ? <LiveWeekLine week={week} clock={clock} /> : <WeekLine week={week} />;
}

function LiveWeekLine({ week, clock }: { week: JobLimitRow; clock: JobClock }) {
  const { jobs } = useLiveWeekJobs([{ ...week, usedMinutes: week.loggedMinutes, scheduledMinutes: week.plannedMinutes - week.loggedMinutes }], clock.timer, clock.countedAt, clock.timeZone, clock.weekStartsOn);
  return <WeekLine week={buildJobLimitRows(jobs)[0] ?? week} />;
}

function WeekLine({ week }: { week: JobLimitRow }) {
  const { formatMinutes } = useDisplay();
  const capped = week.limitMinutes !== null;
  return <div className="grid gap-1.5">
    <p className="flex items-baseline justify-between gap-2 text-xs">
      <span className="text-[var(--muted-foreground)]">This week</span>
      <span className="tabular-nums">
        <span className={cn("font-semibold", TONE_TEXT[week.tone])}>{formatMinutes(week.plannedMinutes)}</span>
        <span className="text-[var(--muted-foreground)]">{capped ? ` / ${formatMinutes(week.limitMinutes!)} limit` : " planned"}</span>
      </span>
    </p>
    {capped && <Meter
      label={`${week.percent}% of this job's weekly limit`}
      parts={[{ width: week.loggedWidth, fill: TONE_FILL[week.tone] }, { width: week.scheduledWidth, fill: TONE_FILL[week.tone], planned: true }]}
    />}
  </div>;
}
