"use client";

import { useCallback, useSyncExternalStore } from "react";
import { localToday } from "@/lib/calendar-range";

const subscribe = (tick: () => void) => {
  const timer = window.setInterval(tick, 30_000);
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
