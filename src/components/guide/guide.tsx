"use client";

import { createContext, useCallback, useContext, useEffect, useEffectEvent, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { CircleHelp, X } from "lucide-react";
import { glidePageTo } from "@/lib/animate-scroll";
import { GUIDES, GUIDE_PARAM, guideAt, guideFrom, nextStep, resumeAfter, stepIndex, type GuideAt, type GuideId, type GuideStep } from "@/lib/page-guides";
import { useDropParams } from "@/lib/use-drop-params";
import { cn } from "@/lib/utils";
import styles from "./guide.module.css";

/*
 * Guides: a few tips on the page itself, one open at a time, each in the page's
 * own flow under the thing it is about, so it never covers anything. The words
 * live beside the fields they are about; the steps are in `src/lib/page-guides.ts`.
 */

type Guide = {
  at: GuideAt | null;
  /** The open tip came with the page, so whoever has scrolled past it meant to. */
  withPage: boolean;
  /** Opens a guide, or a step of it. One already open waits until this one ends (`resumeAfter`). */
  open: (guide: GuideId, step?: GuideStep) => void;
  /** Goes on to the next step, or ends the guide after the last. */
  next: () => void;
  close: () => void;
  /** The step was reached with a button in the tip before it, so the new tip takes the focus that button had. */
  takeFocus: () => boolean;
};

const GuideContext = createContext<Guide | null>(null);

/**
 * Holds the one open tip of a page. `start` opens a guide with the page, for
 * someone's first job or first shift, and `?guide=` in the address opens one
 * from a link (it is taken out again, so the same link works twice).
 */
export function GuideProvider({ start = null, children }: { start?: GuideAt | null; children: ReactNode }) {
  const asked = guideFrom(useSearchParams().get(GUIDE_PARAM));
  const [state, setState] = useState<{ at: GuideAt | null; interrupted: GuideAt | null }>(() => ({ at: asked ? guideAt(asked) : start, interrupted: null }));
  const [seen, setSeen] = useState(asked);
  if (seen !== asked) {
    setSeen(asked);
    if (asked) setState({ at: guideAt(asked), interrupted: null });
  }
  const [first] = useState(state.at);
  const pressed = useRef(false);

  useDropParams(GUIDE_PARAM, asked !== null);

  const open = useCallback((guide: GuideId, step?: GuideStep) => {
    pressed.current = false;
    setState((now) => {
      const { at, interrupted } = now;
      if (step && at?.guide === guide && at.step === step) return now;
      return { at: step ? { guide, step } : guideAt(guide), interrupted: at && at.guide !== guide ? at : interrupted };
    });
  }, []);
  const next = useCallback(() => {
    pressed.current = true;
    setState(({ at, interrupted }) => {
      const to = at && nextStep(at);
      return to ? { at: to, interrupted } : { at: resumeAfter(interrupted), interrupted: null };
    });
  }, []);
  const close = useCallback(() => setState(({ interrupted }) => ({ at: resumeAfter(interrupted), interrupted: null })), []);
  const takeFocus = useCallback(() => { const was = pressed.current; pressed.current = false; return was; }, []);

  const guide = useMemo(() => ({ at: state.at, withPage: state.at === first, open, next, close, takeFocus }), [state.at, first, open, next, close, takeFocus]);
  return <GuideContext value={guide}>{children}</GuideContext>;
}

/** The page's guide, or null on a page without one: the same fields are drawn on both. */
export const useGuide = () => useContext(GuideContext);

/** Whether this step's tip is open. Give the thing it is about `data-guide-on` while it is. */
export function useGuideStep<Id extends GuideId>(guide: Id, step: GuideStep<Id>) {
  const at = useGuide()?.at;
  return at?.guide === guide && at.step === step;
}

/** The nearest thing around a tip that scrolls by itself (a section of the Settings window), else the page. */
function scrollerOf(element: HTMLElement) {
  for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
    if (box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY)) return box;
  }
  return document.documentElement;
}

/** Nothing holds the focus: it falls to the page, or to the Settings window over it. */
const unfocused = () => !document.activeElement || document.activeElement.matches("body, dialog");

/** What a phone keeps at the foot of the screen: the tab bar, and a job's take-home over it. */
const PHONE_FOOT = 168;

type TipProps = {
  title: string;
  text: ReactNode;
  /** Names the button. Without one, the step is passed by doing it. */
  next?: string;
  onNext?: () => void;
  /** The id of the one field the step is about: Next focuses it, Enter in it is Next, and going to it by hand opens the step. */
  field?: string;
  /** What is missing while the field is, instead of going on. */
  need?: string | false;
  points?: "up" | "down" | "none";
  /** The id of what the step is done on, where that is not right beside the tip: both are brought into view. */
  on?: string;
};

/** One step's tip. Draws nothing until the step is open. */
export function GuideTip<Id extends GuideId>({ guide, step, ...tip }: TipProps & { guide: Id; step: GuideStep<Id> }) {
  const page = useGuide(), { field } = tip;
  const open = useGuideStep(guide, step), showing = page?.at?.guide === guide;
  const go = page?.open;
  useEffect(() => {
    const input = showing && !open && field ? document.getElementById(field) : null;
    const follow = () => go?.(guide, step);
    input?.addEventListener("focus", follow);
    return () => input?.removeEventListener("focus", follow);
  }, [showing, open, field, go, guide, step]);
  // Another title is another tip: it comes in again, and forgets what was missing.
  return open ? <Tip key={tip.title} at={{ guide, step }} {...tip} /> : null;
}

function Tip({ at, title, text, next, onNext, field, need, points = "up", on }: TipProps & { at: GuideAt }) {
  const { next: goOn, close, takeFocus, withPage } = useGuide()!;
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [missing, setMissing] = useState(false);
  const steps = GUIDES[at.guide].length, index = stepIndex(at);

  useEffect(() => {
    const tip = box.current!;
    // The pressed button went with its tip.
    if (takeFocus()) ((field && document.getElementById(field)) || tip).focus({ preventScroll: true });
    // Brought into view only when it opened out of view: nothing is moved for nothing.
    let stop = () => {};
    const frame = requestAnimationFrame(() => {
      const scroller = scrollerOf(tip), page = scroller === document.documentElement;
      const top = page ? 0 : scroller.getBoundingClientRect().top, height = page ? window.innerHeight : scroller.clientHeight;
      const foot = page && window.innerWidth < 1024 ? PHONE_FOOT : 20;
      const rect = tip.getBoundingClientRect(), other = on ? document.getElementById(on) : null, beside = other?.getBoundingClientRect();
      if (withPage && rect.top < top) return;
      const first = beside && beside.top < rect.top ? beside : rect, both = beside ? Math.max(rect.bottom, beside.bottom) - first.top : 0;
      if (other && both <= height - foot - 16) {
        if (first.top - top < 16 || first.top + both - top > height - foot) stop = glidePageTo(first === beside ? other : tip, Math.min(90, height - foot - both), scroller);
        return;
      }
      if (rect.top - top >= 90 && rect.bottom - top <= height - foot) return;
      // With the card it belongs to, when there is room for both.
      const card = points === "up" ? tip.closest<HTMLElement>("[data-card]") : null;
      stop = card && card.getBoundingClientRect().height <= height - foot - 40 ? glidePageTo(card, 16, scroller) : glidePageTo(tip, Math.max(24, height - foot - rect.height - 90), scroller);
    });
    return () => { cancelAnimationFrame(frame); stop(); };
  }, [points, field, on, takeFocus, withPage]);

  function go() {
    if (need) {
      setMissing(true);
      if (field) document.getElementById(field)?.focus({ preventScroll: true });
      return;
    }
    onNext?.();
    leave(goOn);
  }
  /** The tip goes away with its buttons, so the way to open it again gets the focus. */
  function leave(how: () => void) {
    how();
    requestAnimationFrame(() => { if (unfocused()) document.querySelector<HTMLElement>(`[data-guide-button="${at.guide}"]`)?.focus({ preventScroll: true }); });
  }
  const onEnter = useEffectEvent((event: KeyboardEvent) => { if (event.key === "Enter" && next) { event.preventDefault(); go(); } });
  useEffect(() => {
    const input = field ? document.getElementById(field) : null;
    input?.addEventListener("keydown", onEnter);
    return () => input?.removeEventListener("keydown", onEnter);
  }, [field]);

  return <div ref={box} role="note" tabIndex={-1} aria-labelledby={`${id}-title`} aria-describedby={`${id}-text`} className={styles.tip} data-points={points}>
    <div className={styles.head}>
      <p id={`${id}-title`} className={styles.title}>{title}</p>
      <button type="button" className={styles.close} aria-label="Hide tips" title="Hide tips" onClick={() => leave(close)}><X className="size-4" aria-hidden="true" /></button>
    </div>
    <p id={`${id}-text`} className={styles.text} role={missing ? "alert" : undefined}>{missing && need ? <span className={styles.need}>{need}</span> : text}</p>
    <div className={styles.foot}>
      <span className={styles.dots} role="img" aria-label={`Tip ${index + 1} of ${steps}`}>{Array.from({ length: steps }, (_, dot) => <i key={dot} data-on={dot <= index || undefined} />)}</span>
      {next && <button type="button" className={styles.next} onClick={go}>{next}</button>}
    </div>
  </div>;
}

/**
 * Opens or hides a guide, and is always there. `fresh` is for what someone has
 * not set up yet: it stands out until they have, and is quiet afterwards.
 */
export function GuideButton({ guide, fresh = false, inline = false }: { guide: GuideId; fresh?: boolean; /** Within a sentence, as a link. */ inline?: boolean }) {
  const page = useGuide();
  if (!page) return null;
  const open = page.at?.guide === guide;
  return <button type="button" data-guide-button={guide} aria-expanded={open} onClick={() => (open ? page.close() : page.open(guide))}
    className={cn(inline ? styles.inline : styles.button, fresh && !open && styles.fresh)}>
    {!inline && <CircleHelp aria-hidden="true" className="size-4" />}{open ? "Hide tips" : "Show me how"}
  </button>;
}

/** Marks a card that can wait, while a guide is showing the few things that can't. `children` stand there the rest of the time. */
export function CanWait({ guide, children = null }: { guide: GuideId; children?: ReactNode }) {
  return useGuide()?.at?.guide === guide ? <span className={styles.optional}>Optional</span> : children;
}
