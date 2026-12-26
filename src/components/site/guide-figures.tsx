"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import "./figures.css";

/**
 * The pictures in the guides, each drawn from the numbers its guide uses: two
 * jobs in one week, 16 of 20 hours and one more shift, a shift at $15.00 with
 * 10% tax and a 5% deduction, and a shift over midnight. Change one together
 * with its guide in `src/lib/guides.ts`. Two of them answer to a press; `still`
 * leaves the buttons out, for the list.
 */
const PICTURES: Record<string, (props: { still: boolean }) => ReactNode> = {
  "track-hours-across-multiple-jobs": TwoJobs,
  "stay-under-weekly-hour-limit": WeeklyLimit,
  "estimate-take-home-pay-per-shift": ShiftPay,
};

export function GuidePicture({ slug, still = false }: { slug: string; still?: boolean }) {
  const Picture = PICTURES[slug];
  return Picture ? <Picture still={still} /> : null;
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SHIFTS = [
  { day: 0, hours: 4, job: "campus" },
  { day: 1, hours: 5, job: "cafe" },
  { day: 2, hours: 4, job: "campus" },
  { day: 4, hours: 3, job: "campus" },
];
/** A day's cell is drawn six hours wide, so a shift fills its share of it. */
const CELL_HOURS = 6;

function TwoJobs() {
  const line = (name: string, detail: string, shifts: typeof SHIFTS, total = false) => <div className={total ? "fig-line fig-total" : "fig-line"}>
    <b>{name}<small>{detail}</small></b>
    <div aria-hidden="true" className="fig-lane">{shifts.map(({ day, hours, job }) => <span key={day} className="fig-shift" style={{ "--job": `var(--${job})`, left: `${(day + (1 - hours / CELL_HOURS) / 2) / 7 * 100}%`, width: `${hours / CELL_HOURS / 7 * 100}%` } as CSSProperties}>{hours}h</span>)}</div>
    <strong>{shifts.reduce((sum, { hours }) => sum + hours, 0)}h</strong>
  </div>;
  return <div className="fig">
    <div aria-hidden="true" className="fig-line fig-days-line"><div className="fig-days">{DAYS.map((day) => <span key={day}>{day}</span>)}</div></div>
    {line("Campus desk", "their hours", SHIFTS.filter(({ job }) => job === "campus"))}
    {line("River café", "their hours", SHIFTS.filter(({ job }) => job === "cafe"))}
    {line("Your week", "both together", SHIFTS, true)}
  </div>;
}

const LIMIT = 20;
const PLANNED = 16;
const EXTRA = [
  { hours: 0, label: "Nothing more", state: "near", says: "80% of your limit" },
  { hours: 4, label: "Add a 4 hour shift", state: "full", says: "It fits exactly" },
  { hours: 5, label: "Add a 5 hour shift", state: "over", says: "1 hour over, so it's refused" },
] as const;

function WeeklyLimit({ still }: { still: boolean }) {
  const [picked, setPicked] = useState(2);
  const { hours, state, says } = EXTRA[picked];
  return <div className="fig" data-state={state}>
    <div className="fig-big" role={still ? undefined : "status"}><strong>{PLANNED + hours}h<small>of {LIMIT}h</small></strong><span className="fig-tag">{says}</span></div>
    <div aria-hidden="true" className="fig-limit"><div>
      <i style={{ left: 0, width: `${PLANNED / LIMIT * 100}%`, background: "var(--p)" }} />
      <i style={{ left: `calc(${PLANNED / LIMIT * 100}% + 2px)`, width: hours ? `calc(${hours / LIMIT * 100}% - 2px)` : 0, background: state === "over" ? "var(--danger)" : "var(--success)" }} />
      <em />
    </div></div>
    <p className="fig-axis"><span>{PLANNED} hours already planned</span><span>{LIMIT} hour limit</span></p>
    {!still && <div role="group" aria-label="One more shift" className="fig-picks">{EXTRA.map(({ label }, index) => <button key={label} type="button" aria-pressed={index === picked} onClick={() => setPicked(index)}>{label}</button>)}</div>}
  </div>;
}

const RATE_CENTS = 1500;
const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

function ShiftPay({ still }: { still: boolean }) {
  const [hours, setHours] = useState(4);
  const gross = hours * RATE_CENTS, tax = gross / 10, deduction = gross / 20, net = gross - tax - deduction;
  const worked = `${hours} ${hours === 1 ? "hour" : "hours"}`;
  return <div className="fig fig-pay">
    <div>
      <div className="fig-big">
        <strong>{dollars(net)}</strong>
        {!still && <span role="group" aria-label="Hours worked" className="fig-step">
          <button type="button" aria-label="One hour less" disabled={hours <= 1} onClick={() => setHours(hours - 1)}><Minus aria-hidden="true" /></button>
          <b role="status">{worked}</b>
          <button type="button" aria-label="One hour more" disabled={hours >= 12} onClick={() => setHours(hours + 1)}><Plus aria-hidden="true" /></button>
        </span>}
      </div>
      <div aria-hidden="true" className="fig-cut">
        <i style={{ flex: 85, background: "var(--success)" }} />
        <i style={{ flex: 10, background: "color-mix(in srgb, var(--ink) 34%, var(--card))" }} />
        <i style={{ flex: 5, background: "color-mix(in srgb, var(--ink) 18%, var(--card))" }} />
      </div>
    </div>
    <dl>
      <dt>{worked} at {dollars(RATE_CENTS)}</dt><dd>{dollars(gross)}</dd>
      <dt>Tax, 10%</dt><dd>−{dollars(tax)}</dd>
      <dt>Deduction, 5%</dt><dd>−{dollars(deduction)}</dd>
      <dt className="fig-sum">Take-home</dt><dd className="fig-sum">{dollars(net)}</dd>
    </dl>
  </div>;
}

export function OvernightPicture() {
  return <div className="fig">
    <div aria-hidden="true" className="fig-hours">{["6 PM", "9 PM", "12 AM", "3 AM", "6 AM"].map((hour, index) => <span key={hour} style={{ left: `${index * 25}%` }}>{hour}</span>)}</div>
    {/* 10 PM to 4 AM, on a lane that runs from 6 PM to 6 AM. */}
    <div aria-hidden="true" className="fig-lane" style={{ "--cells": 12, height: 64 } as CSSProperties}><span className="fig-shift" style={{ "--job": "var(--cafe)", left: "33.33%", width: "50%" } as CSSProperties} /><i className="fig-midnight" /></div>
    <div className="fig-halves"><p><span>Friday</span><b>2h</b></p><p><b>4h</b><span>Saturday</span></p></div>
  </div>;
}
