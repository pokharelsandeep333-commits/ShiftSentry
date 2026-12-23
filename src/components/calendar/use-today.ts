"use client";

import { useCallback, useSyncExternalStore } from "react";
import { localToday } from "@/lib/calendar-range";

const TICK_MS = 30_000;

const subscribe = (tick: () => void) => {
  const timer = window.setInterval(tick, TICK_MS);
  // A background tab's timers are held back, so look again when it returns.
  window.addEventListener("focus", tick);
  document.addEventListener("visibilitychange", tick);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener("focus", tick);
    document.removeEventListener("visibilitychange", tick);
  };
};

/**
 * The viewer's local date, kept right while the page stays open: a calendar
 * left on screen overnight has to circle the new day. Starts as the server's
 * date, so hydration matches.
 */
export function useToday(serverToday: string, timeZone: string) {
  const read = useCallback(() => localToday(timeZone), [timeZone]);
  return useSyncExternalStore(subscribe, read, () => serverToday);
}

/** The time now in milliseconds, to the half minute. It starts as the server's, for the same reason. */
export function useNow(serverNow: number) {
  return useSyncExternalStore(subscribe, () => Math.floor(Date.now() / TICK_MS) * TICK_MS, () => serverNow);
}
