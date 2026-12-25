"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BriefcaseBusiness } from "lucide-react";
import { textOn } from "@/components/calendar/item-style";
import { useDisplay } from "@/components/display-provider";
import { calculateEarnings, formatCents, totalDeductionRate, type PaySnapshot } from "@/lib/earnings";
import { TRACK_START, shortClock } from "@/lib/setup";
import { DAY_MINUTES } from "@/lib/day-track";
import { cn } from "@/lib/utils";
import styles from "./setup.module.css";

export type StagePose = "terms" | "you" | "limit" | "done";
/** A shift on the drawn week. Minutes count from midnight of its day. */
export type StageBlock = { day: string; from: number; to: number };
type StageProps = {
  pose: StagePose;
  title: string;
  week: string[];
  today: string;
  blocks: StageBlock[];
  job: { name: string; color: string };
  pay: PaySnapshot;
  /** What those shifts come to, each and together. */
  plan: { parts: number[]; usedMinutes: number; netCents: number };
  limitMinutes: number | null;
  /** No job yet: its card is a kept place, and the week has no pay to show. */
  noJob?: boolean;
  /** The next step being pointed at, which the picture acts out. */
  hint?: "job" | "shift" | "calendar" | null;
};

/** Where the picture puts a first shift and a calendar's events, when their row is pointed at: weekday, top and height in percent. */
const GHOSTS = [{ at: 1, top: 14, height: 24, kind: "shift" }, { at: 3, top: 14, height: 24, kind: "shift" }, { at: 0, top: 20, height: 13, kind: "event" }, { at: 2, top: 8, height: 22, kind: "event" }, { at: 4, top: 30, height: 16, kind: "event" }, { at: 5, top: 12, height: 26, kind: "event" }];

const COUNT_MS = 620;
/** The figures say what a week is worth before there is one: this many hours of it. */
const SAMPLE_MINUTES = 600;
/** With no limit there is nothing to fill, so the bar's end is a full week's work. */
const OPEN_BAR_MINUTES = 40 * 60;

/** A number that runs to its new value. Drawn by hand, so it runs with the computer's animations turned off. */
function Count({ value, show }: { value: number; show: (value: number) => string }) {
  const [shown, setShown] = useState(value);
  const at = useRef(value);
  useEffect(() => {
    const from = at.current;
    if (from === value) return;
    const started = performance.now();
    let frame = requestAnimationFrame(function run(now) {
      const done = Math.min(1, (now - started) / COUNT_MS);
      at.current = Math.round(from + (value - from) * (1 - (1 - done) ** 4));
      setShown(at.current);
      if (done < 1) frame = requestAnimationFrame(run);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{show(shown)}</>;
}

/** Three depths that lean away from the pointer. */
function useDepth(world: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    let aimX = 0, aimY = 0, x = 0, y = 0, frame = 0;
    const draw = () => {
      x += (aimX - x) * 0.09;
      y += (aimY - y) * 0.09;
      world.current?.style.setProperty("--lean-x", x.toFixed(4));
      world.current?.style.setProperty("--lean-y", y.toFixed(4));
      frame = Math.abs(aimX - x) + Math.abs(aimY - y) > 0.002 ? requestAnimationFrame(draw) : 0;
    };
    const follow = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      aimX = (event.clientX / window.innerWidth) * 2 - 1;
      aimY = (event.clientY / window.innerHeight) * 2 - 1;
      frame ||= requestAnimationFrame(draw);
    };
    window.addEventListener("pointermove", follow, { passive: true });
    return () => { window.removeEventListener("pointermove", follow); cancelAnimationFrame(frame); };
  }, [world]);
}

/** Sizes the drawing to its box, which is a strip on a phone and half the screen on a computer. */
function useFit() {
  const stage = useRef<HTMLElement>(null);
  const world = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = stage.current!;
    const fit = () => {
      const { clientWidth: width, clientHeight: height } = box;
      const strip = window.innerWidth < 900;
      world.current?.style.setProperty("--fit", String(strip ? Math.min(1.35, Math.max(0.66, Math.min(width / 390, height / 236))) : Math.min(1.4, width / 664, height / 546)));
      box.dataset.ready = "";
    };
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return { stage, world };
}

/**
 * The person's own week, drawn from what they have answered so far: the week,
 * the pay stub and the weekly limit. The three cards stay for the whole setup
 * and only change places (`data-pose`), so each answer visibly lands somewhere.
 * A picture of the form beside it, so it is hidden from screen readers.
 */
export function SetupStage({ pose, title, week, today, blocks, job, pay, plan, limitMinutes, noJob = false, hint = null }: StageProps) {
  const { is24, formatMinutes, stamp, range } = useDisplay();
  const { stage, world } = useFit();
  useDepth(world);
  const noon = (day: string) => `${day}T12:00:00Z`;

  const hour = calculateEarnings(60, pay);
  const cut = totalDeductionRate(pay.deductions);
  const planned = plan.usedMinutes > 0;
  const weekMinutes = limitMinutes ?? SAMPLE_MINUTES;
  const weekNet = planned ? plan.netCents : calculateEarnings(weekMinutes, pay).netCents;
  const weekLabel = planned ? `This week, ${formatMinutes(plan.usedMinutes)}` : limitMinutes !== null ? `A full week, ${formatMinutes(limitMinutes)}` : `A ${formatMinutes(SAMPLE_MINUTES)} week`;

  const left = limitMinutes === null ? null : limitMinutes - plan.usedMinutes;
  const barEnd = Math.max(limitMinutes ?? OPEN_BAR_MINUTES, plan.usedMinutes);
  const bars = planned ? plan.parts : limitMinutes === null ? [] : [limitMinutes];

  return <aside ref={stage} aria-hidden="true" className={styles.stage} data-pose={pose} data-nojob={noJob || undefined} data-hint={hint ?? undefined} style={{ "--job": job.color, "--job-ink": textOn(job.color) } as CSSProperties}>
    <div ref={world} className={styles.world}>
      <div className={cn(styles.layer, styles.weekLayer)}><div className={styles.depth} data-depth="far">
        <div className={cn(styles.sheet, styles.board)}>
          <p className={styles.boardHead}><span className="min-w-0 truncate">{title}</span><span>{range(noon(week[0]), noon(week[6]), "UTC")}</span></p>
          {/* Another week, or another first day, deals the seven days again. */}
          <div key={week[0]} className={styles.days}>
            {week.map((day, index) => {
              const block = blocks.find((item) => item.day === day);
              return <div key={day} className={styles.day} data-today={day === today || undefined} style={{ "--n": index } as CSSProperties}>
                {stamp(noon(day), "UTC", "EEE")}<b>{Number(day.slice(8))}</b>
                <div className={styles.lane}>
                  {pose === "done" && !blocks.length && GHOSTS.filter((ghost) => ghost.at === index).map((ghost) => <span key={ghost.kind} className={styles.ghostBlock} data-kind={ghost.kind} style={{ top: `${ghost.top}%`, height: `${ghost.height}%` }} />)}
                  {block && <div className={styles.shift} data-long={block.to - block.from >= 480 || undefined} style={{ top: `${((block.from - TRACK_START) / DAY_MINUTES) * 100}%`, height: `${((block.to - block.from) / DAY_MINUTES) * 100}%` }}>
                    <span>{shortClock(block.from, is24)}</span>{block.to - block.from >= 210 && <span>{shortClock(block.to, is24)}</span>}
                  </div>}
                </div>
              </div>;
            })}
          </div>
        </div>
      </div></div>

      <div className={cn(styles.layer, styles.stubLayer)}><div className={styles.depth} data-depth="middle">
        {noJob ? <div className={styles.ghost}><div className={styles.ghostHead}><span><BriefcaseBusiness className="size-5" /></span><span>Your first job</span></div><p><span>Hourly rate</span><i /></p><p><span>You keep</span><i /></p></div> : <div className={styles.stubShadow}><div className={styles.stub}>
          <p className={styles.stubName}><i />{job.name}</p>
          <div className={styles.stubHour}>
            <b>One hour</b>
            <p><span>Hourly rate</span><span>{formatCents(pay.hourlyRateCents)}</span></p>
            <p><span>Tax {pay.taxRateBasisPoints / 100}%</span><span>{hour.taxCents ? "−" : ""}{formatCents(hour.taxCents)}</span></p>
            {cut > 0 && <p><span>Deductions {cut / 100}%</span><span>−{formatCents(hour.deductionCents)}</span></p>}
            <p className={styles.keep}><span>You keep</span><strong><Count value={hour.netCents} show={formatCents} /></strong></p>
          </div>
          <div><b>{weekLabel}</b><strong className={styles.stubWeek}>≈ <Count value={weekNet} show={formatCents} /></strong></div>
        </div></div>}
      </div></div>

      <div className={cn(styles.layer, styles.limitLayer)}><div className={styles.depth} data-depth="near">
        <div className={cn(styles.sheet, styles.limit)}>
          <p className={styles.limitTitle}>Weekly limit</p>
          <div className={styles.limitRow}>
            <p className={styles.limitFigure}><Count value={planned || limitMinutes === null ? plan.usedMinutes : limitMinutes} show={(minutes) => formatMinutes(Math.round(minutes / 15) * 15)} /> <small>{limitMinutes === null ? "planned" : planned ? `of ${formatMinutes(limitMinutes)}` : "a week, all jobs"}</small></p>
            {noJob ? null : planned && left !== null ? <p><b>{formatMinutes(left)}</b>left</p>
              : <p><b data-money><Count value={weekNet} show={formatCents} /></b>take-home, about</p>}
          </div>
          <div className={styles.bar} data-empty={!planned || undefined}>{bars.map((minutes, index) => <i key={index} style={{ width: `${(minutes / barEnd) * 100}%` }} />)}</div>
          <p className={styles.limitNote}>{limitMinutes === null ? "No limit. You can set one any time in Settings." : planned ? `Take-home this week, about ${formatCents(plan.netCents)}` : "Every job counts toward it."}</p>
        </div>
      </div></div>
    </div>
  </aside>;
}

/** The picture's ground alone, while the week is on its way. */
export function StageGround() {
  return <div aria-hidden="true" className={styles.stage} />;
}
