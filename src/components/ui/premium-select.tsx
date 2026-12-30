"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { clampToViewport } from "@/components/ui/popover-position";
import { useDismissable } from "@/components/ui/use-dismissable";

/** `search`: other words this option is found by, never shown. `short`: what the closed control says instead of `label`. */
export type SelectOption = { value: string; label: string; search?: string; short?: string; /** A job's color, as a dot before its name in the list. */ color?: string };

type PremiumSelectProps = {
  name: string;
  defaultValue: string;
  options: SelectOption[];
  labelledBy: string;
  required?: boolean;
  className?: string;
  /** Optional: mirror the selection into React state. */
  onValueChange?: (value: string) => void;
  /** Marks the trigger invalid, for a server message under the field. */
  invalid?: boolean;
  /** Ids of the hint and message that describe the field. */
  describedBy?: string;
  /** For a long list: a search box above the options, which also gives phones a way to type. Its placeholder. */
  searchLabel?: string;
  /**
   * Drawn as the last button of a segmented switch, with no arrow: a mouse
   * opens the list by resting on it, a press takes the choice it names and
   * opens the list too. The keyboard contract is the same. `pressed` is
   * whether the switch is on it.
   */
  segment?: { pressed: boolean };
  /**
   * Drawn as a quiet button in a page's own bar, with this mark before the
   * words. The list is as wide as its words and ends where the button does.
   */
  mark?: React.ReactNode;
};

/** How long consecutive keystrokes keep building one typeahead query. */
const TYPEAHEAD_RESET_MS = 500;
/** Panel height caps: a plain list, and one with a search box or in a switch. */
const PANEL_MAX_HEIGHT = 256;
const TALL_PANEL_MAX_HEIGHT = 320;
/** Kept free between the panel and its trigger, and the panel and the window's edge. */
const PANEL_MARGIN = 16;
/** A segment under a mouse: a pass across it opens nothing, and the way to the list may leave it for a moment. */
const HOVER_OPEN_MS = 90;
const HOVER_CLOSE_MS = 260;

const placeAtEnd = (panel: HTMLDivElement | null) => clampToViewport(panel, "right");

const plainWords = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}+-]+/gu, " ").trim();

/** The options that hold every word typed, those where each one starts a word first. */
export function searchOptions<Option extends SelectOption>(options: Option[], query: string): Option[] {
  const words = plainWords(query).split(" ").filter(Boolean);
  if (words.length === 0) return options;
  const starting: Option[] = [], holding: Option[] = [];
  for (const option of options) {
    const text = ` ${plainWords(`${option.label} ${option.search ?? ""}`)}`;
    if (!words.every((word) => text.includes(word))) continue;
    (words.every((word) => text.includes(` ${word}`)) ? starting : holding).push(option);
  }
  return [...starting, ...holding];
}

/**
 * An ARIA listbox rather than Radix Select, and deliberately so.
 *
 * Radix Select mounts a portal, starts a floating-ui `autoUpdate`, locks body
 * scroll through react-remove-scroll, aria-hides every sibling and installs
 * focus guards -- on every open. Measured on `/shifts/new` in a production
 * build, opening this three-option select cost a 162ms worst frame and 1531ms
 * of stalled frames over eight open/close cycles, while the in-house calendar
 * popover next to it -- 42 day buttons, roughly fifteen times the DOM -- cost
 * 39ms and 327ms in the same run.
 *
 * This keeps the same props, look, and keyboard contract (arrows, Home/End,
 * typeahead, Enter/Space, Escape, focus return) without any of that machinery.
 * The value reaches the form through a hidden input, exactly as Radix's own
 * hidden control did.
 */
export function PremiumSelect({ name, defaultValue, options, labelledBy, required = false, className, onValueChange, invalid = false, describedBy, searchLabel, segment, mark }: PremiumSelectProps) {
  const reactId = useId();
  const triggerId = `${reactId}-trigger`;
  const listboxId = `${reactId}-listbox`;
  const optionId = (index: number) => `${reactId}-option-${index}`;

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typeaheadRef = useRef({ query: "", timer: undefined as number | undefined });
  const hoverTimer = useRef<number | undefined>(undefined);

  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dropUp, setDropUp] = useState(false);
  const [maxHeight, setMaxHeight] = useState(PANEL_MAX_HEIGHT);
  const [query, setQuery] = useState("");
  const shown = searchLabel ? searchOptions(options, query) : options;

  const selectedIndex = options.findIndex((option) => option.value === value);
  const selectedLabel = options[selectedIndex]?.short ?? options[selectedIndex]?.label ?? "";

  const dismiss = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useDismissable(open, rootRef, dismiss);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>("[data-active]")?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  useEffect(() => () => { window.clearTimeout(typeaheadRef.current.timer); window.clearTimeout(hoverTimer.current); }, []);

  function hover(event: React.PointerEvent, inside: boolean) {
    if (!segment || event.pointerType === "touch") return;
    window.clearTimeout(hoverTimer.current);
    if (inside === open) return;
    hoverTimer.current = window.setTimeout(inside ? openList : () => setOpen(false), inside ? HOVER_OPEN_MS : HOVER_CLOSE_MS);
  }

  function press(event: React.MouseEvent) {
    window.clearTimeout(hoverTimer.current);
    // A key press (`detail` 0) only opens the list, as it does on any other select.
    if (segment && !segment.pressed && event.detail > 0) {
      onValueChange?.(value);
      if (!open) openList();
      return;
    }
    if (open) dismiss(false);
    else openList();
  }

  function openList() {
    setQuery("");
    setActiveIndex(selectedIndex === -1 ? 0 : selectedIndex);
    // Flip upwards only when below genuinely cannot hold the panel and above can
    // hold more, so the common case stays anchored under the trigger.
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const below = window.innerHeight - rect.bottom;
      const up = below < Math.min(PANEL_MAX_HEIGHT, options.length * 44 + 16) && rect.top > below;
      setDropUp(up);
      // A phone on its side has little room either way: the list scrolls rather than leave the screen.
      const cap = searchLabel || segment ? TALL_PANEL_MAX_HEIGHT : PANEL_MAX_HEIGHT;
      setMaxHeight(up ? Math.min(cap, rect.top - PANEL_MARGIN) : cap);
    }
    setOpen(true);
  }

  function commit(index: number) {
    const option = shown[index];
    if (!option) return;
    setValue(option.value);
    onValueChange?.(option.value);
    // A list opened by hover took no focus, so it has none to hand back.
    dismiss(!segment);
  }

  function moveActive(next: number) {
    setActiveIndex(Math.max(0, Math.min(next, shown.length - 1)));
  }

  function runTypeahead(key: string) {
    const state = typeaheadRef.current;
    window.clearTimeout(state.timer);
    state.query += key.toLowerCase();
    state.timer = window.setTimeout(() => { state.query = ""; }, TYPEAHEAD_RESET_MS);
    // Prefix first, then substring: a long prefixed label such as
    // "Asia/Katmandu" is otherwise unreachable by typing the part a user knows.
    const prefix = options.findIndex((option) => option.label.toLowerCase().startsWith(state.query));
    const match = prefix !== -1 ? prefix : options.findIndex((option) => option.label.toLowerCase().includes(state.query));
    // Nothing like it: no option stays marked, or Enter would pick one nobody asked for.
    setActiveIndex(match);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement | HTMLInputElement>) {
    // In the search box these keys belong to the text.
    const typing = event.currentTarget instanceof HTMLInputElement;
    if (!open) {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      openList();
      return;
    }

    const steps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 };
    if (event.key in steps) {
      event.preventDefault();
      moveActive(activeIndex + steps[event.key]);
      return;
    }
    if (!typing && (event.key === "Home" || event.key === "End")) {
      event.preventDefault();
      moveActive(event.key === "Home" ? 0 : shown.length - 1);
      return;
    }
    // A space inside a word being typed ("new york") is part of it, not a choice.
    if (event.key === "Enter" || (event.key === " " && !typing && !typeaheadRef.current.query)) {
      event.preventDefault();
      commit(activeIndex);
      return;
    }
    if (event.key === "Tab") {
      // The search box goes away with the list: move on from the trigger.
      if (typing) triggerRef.current?.focus();
      setOpen(false);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      dismiss(true);
      return;
    }
    if (!typing && event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      runTypeahead(event.key);
    }
  }

  return <div ref={rootRef} className={cn("relative", segment && "min-w-0")} onPointerEnter={(event) => hover(event, true)} onPointerLeave={(event) => hover(event, false)}>
    <input type="hidden" name={name} value={value} />
    <button
      ref={triggerRef}
      id={triggerId}
      type="button"
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? listboxId : undefined}
      aria-activedescendant={open && !searchLabel && shown[activeIndex] ? optionId(activeIndex) : undefined}
      aria-labelledby={`${labelledBy} ${triggerId}`}
      aria-required={required || undefined}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      className={cn(!segment && !mark && "field-control group flex items-center justify-between gap-3 text-left text-sm font-medium", !selectedLabel && "text-[var(--muted-foreground)]", className)}
      onClick={press}
      onKeyDown={handleKeyDown}
    >
      {mark}
      <span data-label className="truncate">{selectedLabel}</span>
      {mark && <ChevronDown data-chevron aria-hidden="true" className={cn("transition-transform duration-300", open && "rotate-180")} />}
      {!segment && !mark && <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary)]">
        <ChevronDown className={cn("size-4 transition-transform duration-300", open && "rotate-180")} />
      </span>}
    </button>
    {open && <div
      ref={mark ? placeAtEnd : undefined}
      className={cn(
        "absolute z-50 flex flex-col overflow-hidden rounded-[1.15rem] border border-[color-mix(in_srgb,var(--primary)_24%,var(--border))] bg-[var(--card)] text-[var(--foreground)] shadow-2xl shadow-black/20 outline-none",
        "animate-[select-in_220ms_cubic-bezier(0.16,1,0.3,1)]",
        segment ? "right-0 w-52 max-w-[calc(100vw-3rem)]" : mark ? "right-0 w-max min-w-48 max-w-[min(21rem,calc(100vw-1rem))]" : "inset-x-0",
        dropUp ? "bottom-full mb-2" : "top-full mt-2",
      )}
      style={{ maxHeight }}
    >
      {searchLabel && <div className="flex shrink-0 items-center gap-2.5 border-b px-3.5">
        <Search aria-hidden="true" className="size-4 shrink-0 text-[var(--muted-foreground)]" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-activedescendant={shown[activeIndex] ? optionId(activeIndex) : undefined}
          aria-label={searchLabel}
          placeholder={searchLabel}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={query}
          // The list is part of a form that saves on change. What is typed here is not a value of it.
          onChange={(event) => { event.stopPropagation(); setQuery(event.target.value); setActiveIndex(0); }}
          onKeyDown={handleKeyDown}
          className="h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-[var(--muted-foreground)] sm:text-sm"
        />
      </div>}
      <div ref={listRef} id={listboxId} role="listbox" aria-labelledby={labelledBy} className="min-h-0 overflow-y-auto overscroll-contain p-1.5">
      {shown.length === 0 && <p role="status" className="px-3 py-2.5 text-sm text-[var(--muted-foreground)]">Nothing found. Try a large city near you.</p>}
      {shown.map((option, index) => {
        const isSelected = option.value === value;
        const isActive = index === activeIndex;
        return <div
          key={option.value}
          id={optionId(index)}
          role="option"
          aria-selected={isSelected}
          data-active={isActive ? "" : undefined}
          className={cn(
            "relative flex cursor-pointer select-none items-center rounded-xl py-2.5 pl-3 pr-9 text-sm font-medium transition-colors",
            isActive && "bg-[var(--primary-soft)] text-[var(--primary-ink)]",
            isSelected && !isActive && "bg-[var(--primary-soft)]",
          )}
          onPointerEnter={() => setActiveIndex(index)}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => commit(index)}
        >
          {option.color && <span aria-hidden="true" className="mr-2.5 size-2.5 shrink-0 rounded-full" style={{ background: option.color }} />}
          <span className="min-w-0 wrap-anywhere">{option.label}</span>
          {isSelected && <span className="absolute right-3 inline-flex items-center text-[var(--primary)]"><Check className="size-4" strokeWidth={2.5} /></span>}
        </div>;
      })}
      </div>
    </div>}
  </div>;
}
