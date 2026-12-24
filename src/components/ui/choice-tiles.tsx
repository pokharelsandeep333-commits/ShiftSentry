"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A choice between a few things, all in view: native radios drawn as tiles, so
 * arrows move the choice and the group is one tab stop. The caller's
 * `className` lays out the grid. The chosen tile takes the accent.
 */
export function ChoiceTiles<Value extends string>({ name, value, options, onChange, labelledBy, describedBy, className, tileClassName }: {
  name: string;
  value: Value;
  options: readonly { value: Value; label: ReactNode; /** When the label is short: "Su". */ name?: string }[];
  onChange: (value: Value) => void;
  labelledBy: string;
  describedBy?: string;
  className?: string;
  tileClassName?: string;
}) {
  return <div role="radiogroup" aria-labelledby={labelledBy} aria-describedby={describedBy} className={cn("grid gap-1.5", className)}>
    {options.map((option) => <label key={option.value} className={cn("choice-tile press", tileClassName)}>
      <input type="radio" name={name} value={option.value} checked={option.value === value} onChange={() => onChange(option.value)} aria-label={option.name} className="sr-only" />
      <span className="min-w-0 wrap-anywhere">{option.label}</span>
    </label>)}
  </div>;
}
