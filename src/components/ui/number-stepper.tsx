"use client";

import { useState, type KeyboardEvent } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/** What the box stands for when a button is pressed: digits only, so "20 h" still steps from 20. */
function readNumber(value: string) {
  const found = /\d+(?:\.\d+)?|\.\d+/.exec(value);
  return found ? Number(found[0]) : null;
}

/**
 * A number with a button either side, for hours and days. The box takes typing
 * too and never strips what was typed: "2o" has to reach the check that refuses
 * it. Stepping below `min` empties it, which means "none" for every value kept
 * this way, and stepping up from empty goes to `start`.
 */
export function NumberStepper({ id, name, value, onChange, unit, what, blank, min, max, start = min, className, ...aria }: {
  id: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  /** After the number: "hours". */
  unit: string;
  /** For the buttons' names: "weekly limit". */
  what: string;
  /** What an empty box says: "No limit". */
  blank: string;
  min: number;
  max: number;
  start?: number;
  className?: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}) {
  // Said only after a button press: typing is read out by the box itself.
  const [spoken, setSpoken] = useState("");
  const current = readNumber(value);

  function step(by: 1 | -1) {
    let next: string;
    if (current === null) next = by > 0 ? String(start) : "";
    else {
      const moved = Number((current + by).toFixed(2));
      next = moved < min ? "" : String(Math.min(max, moved));
    }
    onChange(next);
    setSpoken(next ? `${next} ${unit}` : blank);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    step(event.key === "ArrowUp" ? 1 : -1);
  }

  const button = "grid place-items-center text-[var(--muted-foreground)] outline-none transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--primary)] disabled:pointer-events-none disabled:opacity-35";
  return <div className={cn("number-stepper grid h-13 grid-cols-[3rem_minmax(0,1fr)_3rem] overflow-clip rounded-xl border bg-[var(--card)]", aria["aria-invalid"] && "border-[var(--danger)]", className)}>
    <button type="button" className={button} aria-label={`Lower ${what}`} disabled={current === null} onClick={() => step(-1)}><Minus className="size-4" aria-hidden="true" /></button>
    <label htmlFor={id} className="flex min-w-0 cursor-text items-baseline justify-center gap-1.5 self-center">
      {/* The hidden copy sets the width, so the unit stays beside the number. */}
      <span className={cn("relative inline-grid min-w-6 font-display font-semibold tracking-tight", value ? "text-2xl" : "text-lg")}>
        <span aria-hidden="true" className="invisible whitespace-pre">{value || blank}</span>
        <input id={id} name={name} value={value} placeholder={blank} inputMode="decimal" autoComplete="off" maxLength={8} onChange={(event) => onChange(event.target.value)} onKeyDown={onKeyDown} className="absolute inset-0 w-full bg-transparent p-0 text-center outline-none placeholder:text-[var(--muted-foreground)] placeholder:opacity-100" {...aria} />
      </span>
      {value && <span aria-hidden="true" className="text-sm text-[var(--muted-foreground)]">{unit}</span>}
    </label>
    <button type="button" className={button} aria-label={`Raise ${what}`} disabled={current !== null && current >= max} onClick={() => step(1)}><Plus className="size-4" aria-hidden="true" /></button>
    <span role="status" className="sr-only">{spoken}</span>
  </div>;
}
