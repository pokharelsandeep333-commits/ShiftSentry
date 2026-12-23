"use client";

import { useDisplay } from "@/components/display-provider";
import { useCallback, useRef, useState } from "react";
import { ChevronDown, Clock3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDismissable } from "@/components/ui/use-dismissable";
import { usePopoverPlacement } from "@/components/ui/popover-position";
import { TimeWheel } from "@/components/shifts/time-wheel";
import { formatTimeOfDay, parseTimeOfDay } from "@/components/shifts/time-parsing";

type TimeFieldProps = {
  id: string;
  value: string;
  /** What is typed and not taken yet. The form holds it, so Save can read it too. */
  draft: string | undefined;
  onDraft: (text: string) => void;
  /** Focus left the field, or Enter: take what was typed. */
  onCommit: () => void;
  /** A time picked on the wheel. */
  onChange: (time: string) => void;
  /** Where the wheel starts when the field is still empty. */
  fallback: string;
  ariaLabel: string;
  describedBy?: string;
  invalid?: boolean;
};

export function TimeField({ id, value, draft, onDraft, onCommit, onChange, fallback, ariaLabel, describedBy, invalid }: TimeFieldProps) {
  const { is24 } = useDisplay();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);

  const display = draft ?? (is24 ? value : formatTimeOfDay(value));
  // A half-typed time still steers the wheel, so the two halves of the field
  // never disagree about what is selected.
  const wheelValue = (draft === undefined ? null : parseTimeOfDay(draft)) ?? value ?? "";

  const dismiss = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) inputRef.current?.focus();
  }, []);

  useDismissable(open, rootRef, dismiss);
  // Floats over the form like the calendar does (same placement), instead of
  // opening in the flow and pushing the fields below it down the page.
  // Left-aligned to the time field, so with the calendar open beside it (the
  // date field's panel opens rightward from the date column) the two sit side
  // by side rather than overlapping. clampToViewport pulls it back in at a
  // narrow width.
  const attachPanel = usePopoverPlacement(open);

  // Commit when focus leaves the whole field, not just the input: tabbing from
  // the input lands on the picker button first, and a typed time must not be
  // left on screen while the form still holds the old one. It happens within
  // the blur itself, because a tap elsewhere blurs and clicks in one go.
  // Switching tabs or apps blurs too, but leaves the input the active element.
  return <div ref={rootRef} data-picker="" className="shift-time-field" onBlur={(event) => {
    if (event.currentTarget.contains(event.relatedTarget) || event.currentTarget.contains(document.activeElement)) return;
    onCommit();
  }}>
    <div className="shift-time-control relative">
      <Clock3 size={15} aria-hidden="true" />
      <input
        ref={inputRef}
        id={id}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        value={display}
        placeholder="Set time"
        autoComplete="off"
        inputMode="text"
        className="field-control pr-11 text-sm placeholder:font-normal placeholder:text-[var(--muted-foreground)]"
        onChange={(event) => onDraft(event.target.value)}
        onFocus={(event) => event.currentTarget.select()}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            setOpen(true);
            return;
          }
          if (event.key !== "Enter") return;
          event.preventDefault();
          onCommit();
        }}
      />
      <button
        type="button"
        aria-label={`${open ? "Hide" : "Show"} the ${ariaLabel.toLowerCase()} picker`}
        aria-expanded={open}
        className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg before:absolute before:-inset-1 before:content-[''] text-[var(--muted-foreground)] transition-colors hover:bg-[var(--primary-soft)] hover:text-[var(--primary-ink)]"
        onPointerDown={(event) => {
          event.preventDefault();
          onCommit();
          setOpen((current) => !current);
        }}
      >
        <ChevronDown className={cn("size-4 transition-transform duration-200", open && "rotate-180")} />
      </button>
    </div>
    {/* The calendar's panel exactly (DateField): width, white card, border, corners, padding, shadow. The extra 1px at the foot makes it the calendar's height to the pixel. */}
    {open && <div ref={attachPanel} className="absolute left-0 z-50 w-[min(21rem,calc(100vw-2rem))] rounded-2xl border border-[color-mix(in_srgb,var(--primary)_24%,var(--border))] bg-[var(--card)] p-3 pb-[13px] shadow-2xl shadow-black/20 sm:w-72">
      <TimeWheel value={wheelValue || fallback} onChange={onChange} label={ariaLabel} />
    </div>}
  </div>;
}
