"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { closeMilestones } from "@/app/actions/work";
import { useDisplay } from "@/components/display-provider";
import { burst } from "@/components/milestones/burst";
import styles from "@/components/milestones/milestone-card.module.css";
import type { Display } from "@/lib/display-preferences";
import { formatCents } from "@/lib/earnings";
import type { Milestone } from "@/lib/milestones";

/** Closed or celebrated in this tab. The page can be drawn again from the router's cache before the server knows. */
const closed = new Set<string>();
const celebrated = new Set<string>();

const DOTS = 28;

function words(milestone: Milestone, { formatMinutes, dayLabel, stamp }: Display, timeZone: string) {
  if (milestone.kind === "week") {
    const amount = (value: number) => milestone.by === "pay" ? formatCents(value) : formatMinutes(value);
    return {
      badge: "Best",
      title: "Best week ever",
      text: `${milestone.by === "pay" ? `${formatCents(milestone.netCents)} take-home` : formatMinutes(milestone.minutes)} in the week of ${dayLabel(milestone.weekStart, "MMMM d")}. Your best before that was ${amount(milestone.before)}.`,
    };
  }
  const mark = milestone.mark.toLocaleString("en-US");
  const day = stamp(milestone.reachedAt, timeZone, "EEEE");
  return {
    badge: mark,
    title: `${mark} ${milestone.kind}`,
    text: `${milestone.kind === "shifts" ? `You finished shift number ${mark} on ${day}.` : `You passed ${mark} hours of work on ${day}.`}${milestone.next ? ` Next up: ${milestone.next.toLocaleString("en-US")}.` : ""}`,
  };
}

/** The newest milestone, with any others from the same days as one line each. It covers nothing and waits to be closed. */
export function MilestoneCard({ milestones, timeZone }: { milestones: Milestone[]; timeZone: string }) {
  const display = useDisplay();
  const [shut, setShut] = useState(false);
  const badge = useRef<HTMLDivElement>(null);
  const news = milestones.filter(({ id }) => !closed.has(id));
  const first = news[0]?.id;

  useEffect(() => {
    if (!first || celebrated.has(first) || !badge.current) return;
    celebrated.add(first);
    return burst(badge.current);
  }, [first]);

  if (shut || !first) return null;
  const { badge: mark, title, text } = words(news[0], display, timeZone);
  const others = news.slice(1).map((milestone) => words(milestone, display, timeZone).title);

  function close() {
    news.forEach(({ id }) => closed.add(id));
    setShut(true);
    // Nothing on screen waits for this. If it fails, the card is there again next time.
    closeMilestones(news.slice(0, 10).map(({ id }) => id)).catch(() => {});
  }

  return <section aria-label="Milestone" data-milestone={first} className={styles.card}>
    <div ref={badge} className={styles.badge} aria-hidden="true">
      <svg viewBox="-50 -50 100 100">{Array.from({ length: DOTS }, (_, index) => {
        const angle = index / DOTS * Math.PI * 2 - Math.PI / 2;
        return <circle key={index} cx={(Math.cos(angle) * 44).toFixed(2)} cy={(Math.sin(angle) * 44).toFixed(2)} r="3.3" style={{ animationDelay: `${120 + index * 22}ms` }} />;
      })}</svg>
      <span className="font-display" data-long={mark.length > 3 || undefined}>{mark}</span>
    </div>
    <div className={styles.words}>
      <h2 className="font-display">{title}</h2>
      <p>{text}</p>
      {others.length > 0 && <p>Also new: {others.join(", ")}.</p>}
    </div>
    <button type="button" onClick={close} aria-label="Close"><X aria-hidden="true" className="size-4.5" /></button>
  </section>;
}
