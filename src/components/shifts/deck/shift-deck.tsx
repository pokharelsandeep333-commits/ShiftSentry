"use client";

import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { useDisplay } from "@/components/display-provider";
import { DeckBar } from "@/components/shifts/deck/deck-bar";
import { DeckActionsContext, DeckCard, DeckDataContext, DeckOpenContext, type DeckActions, type DeckData, type DeckJob } from "@/components/shifts/deck/deck-cards";
import { DeckMotion, type Shown } from "@/components/shifts/deck/deck-motion";
import { DeckRail } from "@/components/shifts/deck/deck-rail";
import { SyncIssuesNotice } from "@/components/shifts/deck/sync-issues";
import { useToast } from "@/components/ui/toast-provider";
import type { SyncIssue } from "@/lib/google-sync-plan";
import { createLocalPreference } from "@/lib/local-preference";
import { deckKeys, isAhead, monthOf, nearestKey, presentKey, zoomKey, type DeckClock, type DeckShift } from "@/lib/shift-deck";
import { isFiltered, shiftLogHref, LOG_VIEWS, type LogPlace, type LogView, type ShiftFilters } from "@/lib/shift-log";
import { weekStartOfNote, type WeekNote } from "@/lib/week-notes";
import styles from "./shift-deck.module.css";

/**
 * Whether the weeks were left as a deck or as the closed list. It is kept under
 * the key that held which weeks were left open, for the same purpose; what an
 * older version wrote there is not this shape, and the deck starts open.
 */
const deckOpen = createLocalPreference<{ deck: boolean }>("shiftsentry:shift-weeks-open", { deck: true }, (value) => {
  const deck = (value as { deck?: unknown } | null)?.deck;
  return typeof deck === "boolean" ? { deck } : null;
});

/**
 * Where the log was left, and on which step of the browser's history: its Back
 * and Forward then find it as it was. Only while the tab is open, so nothing is
 * stored. A browser too old to name its steps opens the log on this week.
 */
let left: { step: string; place: LogPlace } | null = null;
const historyStep = () => (window as { navigation?: { currentEntry: { key: string } | null } }).navigation?.currentEntry?.key;

export type ShiftDeckProps = {
  shifts: DeckShift[];
  jobs: DeckJob[];
  notes: WeekNote[] | null;
  clock: DeckClock;
  timeZone: string;
  filters: ShiftFilters;
  place: LogPlace;
  issues: SyncIssue[];
  /** Shifts from before the log's first week. */
  olderCount: number;
};

export function ShiftDeck({ shifts, jobs, notes, clock, timeZone, filters: asked, place, issues, olderCount }: ShiftDeckProps) {
  const router = useRouter();
  const display = useDisplay();
  const { toast } = useToast();
  const [, startFilter] = useTransition();
  // A pick shows at once: every shift is here already. The address follows, so it survives a refresh and a save.
  const [filters, setFilters] = useState(asked);
  const [answered, setAnswered] = useState(asked);
  if (answered.show !== asked.show || answered.job !== asked.job) { setAnswered(asked); setFilters(asked); }

  const hydrating = useSyncExternalStore(() => () => {}, () => false, () => true);
  const [loaded] = useState(hydrating);
  const [start] = useState<LogPlace>(() => {
    return typeof window !== "undefined" && !loaded && left && left.step === historyStep() ? left.place : place;
  });
  const [view, setView] = useState<LogView>(start.view);
  const [openWeek, setOpenWeek] = useState(start.open);
  const deck = useSyncExternalStore(deckOpen.subscribe, deckOpen.read, deckOpen.serverSnapshot).deck;

  const filtered = isFiltered(filters);
  const noteWeeks = useMemo(() => [...new Set((notes ?? []).map((note) => weekStartOfNote(note, clock.weekStartsOn)))], [notes, clock.weekStartsOn]);
  const data = useMemo<DeckData>(() => ({
    shifts: filtered ? shifts.filter((shift) => (!filters.job || shift.jobId === filters.job) && (filters.show === "all" || (filters.show === "upcoming") === isAhead(shift, clock.now))) : shifts,
    jobs: new Map(jobs.map((job) => [job.id, job])),
    notes, noteWeeks, clock, timeZone, filters, filtered,
    canAdd: jobs.some((job) => !job.archived),
  }), [shifts, jobs, notes, noteWeeks, clock, timeZone, filters, filtered]);
  const keysFor = useCallback((of: LogView) => deckKeys(of, data.shifts, clock, noteWeeks, filtered), [data.shifts, clock, noteWeeks, filtered]);
  const keys = useMemo(() => keysFor(view), [keysFor, view]);

  const [motion] = useState(() => {
    const made = new DeckMotion();
    made.open = deck;
    made.deal(keys, nearestKey(keys, start.at || presentKey(start.view, clock)), start.view === "week");
    return made;
  });
  const last = useRef<Partial<Record<LogView, string>>>({});

  const stage = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const track = document.getElementById("main-content")!.parentElement!;
    const detach = motion.attach(stage.current!, track);
    document.documentElement.dataset.deck = "";
    motion.placed();
    return () => { delete document.documentElement.dataset.deck; detach(); };
  }, [motion]);
  // The router puts a new page at its top once it is in: the deck then puts the scroll where its card is.
  useEffect(() => motion.lay(), [motion]);
  useEffect(() => {
    if (motion.open !== deck) motion.fold(deck, true);
  }, [motion, deck]);

  // Left for another page: remembers the place, for Back.
  const now = useRef({ view, openWeek });
  useEffect(() => { now.current = { view, openWeek }; }, [view, openWeek]);
  useEffect(() => {
    const step = historyStep();
    if (!step) return;
    const note = () => {
      left = { step, place: { view: now.current.view, at: motion.nearKey(), open: now.current.openWeek } };
    };
    note();
    return motion.subscribe(note);
  }, [motion, view, openWeek]);

  const draftOpen = useCallback(() => {
    const draft = stage.current?.querySelector<HTMLTextAreaElement>("textarea");
    if (!draft || draft.value === draft.dataset.saved) return false;
    toast("Save or cancel your note first");
    motion.show(draft);
    return true;
  }, [motion, toast]);

  const goTo = useCallback((to: LogView, key?: string, week = "") => {
    const from = now.current.view;
    if (to === from || draftOpen()) return;
    const at = motion.nearKey(), here: LogPlace = { view: from, at, open: now.current.openWeek };
    const target = keysFor(to);
    if (!at || !target.length) { flushSync(() => { setView(to); setOpenWeek(""); }); return; }
    const wanted = key ?? zoomKey(to, here, last.current, clock);
    last.current = { ...last.current, [from]: at };
    if (from === "week" && monthOf(last.current.month ?? "") !== zoomKey("month", here, {}, clock)) delete last.current.month;
    const out = LOG_VIEWS.indexOf(to) > LOG_VIEWS.indexOf(from), index = nearestKey(target, wanted);
    const month = to === "year" ? (from === "week" ? zoomKey("month", here, {}, clock) : at) : target[index];
    // The spot in the wider view that is the narrower one: the month's box, or the week's row.
    const part = (scene: HTMLElement) => {
      const front = scene.querySelector<HTMLElement>("[data-front]");
      if ((out ? to : from) === "year") return front?.querySelector<HTMLElement>(`[data-month="${out ? month : to === "month" ? target[index] : ""}"]`) ?? null;
      return front?.querySelector<HTMLElement>(`[data-week="${out ? at : target[index]}"] button`) ?? null;
    };
    motion.zoom(out, to === "year" || from === "year", part, () => {
      if (to === "week") { motion.unfold(); deckOpen.write({ deck: true }); }
      motion.deal(target, index, to === "week");
      flushSync(() => { setView(to); setOpenWeek(to === "month" ? week : ""); });
    });
  }, [motion, keysFor, clock, draftOpen]);

  const actions = useMemo<DeckActions>(() => ({
    pick: (key) => motion.jump(motion.keys.indexOf(key)),
    fold(key) {
      const opens = !motion.open;
      if (opens) motion.jump(motion.keys.indexOf(key));
      motion.fold(opens);
      deckOpen.write({ deck: opens });
    },
    toggle(week, button) {
      const section = button.closest("section")!, card = section.parentElement!, was = card.querySelector<HTMLElement>("section[data-open]");
      const opens = was !== section, gone = was?.querySelector<HTMLElement>("[data-week-body]")?.offsetHeight ?? 0;
      const above = Boolean(was && opens && was.offsetTop < section.offsetTop);
      flushSync(() => setOpenWeek(opens ? week : ""));
      motion.grow(section, opens, gone, above);
    },
    hop(month, week) {
      const index = motion.keys.indexOf(month);
      if (index < 0) return;
      flushSync(() => setOpenWeek(week));
      motion.jump(index);
      // Once the other month is in front, its half of the week comes into view.
      window.setTimeout(() => {
        const row = stage.current?.querySelector<HTMLElement>(`[data-front] [data-week="${week}"] button`);
        if (row) motion.show(row);
      }, 420);
    },
    dive: (month) => goTo("month", month),
    still: () => motion.still,
  }), [motion, goTo]);

  const filter = useCallback((next: ShiftFilters) => {
    if (draftOpen()) return false;
    setFilters(next);
    startFilter(() => router.replace(shiftLogHref(next), { scroll: false }));
    return true;
  }, [router, draftOpen]);

  // The arrow keys turn one card at a time, Page Up and Page Down four.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const by = { ArrowDown: 1, ArrowUp: -1, PageDown: 4, PageUp: -4 }[event.key];
      if (!by || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || !motion.keys.length) return;
      const on = event.target instanceof Element ? event.target : null;
      if (on?.closest("input, textarea, select, dialog, [role=menu], [role=listbox], [aria-expanded=true][aria-haspopup]") || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      motion.turn(by);
    };
    // Shifts pressed again in the menu: back to this week, and the router's scroll to the top is taken back.
    const onPress = (event: MouseEvent) => {
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || !(event.target instanceof Element) || !event.target.closest("a[href='/shifts']")) return;
      motion.hold();
      if (now.current.view === "week") motion.jump(nearestKey(motion.keys, clock.week)); else goTo("week", clock.week);
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("click", onPress, true);
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("click", onPress, true); };
  }, [motion, goTo, clock.week]);

  const opened = useMemo(() => ({ deck, week: openWeek }), [deck, openWeek]);
  return <DeckDataContext value={data}><DeckActionsContext value={actions}><DeckOpenContext value={opened}>
    <DeckBar motion={motion} view={view} openWeek={openWeek} onView={goTo} onFilter={filter} />
    <SyncIssuesNotice issues={issues} timeZone={timeZone} />
    <div ref={stage} className={styles.stage} style={{ "--cards": keys.length - 1 } as CSSProperties} data-still={hydrating ? "" : undefined} data-long-dates={display.date_format === "named" ? undefined : ""}>
      {keys.length
        ? <Scene key={view} motion={motion} view={view} keys={keys} filters={filters} />
        : <div className={styles.none}><p>No shifts match these filters.</p><button type="button" className={styles.textButton} onClick={() => filter({ show: "all", job: "" })}>Clear filters</button></div>}
      {keys.length > 1 && <DeckRail motion={motion} view={view} keys={keys} />}
      {olderCount > 0 && <OlderNote motion={motion} keys={keys} count={olderCount} />}
    </div>
  </DeckOpenContext></DeckActionsContext></DeckDataContext>;
}

/** The cards of one view, only the few around the front one. */
const Scene = memo(function Scene({ motion, view, keys, filters }: { motion: DeckMotion; view: LogView; keys: string[]; filters: ShiftFilters }) {
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Shown>(() => motion.shown);
  const [first] = useState(() => motion.index);
  const [opening, setOpening] = useState(() => motion.opening);

  // The stylesheet deals the first cards, from the first paint on: it runs beside this script, not in it.
  useEffect(() => {
    if (!opening) return;
    const timer = window.setTimeout(() => { motion.opening = false; setOpening(false); }, 700);
    return () => window.clearTimeout(timer);
  }, [motion, opening]);

  useLayoutEffect(() => {
    return motion.enter(box.current!, (next, when) => {
      if (when === "now") flushSync(() => setShown(next));
      else if (when === "next") setShown(next);
      else startTransition(() => setShown(next));
    });
  }, [motion]);
  const dealt = useRef(filters);
  useLayoutEffect(() => {
    if (motion.keys !== keys) motion.redeal(keys, nearestKey(keys, motion.nearKey()));
    if (dealt.current === filters) return;
    dealt.current = filters;
    motion.swap();
  }, [motion, keys, filters]);
  useLayoutEffect(() => { motion.placed(shown); motion.prepare(); });

  return <div ref={box} className={styles.scene} data-opening={opening || undefined}>
    {keys.map((key, index) => {
      const level = shown.get(key);
      return level === undefined ? null : <DeckCard key={key} motion={motion} view={view} id={key} level={level} place={index - first} />;
    })}
  </div>;
});

/** Past the last card: what is older than the log goes back. */
function OlderNote({ motion, keys, count }: { motion: DeckMotion; keys: string[]; count: number }) {
  const near = useSyncExternalStore(motion.subscribe, motion.near, motion.near);
  if (near < keys.length - 1) return null;
  return <p className={styles.older}><span><span>This page goes back 5 years. </span>{count === 1 ? "1 older shift is" : `${count.toLocaleString("en-US")} older shifts are`} in <a href="/account#export">your data download</a>.</span></p>;
}
