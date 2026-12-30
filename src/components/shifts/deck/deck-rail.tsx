"use client";

import { memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent } from "react";
import { useDisplay } from "@/components/display-provider";
import { DeckDataContext } from "@/components/shifts/deck/deck-cards";
import type { DeckMotion } from "@/components/shifts/deck/deck-motion";
import { monthLabel } from "@/lib/calendar-range";
import { addLocalDays } from "@/lib/day-track";
import { formatCents } from "@/lib/earnings";
import { between, deckName, monthOf, presentKey, spanOf, sumOf } from "@/lib/shift-deck";
import type { LogView } from "@/lib/shift-log";
import styles from "./shift-deck.module.css";

/** Free at both ends, and the least a label needs above the next. */
const PAD = 12;
const LABEL = 13;

/**
 * Time down the side: a tick per card, the months or years by name, and a
 * marker where the deck is. Press or drag to go anywhere. It is for a pointer
 * only: the keys, the bar's arrows and the edges of the cards go the same ways.
 */
export const DeckRail = memo(function DeckRail({ motion, view, keys }: { motion: DeckMotion; view: LogView; keys: string[] }) {
  const { shifts, clock } = useContext(DeckDataContext)!;
  const display = useDisplay();
  const rail = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(400);
  const [pointed, setPointed] = useState<number | null>(null);
  const dragging = useRef(false);
  const near = useSyncExternalStore(motion.subscribe, motion.near, motion.near);

  useLayoutEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => setHeight(contentRect.height));
    observer.observe(rail.current!);
    setHeight(rail.current!.clientHeight);
    return () => observer.disconnect();
  }, []);

  const gap = keys.length < 2 ? 0 : (height - 2 * PAD) / (keys.length - 1);
  useEffect(() => motion.follow((pos) => { if (marker.current) marker.current.style.transform = `translateY(${(PAD + pos * gap).toFixed(1)}px)`; }), [motion, gap]);

  const monthOfKey = (key: string) => view === "week" ? monthOf(addLocalDays(key, 3)) : key;
  // A long log has no room for its months by name, so it names its years.
  const years = view === "year" || new Set(keys.map(monthOfKey)).size * LABEL > height;
  const labelOf = (key: string) => years ? key && monthOfKey(key).slice(0, 4) : monthOfKey(key);
  const present = presentKey(view, clock);
  const labels = useMemo(() => {
    const labels: { at: number; label: string; strong: boolean; text: string }[] = [];
    let last = "", stands = -99;
    keys.forEach((key, index) => {
      const month = view === "week" ? monthOf(addLocalDays(key, 3)) : key, label = years ? month.slice(0, 4) : month, at = PAD + index * gap;
      // Days into January, the new year's name would stand where the old one's belongs.
      if (years && label !== last && at - stands < LABEL) { labels.pop(); stands = -99; }
      if (label !== last && at - stands >= LABEL) {
        const january = label.slice(5) === "01";
        labels.push({ at, label, strong: years || january, text: years || january ? label.slice(0, 4) : monthLabel(label).slice(0, 3) });
        stands = at;
      }
      last = label;
    });
    return labels;
  }, [keys, view, gap, years]);
  // A turn of the deck changes which name is marked, not the ticks: up to 260 of them stay as they are.
  const ticks = useMemo(() => {
    const monthOfTick = (key: string) => view === "week" ? monthOf(addLocalDays(key, 3)) : key;
    // Ticks closer than this would run into one bar: then one for each month will do.
    return keys.map((key, index) => (gap >= 3 || key === present || !index || monthOfTick(key) !== monthOfTick(keys[index - 1]))
      && <i key={key} data-present={key === present || undefined} style={{ top: PAD + index * gap, "--near": pointed === null ? undefined : Math.max(0, 1 - Math.abs(index - pointed) * gap / 44) } as CSSProperties} />);
  }, [keys, view, gap, present, pointed]);

  const under = (event: PointerEvent) => {
    const box = rail.current!.getBoundingClientRect();
    return Math.max(0, Math.min(keys.length - 1, Math.round((event.clientY - box.top - PAD) / (gap || 1))));
  };
  const release = () => {
    if (!dragging.current) return;
    dragging.current = false;
    motion.drag(false);
    setPointed(null);
  };

  const key = pointed === null ? undefined : keys[pointed];
  const sum = key === undefined ? null : sumOf(between(shifts, ...spanOf(view, key)), clock.now);
  const on = keys[near] === undefined ? "" : labelOf(keys[near]);
  return <div
    ref={rail} aria-hidden="true" className={styles.rail}
    onPointerMove={(event) => {
      if (event.pointerType === "touch" && !dragging.current) return;
      const index = under(event);
      setPointed(index);
      if (dragging.current && index !== motion.index) motion.jump(index, true);
    }}
    onPointerLeave={() => { if (!dragging.current) setPointed(null); }}
    onPointerDown={(event) => {
      if (event.button) return;
      dragging.current = true;
      motion.drag(true);
      event.currentTarget.setPointerCapture(event.pointerId);
      const index = under(event);
      setPointed(index);
      motion.jump(index, true);
    }}
    onPointerUp={release} onPointerCancel={release}
  >
    {ticks}
    {labels.map(({ at, label, strong, text }) => <span key={label} data-strong={strong || undefined} data-on={label === on || undefined} style={{ top: at }}>{text}</span>)}
    <b ref={marker} />
    {key !== undefined && sum && <em style={{ top: PAD + pointed! * gap }}>{deckName(view, key, clock, display)}{sum.count > 0 && ` · ${formatCents(sum.earned ?? sum.planned ?? 0)}`}</em>}
  </div>;
});
