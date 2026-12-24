"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { useDisplay } from "@/components/display-provider";
import { buttonVariants } from "@/components/ui/button";
import { IntentLink } from "@/components/ui/intent-link";
import type { Display } from "@/lib/display-preferences";
import { formatCents } from "@/lib/earnings";
import { payDate, type PayJob, type PayRow } from "@/lib/pay-overview";
import { addDays, daysBetween } from "@/lib/pay-period";
import { cn } from "@/lib/utils";
import { DateTile } from "./date-tile";
import { payTone, timesheetFor } from "./pay-row";
import styles from "./pay-periods.module.css";

/** One day of the timeline, in pixels, and how far back it goes. */
const DAY = 15;
const TIMELINE_WEEKS = 26;
/** Room after the last payday, for its date. */
const DAYS_AFTER = 8;

const rowId = ({ job, period }: PayRow) => `${job.id} ${period.start}`;
const jobTint = (color: string) => ({ "--job": color } as CSSProperties);
const away = (days: number) => days === 0 ? "today" : days === 1 ? "tomorrow" : days > 0 ? `in ${days} days` : days === -1 ? "yesterday" : `${-days} days ago`;

/**
 * One paycheck as a large stub, each job's next one beside it, and a timeline
 * of which work pays on which day. Picking either puts its paycheck on the
 * stub. Every figure is a paycheck's own; nothing is added up here.
 */
export function Paychecks({ jobs, next, rows, today }: { jobs: PayJob[]; next: PayRow[]; rows: PayRow[]; today: string }) {
  const display = useDisplay();
  const hero = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  // A job's next paycheck can be a period with nothing in it yet, which the list leaves out.
  const all = [...rows, ...next.filter((row) => !rows.some((listed) => rowId(listed) === rowId(row)))];
  const shown = all.find((row) => rowId(row) === picked) ?? next[0];

  function pick(row: PayRow) {
    setPicked(rowId(row));
    // On a phone the stub is a screen above the timeline.
    const box = hero.current?.getBoundingClientRect();
    if (box && box.top + box.height / 2 < 0) hero.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  return <>
    <section ref={hero} aria-label="Next paychecks" className={cn(styles.hero, next.length > 1 && next.length < 5 && styles.heroBeside)}>
      <Stub row={shown} today={today} display={display} />
      {next.length > 1 && <ul className={styles.nextList}>
        {next.map((row) => <li key={rowId(row)}><button type="button" aria-pressed={row === shown} onClick={() => pick(row)} style={jobTint(row.job.color)} className={styles.nextRow}>
          <DateTile day={payDate(row)} over="MMM" />
          <span className="min-w-0">
            <span className="flex items-baseline gap-2 text-sm font-semibold"><i aria-hidden="true" className={styles.dot} /><span className="min-w-0 wrap-anywhere">{row.job.name}</span></span>
            <span className={styles.small}>{row.period.payday ? `${display.dayLabel(payDate(row), "EEE")}, ${away(daysBetween(today, payDate(row)))}` : "Period ends"}</span>
          </span>
          <span className="text-right">
            <b className={cn("font-display text-xl font-semibold tabular-nums tracking-tight", payTone(row))}>{formatCents(row.period.worked.netCents)}</b>
            {row.period.scheduled.minutes > 0 && <span className={cn(styles.small, "tabular-nums")}>+{formatCents(row.period.scheduled.netCents)} planned</span>}
          </span>
        </button></li>)}
      </ul>}
    </section>
    <Timeline jobs={jobs} rows={all} shown={shown} today={today} display={display} onPick={pick} />
  </>;
}

function Stub({ row, today, display }: { row: PayRow; today: string; display: Display }) {
  const { job, period } = row;
  const { worked, scheduled } = period;
  const date = payDate(row);
  const note = scheduled.minutes > 0 ? `earned so far, ${formatCents(scheduled.netCents)} more if you work what's planned`
    : worked.minutes === 0 ? "nothing worked yet"
    : period.isCurrent ? "earned so far, estimated take-home"
    : date < today ? "estimated take-home" : "all worked, estimated take-home";
  return <div className={styles.stubBox}><article className={styles.stub} style={jobTint(job.color)}>
    <div aria-live="polite" className={styles.stubMain}>
      <h2 className="flex items-center gap-2.5 font-semibold"><i aria-hidden="true" className={styles.dot} /><span className="min-w-0 wrap-anywhere">{job.name}</span></h2>
      <p className={styles.stubDate}>{!period.payday && "Period ends "}{display.dayLabel(date, "EEEE, MMM d")} <span>{away(daysBetween(today, date))}</span></p>
      <p className={cn(styles.stubAmount, payTone(row))}>{formatCents(worked.netCents)}</p>
      <p className="text-sm text-[var(--muted-strong)]">{note}</p>
    </div>
    <div className={styles.stubSide}>
      <dl>
        <div><dt>Work from</dt><dd>{display.formatPayPeriod(period)}</dd></div>
        <div><dt>Hours</dt><dd>{display.formatMinutes(worked.minutes)}</dd></div>
        <div><dt>Gross</dt><dd>{formatCents(worked.grossCents)}</dd></div>
        <div><dt>Tax and deductions</dt><dd>{worked.grossCents === worked.netCents ? formatCents(0) : `−${formatCents(worked.grossCents - worked.netCents)}`}</dd></div>
        <div className={styles.stubTotal}><dt>You keep</dt><dd>{formatCents(worked.netCents)}</dd></div>
      </dl>
      <IntentLink href={timesheetFor(row)} className={cn(buttonVariants({ variant: "outline" }), "mt-4 w-full sm:mt-auto")}>Open timesheet</IntentLink>
    </div>
  </article></div>;
}

/** Every period as a bar in its job's lane, with a line down to the day it pays. */
function Timeline({ jobs, rows, shown, today, display, onPick }: { jobs: PayJob[]; rows: PayRow[]; shown: PayRow; today: string; display: Display; onPick: (row: PayRow) => void }) {
  const road = useRef<HTMLDivElement>(null);
  const oldest = addDays(today, -7 * TIMELINE_WEEKS);
  const bars = jobs.flatMap((job, lane) => rows.filter((row) => row.job.id === job.id && row.period.end > oldest).map((row) => ({ row, lane })).sort((left, right) => left.row.period.start.localeCompare(right.row.period.start)));
  const from = bars.map(({ row }) => row.period.start).reduce((first, day) => day < first ? day : first, today);
  const start = from < oldest ? oldest : from;
  const end = addDays(bars.map(({ row }) => payDate(row)).reduce((last, day) => day > last ? day : last, today), DAYS_AFTER);
  const x = (day: string) => daysBetween(start, day) * DAY;
  const width = x(end);
  const now = x(today) + DAY / 2;

  const months: string[] = [];
  for (let month = start; month < end; month = `${addDays(`${month.slice(0, 7)}-01`, 32).slice(0, 7)}-01`) months.push(month);

  // It opens with today a little right of the middle. The scroller counts from
  // its right end (row-reverse), so older weeks loaded on the left move nothing.
  useLayoutEffect(() => {
    const view = road.current;
    if (view) view.scrollLeft = Math.min(0, Math.max(0, now - view.clientWidth * 0.7) - (view.scrollWidth - view.clientWidth));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only where it opens
  }, []);

  // One stop for the Tab key, then the arrow keys go from bar to bar.
  const stop = bars.some(({ row }) => row === shown) ? shown : bars.at(-1)?.row;
  function step(event: KeyboardEvent<HTMLDivElement>) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!move) return;
    const buttons = [...event.currentTarget.querySelectorAll("button")];
    const target = buttons[buttons.indexOf(event.target as HTMLButtonElement) + move];
    if (!target) return;
    event.preventDefault();
    target.focus();
  }

  return <section aria-labelledby="pay-timeline" className={styles.timeline}>
    <div className="px-5 pt-5 sm:px-6">
      <h2 id="pay-timeline" className={styles.heading}>Which work pays when</h2>
      <p className="mt-0.5 text-sm text-[var(--muted-foreground)]">Each bar is a pay period, and the line under it drops to its payday. Pick one to see its paycheck.</p>
    </div>
    <div className={styles.lanes} style={{ "--lanes": jobs.length } as CSSProperties}>
      <ul aria-hidden="true" className={styles.names}>{jobs.map((job) => <li key={job.id} title={job.name} style={jobTint(job.color)}><i className={styles.dot} /><span>{job.name}</span></li>)}</ul>
      <div ref={road} className={styles.road}>
        <div role="toolbar" aria-labelledby="pay-timeline" onKeyDown={step} className={styles.track} style={{ width }}>
          {months.map((month, index) => {
            const room = (index + 1 < months.length ? x(months[index + 1]) : width) - x(month);
            return <span key={month} aria-hidden="true" className={styles.month} style={{ left: x(month) }}>{room > 90 && display.dayLabel(month, "MMMM")}</span>;
          })}
          <span aria-hidden="true" className={styles.now} style={{ left: now }}><b>Today</b></span>
          {bars.map(({ row, lane }) => {
            const { job, period } = row;
            const left = Math.max(0, x(period.start));
            const right = x(period.end) - 4;
            const pays = period.payday && x(period.payday) + DAY / 2;
            const passed = Math.min(1, (now - left) / (right - left));
            const amount = formatCents(period.worked.netCents);
            return <div key={rowId(row)} style={{ ...jobTint(job.color), "--lane": lane } as CSSProperties} className={styles.bar}>
              <button type="button" tabIndex={row === stop ? 0 : -1} aria-pressed={row === shown} onClick={() => onPick(row)} className={styles.period} style={{ left, width: right - left }}
                aria-label={`${amount}, ${job.name}, ${display.formatPayPeriod(period)}, ${period.payday ? `payday ${display.formatPayDay(period.payday)}` : "no payday set"}`}>
                {passed < 1 && <span className={styles.passed} style={{ width: `${Math.max(0, passed) * 100}%` }} />}
                <b>{amount}</b>
              </button>
              {period.payday && typeof pays === "number" && <span aria-hidden="true">
                <span className={styles.elbow} style={{ left: right - 9, width: pays - right + 9 }} />
                <span className={cn(styles.payday, row === shown && styles.paydayShown)} style={{ left: pays }}><i className={styles.dot} /><span>{display.formatPayDay(period.payday)}</span></span>
              </span>}
            </div>;
          })}
        </div>
      </div>
    </div>
  </section>;
}
