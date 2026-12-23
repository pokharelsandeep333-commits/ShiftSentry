"use client";

import { useDisplay } from "@/components/display-provider";
import { Meter, type JobClock } from "@/components/jobs/job-week-line";
import { useLiveWeekJobs } from "@/components/use-live-week";
import { buildJobLimitRows, type JobLimitRow } from "@/lib/week-meter";
import { cn } from "@/lib/utils";

/** A job's week against its own limit, large, moving with the clock while it runs on this job. The same row its card draws. */
export function JobWeekFigure({ week, clock }: { week: JobLimitRow; clock: JobClock | null }) {
  return clock ? <LiveWeek week={week} clock={clock} /> : <Week week={week} />;
}

function LiveWeek({ week, clock }: { week: JobLimitRow; clock: JobClock }) {
  const { jobs } = useLiveWeekJobs([{ ...week, usedMinutes: week.loggedMinutes, scheduledMinutes: week.plannedMinutes - week.loggedMinutes }], clock.timer, clock.countedAt, clock.timeZone, clock.weekStartsOn);
  return <Week week={buildJobLimitRows(jobs)[0] ?? week} />;
}

const TONE_TEXT = { calm: "text-[var(--foreground)]", warning: "text-[var(--warning-ink)]", danger: "text-[var(--danger-ink)]" } as const;

function Week({ week }: { week: JobLimitRow }) {
  const { formatMinutes } = useDisplay();
  const { limitMinutes, plannedMinutes, loggedMinutes, tone } = week;
  const left = limitMinutes === null ? null : limitMinutes - plannedMinutes;
  // The job's own colour, as on every chart, until the limit is passed.
  const fill = left !== null && left < 0 ? "var(--danger)" : "var(--job)";
  return <>
    <p className="flex flex-wrap justify-between gap-x-3 text-sm text-[var(--muted-foreground)]">
      <span>This week</span>
      {left !== null && <span className={cn("font-medium tabular-nums", TONE_TEXT[tone])}>{left < 0 ? `${formatMinutes(-left)} over` : `${formatMinutes(left)} left`}</span>}
    </p>
    <p className="mt-2 font-display text-[1.75rem] font-semibold leading-9 tracking-tight tabular-nums">{formatMinutes(plannedMinutes)}{limitMinutes !== null && <span className="ml-1.5 text-base font-medium tracking-normal text-[var(--muted-foreground)]">of {formatMinutes(limitMinutes)}</span>}</p>
    {limitMinutes !== null
      ? <div className="mt-3"><Meter label={`${week.percent}% of this job's weekly limit`} parts={[{ width: week.loggedWidth, fill }, { width: week.scheduledWidth, fill, planned: true }]} /></div>
      : <p className="mt-0.5 text-sm tabular-nums text-[var(--muted-foreground)]">{plannedMinutes > loggedMinutes ? `${formatMinutes(plannedMinutes - loggedMinutes)} of it still planned` : "No weekly limit on this job"}</p>}
  </>;
}
