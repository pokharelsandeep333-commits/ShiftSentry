"use client";

import { memo, useContext, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { BriefcaseBusiness, ChevronLeft, ChevronRight, ListFilter, Plus, Undo2 } from "lucide-react";
import { useDisplay } from "@/components/display-provider";
import { DeckDataContext } from "@/components/shifts/deck/deck-cards";
import type { DeckMotion } from "@/components/shifts/deck/deck-motion";
import { PremiumSelect } from "@/components/ui/premium-select";
import { withReturn } from "@/lib/return-path";
import { deckName, presentKey } from "@/lib/shift-deck";
import { LOG_VIEWS, shiftLogHref, weekLabel, type LogView, type ShiftFilters, type ShiftShow } from "@/lib/shift-log";
import styles from "./shift-deck.module.css";

const VIEWS: Record<LogView, { label: string; now: string; picture: ReactNode }> = {
  week: { label: "Week", now: "This week", picture: <><rect x="1.75" y="3.75" width="12.5" height="8.5" rx="2.25" /><path d="M4.75 8h6.5" /></> },
  month: { label: "Month", now: "This month", picture: <><path d="M4.5 2.25h7M3 5h10" /><rect x="1.75" y="7.75" width="12.5" height="6" rx="2" /></> },
  year: { label: "Year", now: "This year", picture: <><rect x="1.75" y="1.75" width="5" height="5" rx="1.5" /><rect x="9.25" y="1.75" width="5" height="5" rx="1.5" /><rect x="1.75" y="9.25" width="5" height="5" rx="1.5" /><rect x="9.25" y="9.25" width="5" height="5" rx="1.5" /></> },
};
const SHOWS = [{ value: "all", label: "All shifts" }, { value: "upcoming", label: "Upcoming" }, { value: "worked", label: "Worked" }];

/** What the deck stands on, which turns over with it in the direction it is going. */
function TurningLabel({ motion, name, id }: { motion: DeckMotion; name: string; id: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const last = useRef({ id, name, at: 0 });
  useLayoutEffect(() => {
    const before = last.current;
    if (before.id === id) { before.name = name; return; }
    const now = performance.now(), quick = now - before.at < 90, way = motion.direction;
    last.current = { id, name, at: now };
    if (quick || !box.current) return;
    const gone = document.createElement("span");
    gone.textContent = before.name;
    gone.ariaHidden = "true";
    box.current.append(gone);
    gone.animate({ transform: ["none", `translateY(${-60 * way}%)`], opacity: [1, 0] }, { duration: 150, easing: "ease-out", fill: "forwards" }).finished.then(() => gone.remove(), () => gone.remove());
    box.current.firstElementChild!.animate({ transform: [`translateY(${60 * way}%)`, "none"], opacity: [0, 1] }, { duration: 260, easing: "cubic-bezier(.16,1,.3,1)" });
    return () => gone.remove();
  }, [motion, id, name]);
  return <span ref={box} className={styles.label} aria-live="polite"><span>{name}</span></span>;
}

/** What is shown. On its own, because the rest of the bar changes with every card that turns. */
const Filters = memo(function Filters({ onFilter }: { onFilter: (filters: ShiftFilters) => boolean }) {
  const { jobs, filters } = useContext(DeckDataContext)!;
  const active = [...jobs.values()].filter((job) => !job.archived);
  const picked = jobs.get(filters.job);
  const options = [{ value: "", label: "All jobs" }, ...(picked?.archived ? [...active, picked] : active).map((job) => ({ value: job.id, label: job.name, color: job.color }))];
  return <div className={styles.filters}>
    <span id="deck-show" className="sr-only">Which shifts</span>
    <PremiumSelect key={`show-${filters.show}`} name="show" defaultValue={filters.show} options={SHOWS} labelledBy="deck-show" className={filters.show === "all" ? styles.filter : `${styles.filter} ${styles.picked}`} mark={<ListFilter data-mark="" aria-hidden="true" />} onValueChange={(show) => onFilter({ ...filters, show: show as ShiftShow })} />
    {options.length > 2 && <>
      <span id="deck-job" className="sr-only">Job</span>
      <PremiumSelect key={`job-${filters.job}`} name="job" defaultValue={filters.job} options={options} labelledBy="deck-job" className={filters.job ? `${styles.filter} ${styles.picked}` : styles.filter} onValueChange={(job) => onFilter({ ...filters, job })}
        mark={<><BriefcaseBusiness data-mark="" aria-hidden="true" /><span className={styles.dots} aria-hidden="true">{(picked ? [picked] : active.slice(0, 4)).map((job) => <i key={job.id} style={{ background: job.color }} />)}</span></>} />
    </>}
  </div>;
});

/**
 * The one bar over the deck: how far it is zoomed out, where it is, what is
 * shown, and Add shift. On a phone the arrows and Add shift go (a thumb turns
 * the cards, and the plus button beside the tab bar adds), and the way back to
 * now stands beside the page's name.
 */
export const DeckBar = memo(function DeckBar({ motion, view, openWeek, onView, onFilter }: { motion: DeckMotion; view: LogView; openWeek: string; onView: (view: LogView) => void; onFilter: (filters: ShiftFilters) => boolean }) {
  const { clock, jobs, filters } = useContext(DeckDataContext)!;
  const display = useDisplay();
  const key = useSyncExternalStore(motion.subscribe, motion.nearKey, motion.nearKey);
  const at = useSyncExternalStore(motion.subscribe, motion.near, motion.near);
  const present = presentKey(view, clock), away = key !== present && motion.keys.includes(present);
  const name = !key ? "" : view === "week" && key !== present ? weekLabel(display, key) : deckName(view, key, clock, display);
  const active = [...jobs.values()].filter((job) => !job.archived);
  const from = shiftLogHref(filters, { view, at: key === present ? "" : key, open: view === "month" ? openWeek : "" });
  const { now } = VIEWS[view], unit = VIEWS[view].label.toLowerCase();

  const set = filters.show !== "all" || filters.job !== "";

  return <div className={styles.bar} data-away={away || undefined} data-set={(set && active.length > 0) || undefined} data-long-dates={display.date_format === "named" ? undefined : ""}>
    <div className={styles.zoom} role="group" aria-label="Show by" data-view={view}>
      <i aria-hidden="true" />
      {LOG_VIEWS.map((option) => <button key={option} type="button" aria-pressed={option === view} onClick={() => onView(option)}>
        <svg viewBox="0 0 16 16" aria-hidden="true">{VIEWS[option].picture}</svg>{VIEWS[option].label}
      </button>)}
    </div>
    <div className={styles.when} role="group" aria-label="Move through time">
      <button type="button" aria-label={`Earlier ${unit}`} disabled={at >= motion.keys.length - 1} onClick={() => motion.jump(motion.index + 1)}><ChevronLeft aria-hidden="true" /></button>
      <TurningLabel motion={motion} name={name} id={`${view}${key}`} />
      <button type="button" aria-label={`Later ${unit}`} disabled={at <= 0} onClick={() => motion.jump(motion.index - 1)}><ChevronRight aria-hidden="true" /></button>
    </div>
    {away && <button type="button" className={styles.back} onClick={() => motion.jump(motion.keys.indexOf(present))}><Undo2 aria-hidden="true" /><span>{now}</span></button>}
    {active.length > 0 && <Filters onFilter={onFilter} />}
    <IntentLink href={withReturn("/shifts/new", from)} className={styles.add}><Plus aria-hidden="true" /><span>Add<span> shift</span></span></IntentLink>
  </div>;
});
