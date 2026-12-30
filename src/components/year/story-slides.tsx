"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import type { Shape } from "@/components/year/dots";
import { calendar, dial, heap, kept, numerals, rings, scattered, topJob, week, type Scene } from "@/components/year/shapes";
import styles from "@/components/year/year-story.module.css";
import { buttonVariants } from "@/components/ui/button";
import type { Display } from "@/lib/display-preferences";
import { formatCents } from "@/lib/earnings";
import { reportHref } from "@/lib/earnings-report";
import type { YearStory } from "@/lib/year-story";
import { cn } from "@/lib/utils";

export type Slide = {
  id: string;
  /** What the slide stands on: the page's own ground, the accent, or the top job's color. */
  ground: "plain" | "accent" | "job";
  seconds: number;
  shape: (scene: Scene, ink: number) => Shape;
  content: ReactNode;
  /** The words take the whole width: the dots are behind them. */
  wide?: boolean;
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const COUNT_MS = 1200;
const count = (value: number, one: string, many = `${one}s`) => `${value.toLocaleString("en-US")} ${value === 1 ? one : many}`;

/** A figure that runs up to its value as the slide opens. Screen readers get the value alone. */
function RunUp({ value, format }: { value: number; format: (value: number) => string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const started = performance.now();
    let frame = 0;
    const tick = () => {
      const progress = Math.min(1, (performance.now() - started) / COUNT_MS);
      setShown(Math.round(value * (1 - (1 - progress) ** 4)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  // The final value holds the width, so nothing beside it moves.
  return <span className={styles.runUp}><span className="sr-only">{format(value)}</span><span aria-hidden="true" className={styles.runUpRoom}>{format(value)}</span><span aria-hidden="true">{format(shown)}</span></span>;
}

function Words({ figure, tone, children }: { figure: ReactNode; tone?: "money" | "name"; children: ReactNode }) {
  return <>
    <h1 className={cn("font-display", styles.figure, tone === "money" && styles.money, tone === "name" && styles.name)}>{figure}</h1>
    <div className={styles.words}>{children}</div>
  </>;
}

function Fact({ label, value, money }: { label: string; value: string; money?: boolean }) {
  return <div><dt>{label}</dt><dd className={cn("font-display", money && styles.money)}>{value}</dd></div>;
}

/** The slides of one year, without those the year has nothing for. */
export function storySlides({ story, display, timeZone, weekStartsOn, name, onReplay, close }: { story: YearStory; display: Display; timeZone: string; weekStartsOn: number; name: string | null; onReplay: () => void; close: string }): Slide[] {
  const { formatMinutes, stamp, dayLabel, is24 } = display;
  const { year, soFar, jobs, earnings, week: best, longest, month, milestones } = story;
  const top = jobs[0];
  const others = jobs.slice(1, 4);
  const days = Object.keys(story.days).length;
  const withheld = earnings.grossCents - earnings.netCents;
  const share = earnings.grossCents > 0 ? Math.round(earnings.netCents / earnings.grossCents * 100) : 100;
  const time = (value: string) => stamp(value, timeZone, "h:mm a");
  const wholeDays = Math.floor(story.minutes / 1440);
  const names = Array.from({ length: 7 }, (_, index) => WEEKDAYS[(weekStartsOn + index) % 7].slice(0, 3));
  const startMinute = longest ? Number(stamp(longest.startsAt, timeZone, "H")) * 60 + Number(stamp(longest.startsAt, timeZone, "m")) : 0;

  const slides: (Slide | false)[] = [
    {
      id: "start", ground: "accent", seconds: 6, shape: scattered, wide: true,
      content: <Words figure={<>Your {year}<br />in shifts</>}>
        <p>{name ? `${name}, every` : "Every"} dot here is {story.dotHours === 1 ? "an hour" : `${story.dotHours} hours`} of your work{soFar ? " so far this year" : ""}. Watch where they go.</p>
      </Words>,
    },
    {
      id: "hours", ground: "plain", seconds: 7, shape: rings,
      content: <Words figure={<RunUp value={story.minutes} format={formatMinutes} />}>
        <p>That is what {count(story.shifts || 1, "shift")} came to{wholeDays > 1 ? `, or ${wholeDays} days and nights without a stop` : ""}.</p>
        <p>Your first hour is in the middle, and the year grows around it.</p>
      </Words>,
    },
    {
      id: "days", ground: "plain", seconds: 7, shape: (scene) => calendar(scene, weekStartsOn),
      content: <Words figure={<RunUp value={days} format={(value) => count(value, "day")} />}>
        <p>{days === 1 ? "was a work day" : "were work days"}{story.weekday !== null && days > 6 ? `, most often a ${WEEKDAYS[story.weekday]}` : ""}.</p>
        {month && <p>{dayLabel(`${month.key}-01`, "MMMM")} was the biggest month, with {formatMinutes(month.minutes)}.</p>}
      </Words>,
    },
    earnings.netCents > 0 && {
      id: "pay", ground: "plain", seconds: 7, shape: kept,
      content: <Words tone="money" figure={<RunUp value={earnings.netCents} format={(value) => formatCents(value)} />}>
        <p>Your estimated take-home{withheld > 0 ? `, after ${formatCents(withheld)} in tax and deductions` : ""}.</p>
        {withheld > 0 && <p>Out of every 100 hours, you kept the pay of {share}.</p>}
      </Words>,
    },
    best !== null && days > 1 && {
      id: "week", ground: "plain", seconds: 7, shape: (scene) => week(scene, names, formatMinutes),
      content: <Words figure={<RunUp value={best.minutes} format={formatMinutes} />}>
        <p>Your biggest week, the one that started on {dayLabel(best.start, "MMMM d")}.</p>
        {best.netCents > 0 && <p>It brought home {formatCents(best.netCents)}.</p>}
      </Words>,
    },
    longest !== null && story.shifts > 1 && {
      id: "longest", ground: "plain", seconds: 7, shape: (scene) => dial(scene, startMinute, is24 ? ["00:00", "06:00", "12:00", "18:00"] : ["12 AM", "6 AM", "12 PM", "6 PM"], [time(longest.startsAt), `to ${time(longest.endsAt)}`]),
      content: <Words figure={<RunUp value={longest.minutes} format={formatMinutes} />}>
        <p>Your longest shift, at {jobs[longest.job].name}.</p>
        <p>{stamp(longest.startsAt, timeZone, "EEEE")}, {stamp(longest.startsAt, timeZone, "MMMM d")}<span className="sr-only">, from {time(longest.startsAt)} to {time(longest.endsAt)}</span>.</p>
      </Words>,
    },
    {
      id: "job", ground: "job", seconds: 7, shape: topJob,
      content: <Words tone="name" figure={top.name}>
        <p>{jobs.length === 1 ? `Every one of your ${formatMinutes(top.minutes)} was here.` : `Your top job, with ${formatMinutes(top.minutes)}. That is ${Math.round(top.minutes / story.minutes * 100)}% of your year.`}</p>
        {others.length > 0 && <ul className={styles.others}>{others.map((job, index) => <li key={index}><span>{job.name}</span> <span>{formatMinutes(job.minutes)}</span></li>)}{jobs.length > 4 && <li><span>{count(jobs.length - 4, "more job")}</span></li>}</ul>}
      </Words>,
    },
    milestones.length > 0 && {
      id: "milestones", ground: "plain", seconds: 8, shape: heap, wide: true,
      content: <Words figure={count(milestones.length, "milestone")}>
        <ul className={styles.marks}>{milestones.slice(-12).map((milestone) => <li key={milestone.id}>
          <strong className="font-display">{milestone.mark.toLocaleString("en-US")}</strong>
          <span>{milestone.kind}</span>
          <time dateTime={milestone.reachedAt}>{stamp(milestone.reachedAt, timeZone, "MMMM d")}</time>
        </li>)}</ul>
      </Words>,
    },
    {
      id: "end", ground: "plain", seconds: 0, shape: numerals,
      content: <>
        <h1 className={cn("font-display", styles.last)}>{soFar ? "That is your year so far" : "That was your year"}</h1>
        <dl className={styles.facts}>
          <Fact label="Worked" value={formatMinutes(story.minutes)} />
          {earnings.netCents > 0 && <Fact label="Take-home" value={formatCents(earnings.netCents)} money />}
          <Fact label="Shifts" value={story.shifts.toLocaleString("en-US")} />
          {best && <Fact label="Biggest week" value={formatMinutes(best.minutes)} />}
          {longest && <Fact label="Longest shift" value={formatMinutes(longest.minutes)} />}
          <Fact label="Top job" value={top.name} />
        </dl>
        <div className={styles.actions}>
          <Link href={close} className={buttonVariants()}>Done</Link>
          <button type="button" onClick={onReplay} className={buttonVariants({ variant: "outline" })}><RotateCcw aria-hidden="true" className="size-4" />Play again</button>
          <Link href={reportHref("/pay-periods", year)} className={buttonVariants({ variant: "ghost" })}>Open the report</Link>
        </div>
        <p className={styles.note}>Worked time only, and take-home is an estimate. Archived jobs are left out.</p>
      </>,
    },
  ];
  return slides.filter((slide): slide is Slide => slide !== false);
}
