"use client";

import { useId, type CSSProperties } from "react";
import { Check, Plus } from "lucide-react";
import { textOn } from "@/components/calendar/item-style";
import { JOB_COLORS, JOB_COLOR_NAMES } from "@/components/jobs/job-colors";
import { OwnForm } from "@/components/ui/own-form";
import { cn } from "@/lib/utils";

/** The chosen swatch's ring: its own colour, pulled toward the text colour so a pale custom colour still shows a ring. */
const ringFor = (color: string) => `color-mix(in srgb, ${color} 72%, var(--foreground))`;

/**
 * The job's color: a native radio group of circles (arrows move the choice, one
 * tab stop), each ringed in its own color when chosen. The last circle opens
 * the native color well; it shows the custom color once one is picked, and the
 * conic wheel until then. `picked` is false while a color is still being
 * dragged around in that well.
 */
export function ColorSwatches({ value: color, onChange, labelledBy, describedBy, className, alone = false }: { value: string; onChange: (color: string, picked: boolean) => void; labelledBy: string; describedBy?: string; className?: string; /** Not inside a form: it saves by itself. */ alone?: boolean }) {
  const radioName = `${useId()}-swatch`;
  const custom = !JOB_COLORS.some((swatch) => swatch.toLowerCase() === color.toLowerCase());
  const swatchClass = "relative grid size-11 cursor-pointer place-items-center rounded-full sm:size-9";
  const dotClass = "grid size-7 place-items-center rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)] transition-[transform,box-shadow] duration-150 sm:size-6";
  const ringClass = "ring-2 ring-offset-2 ring-offset-[var(--card)]";
  const focusClass = "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-[var(--primary)]";

  return <OwnForm needed={alone}><div className={cn("flex flex-wrap items-center gap-0.5", className)} role="radiogroup" aria-labelledby={labelledBy} aria-describedby={describedBy}>
    {JOB_COLORS.map((swatch) => {
      const selected = swatch.toLowerCase() === color.toLowerCase();
      const name = JOB_COLOR_NAMES[swatch] ?? swatch;
      return <label key={swatch} title={name} className={cn(swatchClass, focusClass, "group")}>
        <input type="radio" name={radioName} value={swatch} checked={selected} onChange={() => onChange(swatch, true)} aria-label={name} className="sr-only" />
        <span aria-hidden="true" className={cn(dotClass, selected ? ringClass : "group-hover:scale-110")} style={{ background: swatch, ...(selected ? { "--tw-ring-color": ringFor(swatch) } : {}) } as CSSProperties}>
          {selected && <Check className="size-3.5" style={{ color: textOn(swatch) }} strokeWidth={3} />}
        </span>
      </label>;
    })}
    <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-[var(--border)]" />
    <label title={custom ? `Custom color ${color}` : "Pick a custom color"} className={cn(swatchClass, focusClass, "group")}>
      <input type="color" value={color} onChange={(event) => onChange(event.target.value, false)} aria-label="Custom color" className="absolute inset-0 size-full cursor-pointer opacity-0" />
      <span aria-hidden="true" className={cn(dotClass, "pointer-events-none", custom ? ringClass : "group-hover:scale-110")} style={custom ? { background: color, "--tw-ring-color": ringFor(color) } as CSSProperties : { background: "conic-gradient(from 90deg, #f04438, #f79009, #facc15, #12b76a, #0ea5e9, #6d5ce7, #ec4899, #f04438)" }}>
        {custom ? <Check className="size-3.5" style={{ color: textOn(color) }} strokeWidth={3} /> : <Plus className="size-3.5 text-white drop-shadow-[0_0_1.5px_rgb(0_0_0/0.6)]" strokeWidth={3} />}
      </span>
    </label>
  </div></OwnForm>;
}
