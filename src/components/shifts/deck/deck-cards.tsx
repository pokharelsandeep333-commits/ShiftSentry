"use client";

import { createContext, memo, useCallback, useContext, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { ArrowRight, CalendarPlus, ChevronDown, NotebookPen, Play, RefreshCw } from "lucide-react";
import { useDisplay } from "@/components/display-provider";
import { CopyWeekButton } from "@/components/shifts/copy-week";
import type { DeckMotion, Level } from "@/components/shifts/deck/deck-motion";
import { useShiftDeletion } from "@/components/shifts/shift-deletion";
import { ShiftRowActions } from "@/components/shifts/shift-row-actions";
import { WeekNote } from "@/components/shifts/week-note";
import { buttonVariants } from "@/components/ui/button";
import { IntentLink } from "@/components/ui/intent-link";
import { monthLabel } from "@/lib/calendar-range";
import { addLocalDays } from "@/lib/day-track";
import { formatCents } from "@/lib/earnings";
import { withReturn } from "@/lib/return-path";
import { addWeeksToLocalDateTime } from "@/lib/shift-date-time";
import { between, deckName, groupByDay, isAhead, monthDays, monthOf, partOfWeek, restOfWeek, spanOf, sumOf, weekDistance, weeksOfMonth, type DeckClock, type DeckShift, type DeckSum } from "@/lib/shift-deck";
import { shiftLogHref, weekLabel, type LogView, type ShiftFilters } from "@/lib/shift-log";
import { unpaidBreakLabel } from "@/lib/unpaid-break";
import { noteForWeek, type WeekNote as WeekNoteRow } from "@/lib/week-notes";
import { storyHref } from "@/lib/year-story-link";
import styles from "./shift-deck.module.css";

export type DeckJob = { id: string; name: string; color: string; archived: boolean };

export type DeckData = {
  /** The shifts that match the filters, in order of their start. */
  shifts: DeckShift[];
  jobs: Map<string, DeckJob>;
  /** Null when the notes could not be read: the log then shows none. */
  notes: WeekNoteRow[] | null;
  noteWeeks: string[];
  clock: DeckClock;
  timeZone: string;
  filters: ShiftFilters;
  filtered: boolean;
  canAdd: boolean;
};

export type DeckActions = {
  pick: (key: string) => void;
  fold: (key: string) => void;
  toggle: (week: string, button: HTMLElement) => void;
  hop: (month: string, week: string) => void;
  dive: (month: string) => void;
  /** Nothing moves: what is under the pointer is there because someone pointed at it. */
  still: () => boolean;
};

export const DeckDataContext = createContext<DeckData | null>(null);
export const DeckActionsContext = createContext<DeckActions | null>(null);
/** Whether the weeks stand as a deck, and the week that is open inside a month. */
export const DeckOpenContext = createContext<{ deck: boolean; week: string }>({ deck: true, week: "" });

const useDeck = () => useContext(DeckDataContext)!;
const useActions = () => useContext(DeckActionsContext)!;

const NO_JOB: Omit<DeckJob, "id"> = { name: "Archived job", color: "#98a2b3", archived: true };
const jobColor = (color: string) => ({ "--job": color }) as CSSProperties;
const plural = (count: number) => `${count} shift${count === 1 ? "" : "s"}`;
/** A local date read at UTC noon, so naming its weekday cannot slip a day. */
const dayName = (day: string, pattern: string) => formatInTimeZone(`${day}T12:00:00.000Z`, "UTC", pattern);

/** A sum of money in one figure: what was earned, or what is to come when nothing has been. */
const headline = ({ earned, planned }: DeckSum) => earned ?? planned ?? 0;

/** Earned in green, still to come in gray. */
function Money({ sum }: { sum: DeckSum }) {
  if (!sum.count) return null;
  if (sum.earned === null) return <><b data-planned="">{formatCents(sum.planned ?? 0)}</b><small>to come</small></>;
  return <><b>{formatCents(sum.earned)}<span className="sr-only"> earned</span></b>{sum.planned !== null && <small>{formatCents(sum.planned)} to come</small>}</>;
}

/** The small heading of a card, in the sizes the page has always had: hours, and what is earned and to come. */
function Totals({ sum }: { sum: DeckSum }) {
  const { formatMinutes } = useDisplay();
  if (!sum.count) return <span />;
  return <span className={styles.totals}>
    <span className={styles.hours}>{formatMinutes(sum.minutes)}</span>
    <span className={styles.money}>
      {sum.earned !== null && <b>{formatCents(sum.earned)}<i className={sum.planned === null ? "sr-only" : undefined}> earned</i></b>}
      {sum.planned !== null && (sum.earned === null ? <b data-planned="">{formatCents(sum.planned)}<i> to come</i></b> : <span>{formatCents(sum.planned)} to come</span>)}
    </span>
  </span>;
}

/** On its own, so that opening and closing the list draws only the buttons again, not what is in them. */
function FoldButton({ week, children }: { week: string; children: ReactNode }) {
  const { fold } = useActions();
  return <button type="button" data-heading aria-expanded={useContext(DeckOpenContext).deck} onClick={() => fold(week)}>{children}</button>;
}

/**
 * A week's heading, twice on one spot: large in the deck, small in the closed
 * list. `turnHeadings` in deck-motion.ts makes one grow into the other.
 */
function WeekHeading({ week, sum }: { week: string; sum: DeckSum }) {
  const { clock } = useDeck();
  const display = useDisplay();
  const name = deckName("week", week, clock, display), distance = weekDistance(week, clock, display);
  return <h2 className={styles.weekHeading}>
    <FoldButton week={week}>
      <span className={styles.large}>
        <span className={styles.title}><b>{name}</b><span>{distance}<span className={styles.tail}> · {sum.count ? <><span className={styles.count}>{plural(sum.count)} · </span>{display.formatMinutes(sum.minutes)}</> : "No shifts"}</span></span></span>
        <span className={styles.big} data-planned={sum.earned === null || undefined}>{sum.count > 0 && <>{formatCents(headline(sum))}<small>{sum.earned === null ? "to come" : sum.planned === null ? "earned" : `${formatCents(sum.planned)} to come`}</small></>}</span>
        <ChevronDown aria-hidden="true" className={styles.chevron} />
      </span>
      <span className={styles.small}>
        <span className={styles.title} data-present={week === clock.week || undefined}><b>{name}</b><span>{distance}<span className={styles.tail}> · {sum.count ? plural(sum.count) : "No shifts"}</span></span></span>
        <Totals sum={sum} />
        <ChevronDown aria-hidden="true" className={styles.chevron} />
      </span>
    </FoldButton>
  </h2>;
}

/** The heading of a month or a year. It does not fold: the weeks in it do. */
function SheetHeading({ view, id, sum, children }: { view: LogView; id: string; sum: DeckSum; children?: ReactNode }) {
  const { clock } = useDeck();
  const display = useDisplay();
  return <div className={styles.sheetHeading}>
    <div className={styles.title} data-present=""><h2>{deckName(view, id, clock, display)}</h2><span><span className={children ? styles.tail : undefined}>{sum.count ? plural(sum.count) : "No shifts"}</span>{children}</span></div>
    <Totals sum={sum} />
  </div>;
}

function duplicateHref(shift: DeckShift, timeZone: string, from: string) {
  const later = (instant: string) => addWeeksToLocalDateTime(formatInTimeZone(instant, timeZone, "yyyy-MM-dd'T'HH:mm"), 1);
  const params = new URLSearchParams({ jobId: shift.jobId, startsAt: later(shift.startsAt), endsAt: later(shift.endsAt), unpaidBreak: String(shift.unpaidBreakMinutes) });
  if (shift.note) params.set("notes", shift.note);
  return withReturn(`/shifts/new?${params.toString()}`, from);
}

/**
 * One shift. The whole row opens it: the job's name is a link whose hit area is
 * stretched over the row, which keeps the actions menu a separate, real button
 * rather than a button inside a link.
 */
function ShiftRow({ shift, from }: { shift: DeckShift; from: string }) {
  const { jobs, clock, timeZone } = useDeck();
  const display = useDisplay();
  const job = jobs.get(shift.jobId) ?? NO_JOB;
  const upcoming = isAhead(shift, clock.now);
  const { states } = useShiftDeletion();
  const { still } = useActions();
  const time = `${display.stamp(shift.startsAt, timeZone, "h:mm a")} – ${display.stamp(shift.endsAt, timeZone, "h:mm a")}`;
  const overnight = formatInTimeZone(shift.endsAt, timeZone, "yyyy-MM-dd") !== shift.day;
  const extra = [overnight && `ends ${display.stamp(shift.endsAt, timeZone, "EEE")}`, shift.unpaidBreakMinutes > 0 && `${unpaidBreakLabel(shift.unpaidBreakMinutes)} unpaid break`].filter(Boolean).join(", ");
  // Every shift of the weeks after this one is upcoming, so only this week and the next say so.
  const tagged = upcoming && shift.day < addLocalDays(clock.week, 7);
  const editHref = withReturn(`/shifts/${shift.id}/edit`, from);
  return <li className={styles.shift} data-upcoming={upcoming || undefined} data-deleted={states.has(shift.id) || undefined} style={jobColor(job.color)}>
    <div className={styles.job}>
      <IntentLink href={editHref} meant={still} aria-label={`Open ${job.name}, ${display.stamp(shift.startsAt, timeZone, "EEE, MMM d")}, ${time}${upcoming ? ", upcoming" : ""}`}><i aria-hidden="true" /><span>{job.name}</span></IntentLink>
      {(tagged || shift.google || shift.note) && <div className={styles.extra}>
        {tagged && <span data-tag="">Upcoming</span>}
        {shift.google && <span><RefreshCw aria-hidden="true" />Google</span>}
        {shift.note && <span><NotebookPen aria-hidden="true" /><span className="line-clamp-1">{shift.note}</span></span>}
      </div>}
    </div>
    <div className={styles.time}>{time}{extra && <small>{extra}</small>}</div>
    <div className={styles.paid}>{display.formatMinutes(shift.minutes)}</div>
    <div className={styles.net}>{shift.netCents === null ? "–" : formatCents(shift.netCents)}<span className="sr-only"> take-home{upcoming ? ", estimated" : ""}</span></div>
    <div className={styles.menu}><ShiftRowActions shiftId={shift.id} editHref={editHref} duplicateHref={job.archived ? undefined : duplicateHref(shift, timeZone, from)} repeating={shift.google === "series"} /></div>
  </li>;
}

/** What is in a week: its note, Copy to next week, and its shifts under the days they start on. `month` cuts it to the days that lie in that month. */
function WeekBody({ week, month }: { week: string; month?: string }) {
  const { shifts, notes, clock, filters, filtered, canAdd } = useDeck();
  const { hop, still } = useActions();
  const display = useDisplay();
  const [first, after] = month ? partOfWeek(week, month) : spanOf("week", week);
  const mine = between(shifts, first, after), rest = month ? restOfWeek(week, month) : null;
  const range = weekLabel(display, week), present = week === clock.week;
  const from = shiftLogHref(filters, month ? { view: "month", at: month, open: week } : { view: "week", at: present ? "" : week, open: "" });
  // Copying is offered from last week on: an older week would land entirely in the past.
  const copyable = !filtered && week >= addLocalDays(clock.week, -7) && between(shifts, ...spanOf("week", week)).length > 0;
  return <div className={styles.week} data-week-body>
    {notes && <WeekNote weekStart={week} label={`the week of ${range}`} note={noteForWeek(notes, week)} />}
    {copyable && <div className={styles.copy}><CopyWeekButton weekStart={week} label={present ? "this week" : `the week of ${range}`} /></div>}
    {mine.length ? <ol className={styles.days} aria-label={`Shifts for ${range}`}>
      {[...groupByDay(mine)].map(([day, list]) => <li key={day} className={styles.day}>
        <time dateTime={day} data-today={day === clock.today || undefined}><span>{dayName(day, "EEE")}</span><b>{dayName(day, "d")}</b></time>
        <ul>{list.map((shift) => <ShiftRow key={shift.id} shift={shift} from={from} />)}</ul>
      </li>)}
    </ol>
      : <div className={`${styles.days} ${styles.nothing}`}>
        <span>{present ? "Nothing logged this week yet." : "No shifts this week."}</span>
        {present && canAdd && <IntentLink meant={still} href={withReturn("/shifts/new", from)} className={buttonVariants({ variant: "outline", size: "sm" })}><CalendarPlus className="size-4" aria-hidden="true" />Add a shift</IntentLink>}
      </div>}
    {rest && between(shifts, rest.first, addLocalDays(rest.last, 1)).length > 0 && <div className={styles.rest}>
      <button type="button" className={styles.textButton} onClick={() => hop(rest.month, week)}>{rest.first === rest.last ? `${display.dayLabel(rest.first, "MMM d")} is` : `${display.range(`${rest.first}T12:00:00Z`, `${rest.last}T12:00:00Z`, "UTC")} are`} in {monthLabel(rest.month).split(" ")[0]}<ArrowRight aria-hidden="true" /></button>
    </div>}
  </div>;
}

/** A week as a row of its month, with an arrow of its own. Its shifts are drawn once it has been opened. */
function MonthWeek({ week, month }: { week: string; month: string }) {
  const { shifts, notes, clock } = useDeck();
  const { toggle } = useActions();
  const open = useContext(DeckOpenContext).week === week;
  const display = useDisplay();
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);
  const [first, after] = partOfWeek(week, month);
  const sum = sumOf(between(shifts, first, after), clock.now), present = week === clock.week;
  const last = addLocalDays(after, -1);
  const range = first === last ? display.dayLabel(first, "MMM d") : display.range(`${first}T12:00:00Z`, `${last}T12:00:00Z`, "UTC");
  const hours = display.formatMinutes(sum.minutes);
  return <section className={styles.monthWeek} data-week={week} data-open={open || undefined} data-present={present || undefined}>
    <h3><button type="button" aria-expanded={open} onClick={(event) => toggle(week, event.currentTarget)}>
      <span className={styles.rowTitle}>
        <b>{present ? "This week" : range}{notes && noteForWeek(notes, week) && <><NotebookPen aria-hidden="true" /><span className="sr-only">Has a note</span></>}</b>
        {present ? <span>{range}<span className={styles.narrow}> · {hours}</span></span> : <span className={styles.narrow}>{plural(sum.count)} · {hours}</span>}
      </span>
      <span className={styles.rowCount}>{plural(sum.count)}</span>
      <span className={styles.rowHours}>{hours}</span>
      <span className={styles.rowMoney}><Money sum={sum} /></span>
      <ChevronDown aria-hidden="true" />
    </button></h3>
    <div className={styles.fold}><div>{(open || seen) && <WeekBody week={week} month={month} />}</div></div>
  </section>;
}

function MonthSheet({ month }: { month: string }) {
  const { shifts, clock, noteWeeks, filtered } = useDeck();
  const weeks = weeksOfMonth(month, shifts, clock, noteWeeks, filtered);
  return <>
    <SheetHeading view="month" id={month} sum={sumOf(between(shifts, ...spanOf("month", month)), clock.now)} />
    <div className={styles.monthWeeks}>{weeks.length ? weeks.map((week) => <MonthWeek key={week} week={week} month={month} />) : <p className={styles.nothing}>No shifts this month.</p>}</div>
  </>;
}

/** A month in its year: a small pile of its weeks, with a square for every day. */
function YearMonth({ month }: { month: string }) {
  const { shifts, jobs, clock } = useDeck();
  const { dive } = useActions();
  const { formatMinutes } = useDisplay();
  const mine = between(shifts, ...spanOf("month", month)), sum = sumOf(mine, clock.now), name = monthLabel(month).split(" ")[0];
  const { lead, days } = monthDays(month, mine, clock);
  const color = (id: string | undefined) => jobs.get(id ?? "")?.color ?? NO_JOB.color;
  return <button type="button" className={styles.yearMonth} data-month={month} data-present={month === monthOf(clock.today) || undefined} disabled={!sum.count} onClick={() => dive(month)}>
    <b>{name.slice(0, 3)}<span>{name.slice(3)}</span></b>
    {sum.count > 0 && <span className={styles.monthHours}>{formatMinutes(sum.minutes)}</span>}
    <span className={styles.monthSum} data-planned={sum.earned === null || undefined}>{!sum.count ? <small>No shifts</small> : <>{formatCents(headline(sum))}{sum.earned === null ? <small>to come</small> : <span className="sr-only"> earned</span>}</>}</span>
    {sum.count > 0 && <span className={styles.squares} aria-hidden="true">
      {days.map(({ day, kind, jobs: worked }, index) => {
        const one = color(worked[0]);
        return <i key={day} data-kind={kind} data-today={day === clock.today || undefined} style={{
          gridColumnStart: index ? undefined : lead + 1,
          ...(kind === "worked" && { background: worked[1] ? `linear-gradient(135deg, ${one} 50%, ${color(worked[1])} 50%)` : one }),
          ...(kind === "planned" && jobColor(one)),
        }} />;
      })}
    </span>}
  </button>;
}

function YearSheet({ year }: { year: string }) {
  const { shifts, clock } = useDeck();
  const sum = sumOf(between(shifts, ...spanOf("year", year)), clock.now);
  return <>
    <SheetHeading view="year" id={year} sum={sum}>
      {sum.earned !== null && <Link href={storyHref(Number(year), "shifts")} prefetch={false} className={styles.textButton}><Play aria-hidden="true" />Your year<span className={styles.count}> in shifts</span></Link>}
    </SheetHeading>
    <div className={styles.yearMonths}>{Array.from({ length: 12 }, (_, index) => <YearMonth key={index} month={`${year}-${String(index + 1).padStart(2, "0")}`} />)}</div>
  </>;
}

/** The strip of a card that waits: enough to read it by, and a press brings it to the front. */
function Edge({ view, id, sum }: { view: LogView; id: string; sum: DeckSum }) {
  const { clock } = useDeck();
  const { pick } = useActions();
  const display = useDisplay();
  return <button type="button" className={styles.edge} onClick={() => pick(id)}>
    <span className="sr-only">Go to </span><b>{deckName(view, id, clock, display)}</b>
    <span>{sum.count ? `${plural(sum.count)} · ${display.formatMinutes(sum.minutes)}` : "No shifts"}</span>
    {sum.count > 0 && <i data-planned={sum.earned === null || undefined}>{formatCents(headline(sum))}</i>}
  </button>;
}

/**
 * One card of the deck. Its three children are its face, a shade that dims it
 * while it stands behind, and its edge: deck-motion.ts takes them in this order
 * and writes where they are, so none of them may take a `style` here.
 */
export const DeckCard = memo(function DeckCard({ motion, view, id, level, place }: { motion: DeckMotion; view: LogView; id: string; level: Level; /** How many cards behind the front one, until the motion takes over. */ place: number }) {
  const { shifts, clock } = useDeck();
  const display = useDisplay();
  const ref = useCallback((box: HTMLElement | null) => box ? motion.register(id, box) : undefined, [motion, id]);
  const sum = sumOf(between(shifts, ...spanOf(view, id)), clock.now);
  return <section ref={ref} className={styles.card} data-view={view} data-behind={place} style={{ "--behind": place } as CSSProperties} aria-label={deckName(view, id, clock, display)}>
    <div className={styles.face}>
      {level > 0 && (view === "week" ? <><WeekHeading week={id} sum={sum} />{level === 2 && <WeekBody week={id} />}</>
        : view === "month" ? <MonthSheet month={id} /> : <YearSheet year={id} />)}
    </div>
    <div className={styles.shade} />
    <Edge view={view} id={id} sum={sum} />
  </section>;
});
