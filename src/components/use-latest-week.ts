"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { localToday } from "@/lib/calendar-range";
import { addDays } from "@/lib/pay-period";
import { localToInstant } from "@/lib/time";
import { weekMeterChanged, type WeekMeterSource } from "@/lib/week-meter";

/** Coming back sooner than this shows what is already there. */
const FRESH_MS = 60_000;
/** A connection is often announced a moment before it carries anything. */
const RETRY_MS = 3_000;

/**
 * The section pages, which only show things. A page with a form to fill in is
 * never on this list: Next answers a refresh that fails, or that meets a newer
 * release, with a full page load, and that would drop what was typed.
 */
const READING_PAGES = new Set(["/", "/shifts", "/calendar", "/jobs", "/pay-periods"]);
/** A job's overview is one too: `/jobs/<id>`, not its settings and not the new-job form. */
const isReadingPage = (pathname: string) => READING_PAGES.has(pathname) || /^\/jobs\/[0-9a-f-]{36}$/i.test(pathname);

/** Someone is part way through something here: a dialog is open, or a text field is in use. */
function isMidway() {
  const focused = document.activeElement;
  return document.querySelector("dialog[open]") !== null || focused instanceof HTMLTextAreaElement || (focused instanceof HTMLInputElement && !["radio", "checkbox", "button", "submit"].includes(focused.type));
}

/**
 * The header's week, kept right while a tab stays open. The shell is drawn once
 * per full load, so hours logged on a phone, a clock stopped there or a new
 * week would otherwise never reach a laptop's header.
 *
 * Asks `GET /shifts/week-hours` when the tab comes back into view or into
 * focus, when the page changes and when the connection returns, at most once a
 * minute, and again as the viewer's local day turns. The header takes the
 * answer directly. The page under it is drawn again only when the answer is
 * news to it; the Overview also on every return, since its figures run up to
 * now, and never while something is being typed or a dialog is open there: it
 * waits for the next check. A failed check keeps what is shown and is tried
 * once more in a moment, then at the next chance.
 */
export function useLatestWeek(rendered: WeekMeterSource | null, enabled: boolean) {
  const router = useRouter();
  const pathname = usePathname();
  const [fetched, setFetched] = useState<WeekMeterSource | null>(null);
  // A save draws the shell again, so whichever was counted last is the one to show.
  const shown = fetched && (!rendered || fetched.countedAt > rendered.countedAt) ? fetched : rendered;

  const current = useRef({ shown, pathname });
  const check = useRef<(reason: "return" | "page" | "day", again?: boolean) => void>(() => {});
  useEffect(() => { current.current = { shown, pathname }; }, [shown, pathname]);

  useEffect(() => {
    if (!enabled) return;
    let checkedAt = Date.now();
    let owed = false;
    let controller: AbortController | null = null;
    let retry = 0;

    check.current = async (reason, again = false) => {
      if (document.visibilityState !== "visible" || (reason !== "day" && Date.now() - checkedAt < FRESH_MS)) return;
      checkedAt = Date.now();
      window.clearTimeout(retry);
      controller?.abort();
      const request = controller = new AbortController();
      try {
        const response = await fetch("/shifts/week-hours", { cache: "no-store", signal: request.signal });
        const reply = response.ok ? await response.json() as { status: string; week: WeekMeterSource } : null;
        if (reply?.status !== "ok" || request.signal.aborted) return;
        const before = current.current;
        const isNews = owed || !before.shown || weekMeterChanged(before.shown, reply.week);
        setFetched(reply.week);
        if (!isReadingPage(before.pathname) || !(isNews || (reason === "return" && before.pathname === "/"))) return;
        owed = isMidway();
        if (!owed) router.refresh();
      } catch {
        if (request.signal.aborted) return;
        checkedAt = 0;
        if (navigator.onLine && !again) retry = window.setTimeout(() => check.current(reason, true), RETRY_MS);
      }
    };

    const onReturn = () => check.current("return");
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("online", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("online", onReturn);
      window.clearTimeout(retry);
      controller?.abort();
    };
  }, [enabled, router]);

  useEffect(() => { if (enabled) check.current("page"); }, [enabled, pathname]);

  // The next local midnight, and a few seconds for a server clock that runs behind.
  const timeZone = shown?.timeZone;
  const countedAt = shown?.countedAt;
  useEffect(() => {
    if (!enabled || !timeZone || !countedAt) return;
    const midnight = localToInstant(`${addDays(localToday(timeZone), 1)}T00:00`, timeZone);
    const timer = window.setTimeout(() => check.current("day"), midnight.getTime() - Date.now() + 5_000);
    return () => window.clearTimeout(timer);
  }, [enabled, timeZone, countedAt]);

  return shown;
}
