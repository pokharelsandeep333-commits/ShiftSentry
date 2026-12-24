import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { BackToJobs } from "@/components/jobs/back-to-jobs";
import { JobAvatar, formatPercent, takeHomePerHourCents, withheldBasisPoints } from "@/components/jobs/job-summary";
import { JobTabs } from "@/components/jobs/job-tabs";
import { JobWeekFigure } from "@/components/jobs/job-week-figure";
import { buttonVariants } from "@/components/ui/button";
import { IntentLink } from "@/components/ui/intent-link";
import type { Display } from "@/lib/display-preferences";
import { formatCents } from "@/lib/earnings";
import { paydayLabel } from "@/lib/job-card-stats";
import type { JobOverview, JobShift } from "@/lib/job-overview";
import type { JobOverviewData } from "@/lib/job-overview-data";
import { describePaySchedule, payScheduleFromColumns, type JobPayColumns } from "@/lib/pay-period";
import { withReturn } from "@/lib/return-path";
import { timesheetHref } from "@/lib/timesheet";
import { cn } from "@/lib/utils";

type ViewJob = JobPayColumns & { id: string; name: string; color: string; weekly_limit_minutes: number | null; hourly_rate_cents: number; tax_rate_basis_points: number; job_deductions: { name: string; rate_basis_points: number }[] };

const rowLink = "outline-none transition-colors hover:bg-[var(--surface-subtle)] focus-visible:bg-[var(--surface-subtle)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--primary)]";
const quiet = "text-[var(--muted-foreground)]";

function Panel({ title, more, children }: { title: string; more?: { href: string; label: string; name: string }; children: ReactNode }) {
  return <section aria-label={title} className="overflow-hidden rounded-2xl border bg-[var(--card)]">
    <div className="flex min-h-14 items-center justify-between gap-3 px-5 sm:px-6">
      <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>
      {more && <IntentLink href={more.href} aria-label={more.name} className="-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 text-sm font-semibold text-[var(--primary)] outline-none transition-colors hover:text-[var(--primary-ink)] focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)]">{more.label}<ChevronRight className="size-4" aria-hidden="true" /></IntentLink>}
    </div>
    {children}
  </section>;
}

/**
 * A job's page: what it pays this period, its week against the limit, its
 * nearest shifts and latest paychecks. Every figure comes from the rules the
 * jobs list, the Overview and Pay periods use (`buildJobOverview`). Changing
 * the job is the other tab.
 */
export function JobOverviewView({ display, job, data, timeZone, weekStartsOn }: { display: Display; job: ViewJob; data: JobOverviewData; timeZone: string; weekStartsOn: number }) {
  const { period, current, week, weeks, paychecks, timer, countedAt } = data;
  const schedule = payScheduleFromColumns(job);
  const here = `/jobs/${job.id}`;
  const settings = `${here}/settings`;
  const addShift = withReturn(`/shifts/new?jobId=${encodeURIComponent(job.id)}`, here);

  return <div style={{ "--job": job.color } as CSSProperties}>
    <BackToJobs />
    <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <JobAvatar name={job.name} color={job.color} />
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight wrap-anywhere sm:text-[1.75rem] sm:leading-9">{job.name}</h1>
          <p className={cn("text-sm tabular-nums", quiet)}>{formatCents(job.hourly_rate_cents)} an hour, about {formatCents(takeHomePerHourCents(job))} take-home</p>
        </div>
      </div>
      {/* On a phone the plus button beside the tabs does this. */}
      <Link href={addShift} className={cn(buttonVariants(), "hidden lg:inline-flex")}><Plus className="size-4" aria-hidden="true" />Add shift</Link>
    </div>
    <JobTabs id={job.id} current="overview" />

    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(19rem,1fr)] xl:gap-5">
      <div className="grid min-w-0 gap-4 xl:gap-5">
        <div className="grid overflow-hidden rounded-2xl border bg-[var(--card)] max-sm:divide-y sm:grid-cols-2 sm:divide-x">
          <section aria-label="This pay period" className="min-w-0 px-5 py-4 sm:px-6 sm:py-5">
            {period ? <>
              <p className={cn("flex flex-wrap justify-between gap-x-3 text-sm", quiet)}><span>This pay period</span><span className="font-medium tabular-nums text-[var(--foreground)]">{paydayLabel(period)}{period.paydayNetCents !== null && <span title="For an earlier pay period">, <span className="text-[var(--success-ink)]">{formatCents(period.paydayNetCents)}</span></span>}</span></p>
              <p className={cn("mt-2 font-display text-[1.75rem] font-semibold leading-9 tracking-tight tabular-nums", period.workedMinutes > 0 ? "text-[var(--success-ink)]" : quiet)}>{formatCents(period.netCents)}</p>
              <p className={cn("mt-0.5 text-sm tabular-nums", quiet)}>{display.formatMinutes(period.workedMinutes)} worked{current && current.scheduled.minutes > 0 && `, +${formatCents(current.scheduled.netCents)} still planned`}</p>
            </> : <>
              <p className={cn("text-sm", quiet)}>This pay period</p>
              <p className="mt-2 text-sm leading-6">Say when this job pays to see each paycheck here.</p>
              <Link href={`${settings}#pay-period`} className="-mb-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--primary)] transition-colors hover:text-[var(--primary-ink)]">Set the pay period<ChevronRight className="size-4" aria-hidden="true" /></Link>
            </>}
          </section>
          <section aria-label="This week" className="min-w-0 px-5 py-4 sm:px-6 sm:py-5"><JobWeekFigure week={week} clock={timer && { timer, countedAt, timeZone, weekStartsOn }} /></section>
        </div>
        <Shifts display={display} data={data} jobId={job.id} timeZone={timeZone} from={here} addShift={addShift} />
      </div>

      <div className="grid min-w-0 gap-4 xl:gap-5">
        <Panel title={`Last ${weeks.length} weeks`}><Weeks display={display} weeks={weeks} /></Panel>
        {schedule && <Panel title="Paychecks" more={{ href: `/pay-periods?job=${job.id}`, label: "All", name: "All paychecks" }}>
          <ul className="divide-y border-t">{paychecks.map((entry) => <li key={entry.start}><IntentLink href={timesheetHref("/pay-periods/timesheet", { job: job.id, start: entry.start, scope: "job" })} title="Open this period's timesheet" className={cn("flex min-h-14 items-center justify-between gap-3 px-5 py-2.5 sm:px-6", rowLink)}>
            <span className="min-w-0 text-sm tabular-nums"><span className="font-semibold">{entry.payday ? display.formatPayDay(entry.payday, true) : entry.isCurrent ? "This period" : display.formatPayPeriod(entry)}</span>{(entry.payday || entry.isCurrent) && <span className={cn("block text-[13px]", quiet)}>{entry.payday && entry.isCurrent ? "This period" : display.formatPayPeriod(entry)}</span>}</span>
            <span className={cn("shrink-0 font-display text-[15px] font-semibold tabular-nums", entry.worked.minutes > 0 ? "text-[var(--success-ink)]" : quiet)}>{formatCents(entry.worked.netCents)}</span>
          </IntentLink></li>)}</ul>
        </Panel>}
        <Panel title="Set up as" more={{ href: settings, label: "Edit", name: "Edit pay and settings" }}>
          <dl className="grid gap-2.5 border-t px-5 py-4 text-sm sm:px-6">
            <Setting label="Tax and deductions" value={formatPercent(withheldBasisPoints(job))} />
            <Setting label="Weekly limit" value={job.weekly_limit_minutes ? display.formatMinutes(job.weekly_limit_minutes) : "None"} />
            <Setting label="Paid" value={schedule ? describePaySchedule(schedule) : "Not set"} />
          </dl>
        </Panel>
      </div>
    </div>
  </div>;
}

function Setting({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-4"><dt className={quiet}>{label}</dt><dd className="text-right font-medium tabular-nums">{value}</dd></div>;
}

function Shifts({ display, data: { underway, ahead, worked }, jobId, timeZone, from, addShift }: { display: Display; data: JobOverviewData; jobId: string; timeZone: string; from: string; addShift: string }) {
  const groups = [
    { title: "Under way", shifts: underway ? [underway] : [], done: false },
    { title: "Coming up", shifts: ahead, done: false },
    { title: "Worked", shifts: worked, done: true },
  ].filter((group) => group.shifts.length > 0);
  if (!groups.length) return <Panel title="Shifts">
    <div className="grid justify-items-start gap-3 border-t px-5 py-5 sm:px-6">
      <p className={cn("text-sm leading-6", quiet)}>No shifts yet. Add one you have worked, or plan the next.</p>
      <Link href={addShift} className={buttonVariants()}>Plan your first shift</Link>
    </div>
  </Panel>;
  return <Panel title="Shifts" more={{ href: `/shifts?job=${jobId}`, label: "All shifts", name: "All shifts" }}>
    {groups.map((group) => <div key={group.title}>
      <h3 className={cn("border-y bg-[var(--surface-subtle)] px-5 py-1.5 text-[13px] font-medium sm:px-6", quiet)}>{group.title}</h3>
      <ul className="divide-y">{group.shifts.map((shift) => <li key={shift.id}><ShiftRow display={display} shift={shift} done={group.done} timeZone={timeZone} from={from} /></li>)}</ul>
    </div>)}
  </Panel>;
}

function ShiftRow({ display, shift, done, timeZone, from }: { display: Display; shift: JobShift; done: boolean; timeZone: string; from: string }) {
  const { stamp, formatMinutes } = display;
  return <IntentLink href={withReturn(`/shifts/${shift.id}/edit`, from)} className={cn("grid grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-4 px-5 py-3 sm:grid-cols-[8.5rem_minmax(0,1fr)_4.5rem_5.5rem_1rem] sm:px-6", rowLink)}>
    <span className="text-sm font-semibold tabular-nums">{stamp(shift.startsAt, timeZone, "EEE, MMM d")}</span>
    <span className={cn("col-start-1 text-[13px] tabular-nums sm:col-start-auto sm:text-sm", quiet)}>{stamp(shift.startsAt, timeZone, "h:mm a")} to {stamp(shift.endsAt, timeZone, "h:mm a")}</span>
    <span className={cn("hidden text-right text-sm tabular-nums sm:block", quiet)}>{formatMinutes(shift.minutes)}</span>
    <span className={cn("col-start-2 row-span-2 row-start-1 text-right font-display text-[15px] font-semibold tabular-nums sm:col-start-auto sm:row-span-1 sm:row-start-auto", done ? "text-[var(--success-ink)]" : quiet)}>{formatCents(shift.netCents)}</span>
    <ChevronRight aria-hidden="true" className={cn("col-start-3 row-span-2 row-start-1 size-4 sm:col-start-auto sm:row-span-1 sm:row-start-auto", quiet)} />
  </IntentLink>;
}

/** Hours worked per week, this week last and in full colour. The busiest week and this one carry their figure; every week's is on hover and read out. */
function Weeks({ display, weeks }: { display: Display; weeks: JobOverview["weeks"] }) {
  const most = Math.max(...weeks.map((week) => week.minutes));
  const last = weeks.length - 1;
  const busiest = weeks.findIndex((week) => week.minutes === most);
  const hours = (minutes: number) => `${Number((minutes / 60).toFixed(1))}h`;
  if (!most) return <p className={cn("border-t px-5 py-4 text-sm sm:px-6", quiet)}>No hours worked in these weeks.</p>;
  return <figure className="px-5 pb-4 pt-1 sm:px-6">
    <ol className="flex h-36 items-stretch gap-2 border-b">
      {weeks.map(({ start, minutes }, index) => {
        const name = index === last ? "This week so far" : `Week of ${display.formatPayDay(start)}`;
        return <li key={start} title={`${name}: ${display.formatMinutes(minutes)}`} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
          <span className="sr-only">{name}: {display.formatMinutes(minutes)}</span>
          {(index === last || index === busiest) && minutes > 0 && <span aria-hidden="true" className={cn("text-xs tabular-nums", quiet)}>{hours(minutes)}</span>}
          <span aria-hidden="true" className="w-full max-w-8 rounded-t bg-[var(--job)]" style={{ height: `${minutes / most * 82}%`, opacity: index === last ? 1 : 0.5 }} />
        </li>;
      })}
    </ol>
    <figcaption aria-hidden="true" className={cn("mt-2 flex justify-between text-xs tabular-nums", quiet)}><span>{display.formatPayDay(weeks[0].start)}</span><span>This week</span></figcaption>
  </figure>;
}
