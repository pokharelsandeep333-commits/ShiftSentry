"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { textOn } from "@/components/calendar/item-style";
import { useDisplay } from "@/components/display-provider";
import { DAY_MINUTES, SNAP_MINUTES } from "@/lib/day-track";
import { TRACK_END, TRACK_START, dragHours, shortClock, type Hours } from "@/lib/setup";
import styles from "./setup.module.css";

const KEYS: Record<string, number> = { ArrowRight: SNAP_MINUTES, ArrowUp: SNAP_MINUTES, ArrowLeft: -SNAP_MINUTES, ArrowDown: -SNAP_MINUTES, PageUp: 60, PageDown: -60 };
const TICKS = [0, 6, 12, 18, 24].map((hour) => TRACK_START + hour * 60);
/** Room, in pixels, for "10:30a to 5:45p" inside the block. */
const LABEL_ROOM = 118;

/** The shift's hours as a block on a day that runs 6 AM to 6 AM. Drag an end, or all of it, or use the arrow keys on an end. */
export function HoursTrack({ hours, color, onChange }: { hours: Hours; color: string; onChange: (hours: Hours) => void }) {
  const { is24, formatMinutes } = useDisplay();
  const track = useRef<HTMLDivElement>(null);
  const held = useRef<{ part: "from" | "to" | "all"; x: number; hours: Hours } | null>(null);
  const [width, setWidth] = useState(480);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(track.current!);
    return () => observer.disconnect();
  }, []);

  const length = hours.to - hours.from;
  const room = (width * length) / DAY_MINUTES;
  const label = room > LABEL_ROOM ? `${shortClock(hours.from, is24)} to ${shortClock(hours.to, is24)}` : room > 44 ? formatMinutes(length) : "";

  function hold(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0) return;
    const end = (event.target as HTMLElement).dataset.end as "from" | "to" | undefined;
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = { part: end ?? "all", x: event.clientX, hours };
  }
  function move(event: PointerEvent<HTMLElement>) {
    if (!held.current) return;
    const next = dragHours(held.current.hours, held.current.part, ((event.clientX - held.current.x) / width) * DAY_MINUTES);
    if (next.from !== hours.from || next.to !== hours.to) onChange(next);
  }
  function drop() { held.current = null; }

  function press(event: KeyboardEvent, part: "from" | "to") {
    const by = KEYS[event.key];
    if (!by) return;
    event.preventDefault();
    onChange(dragHours(hours, part, by));
  }
  const handle = (part: "from" | "to", name: string) => <span role="slider" tabIndex={0} className={styles.handle} data-end={part} aria-label={name} aria-valuemin={TRACK_START} aria-valuemax={TRACK_END} aria-valuenow={hours[part]} aria-valuetext={shortClock(hours[part], is24)} onKeyDown={(event) => press(event, part)} />;

  return <div className={styles.trackBox}>
    <div ref={track} className={styles.track}>
      <div className={styles.span} style={{ left: `${((hours.from - TRACK_START) / DAY_MINUTES) * 100}%`, width: `${(length / DAY_MINUTES) * 100}%`, background: color, color: textOn(color) } as CSSProperties} onPointerDown={hold} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}>
        <span className="pointer-events-none">{label}</span>{handle("from", "Start time")}{handle("to", "End time")}
      </div>
    </div>
    <div className={styles.axis} aria-hidden="true">{TICKS.map((minute) => <span key={minute}>{shortClock(minute, is24)}</span>)}</div>
  </div>;
}
