"use client";

import { useDisplay } from "@/components/display-provider";
import { useCallback, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import { CalendarLink, CalendarNavigateProvider, calendarHref, type CalendarTarget } from "@/components/calendar/calendar-link";
import { CalendarRail } from "@/components/calendar/calendar-rail";
import { MobileCalendar } from "@/components/calendar/mobile-calendar";
import { MonthGrid } from "@/components/calendar/month-grid";
import { RangeTotals } from "@/components/calendar/range-totals";
import { ShiftCard } from "@/components/calendar/shift-card";
import { useToday } from "@/components/calendar/use-today";
import { WeekGrid } from "@/components/calendar/week-grid";
import { CalendarStart } from "@/components/calendar/calendar-start";
import { GoogleSyncTrigger, SyncNowButton } from "@/components/google-sync-trigger";
import { useShiftDeletion } from "@/components/shifts/shift-deletion";
import { buttonVariants } from "@/components/ui/button";
import { buildCalendarItems, type CalendarShiftInput } from "@/lib/calendar-layout";
import type { CalendarBase, CalendarGoogleData } from "@/lib/calendar-page-data";
import { calendarRangeKey, localToday, resolveCalendarRange, validDate, type CalendarRange } from "@/lib/calendar-range";
import { guideHref } from "@/lib/page-guides";
import { withReturn } from "@/lib/return-path";
import { cn } from "@/lib/utils";

const linkClass = "font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]";
const GOOGLE_NOTES = {
  not_connected: <>See your Google Calendar events here too. <Link href={guideHref("/settings#google-calendar", "google")} className={linkClass}>Connect in Settings</Link></>,
  needs_reconnect: <>Google Calendar needs reconnecting. <Link href="/settings#google-calendar" className={linkClass}>Settings</Link></>,
  unavailable: <>Couldn&apos;t load your Google Calendar right now. Your shifts are shown.</>,
};
const segment = (active: boolean) => cn("inline-flex h-11 items-center rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[var(--primary)] lg:h-8", active ? "bg-[var(--card)] text-[var(--foreground)] shadow-sm" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]");
const stepper = "grid size-11 place-items-center rounded-full lg:size-9 text-[var(--muted-foreground)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)]";

/** Neighbouring ranges' shifts, prefetched for the arrows. Kept small; a stale entry is only ever drawn until the server answers. */
const CACHE_LIMIT = 16;
const FRESH_MS = 60_000;
const PREFETCH_DELAY_MS = 200;

function remember(cache: Map<string, CalendarShiftInput[]>, key: string, shifts: CalendarShiftInput[]) {
  const next = new Map(cache);
  next.delete(key);
  next.set(key, shifts);
  while (next.size > CACHE_LIMIT) next.delete(next.keys().next().value!);
  return next;
}

function hasDate(range: CalendarRange, date: string) {
  return range.view === "week" ? range.days.includes(date) : date.slice(0, 7) === range.month;
}

/**
 * Everything on the calendar page below its server half, which reads only the
 * range's shifts and the jobs before it answers. Three things make moving
 * around feel immediate, after Google Calendar:
 *
 * - **The range moves on click.** A range change updates the title and grid
 *   optimistically, then pushes the URL through the router. Picking a date
 *   within the open range reuses its shifts and events and only updates history.
 * - **Shifts are often already here.** Once a range settles, the shifts of
 *   the one before and after are fetched from `/calendar/shifts` (the same
 *   read as the page) and drawn the moment an arrow is pressed. A range not
 *   yet known is drawn empty and dimmed, never as "nothing scheduled", with a
 *   thin bar that shows only if the wait passes 160 ms.
 * - **Google never holds the page.** Its events arrive as a promise the page
 *   does not await. It is resolved in an effect rather than with `use()`, so
 *   nothing suspends and the grid, its scroll position and the mini month's
 *   state survive. The last answer stays until the next one (the note and
 *   legend don't flicker), and events are drawn only on the range they were
 *   read for. Google is never prefetched: every read counts against the
 *   per-user budget in `withCalendarAccess`.
 */
export function CalendarBoard({ range, base, google, timeZone, weekStartsOn, syncing, serverNow }: { range: CalendarRange; base: CalendarBase; google: Promise<CalendarGoogleData>; timeZone: string; weekStartsOn: number; syncing: boolean; serverNow: number }) {
  const { stamp, dayLabel, date_format } = useDisplay();
  const router = useRouter();
  const params = useSearchParams();
  const urlView = params.get("view");
  const urlDate = validDate(params.get("date") ?? undefined);
  // Next updates the URL hooks for in-range changes and browser Back/Forward.
  // The server still owns the bounds and data for the currently loaded range.
  const current = useMemo(() => urlView === range.view && urlDate && urlDate !== range.anchor && hasDate(range, urlDate)
    ? { ...range, anchor: urlDate, month: urlDate.slice(0, 7) }
    : range, [range, urlView, urlDate]);
  const [isPending, startTransition] = useTransition();
  const [target, setShown] = useOptimistic(current);
  // The range was worked out when the page was read; the day may have changed since.
  const today = useToday(range.today, timeZone);
  const shown = useMemo(() => ({ ...target, today }), [target, today]);
  const [googleData, setGoogleData] = useState<CalendarGoogleData | null>(null);
  const serverKey = calendarRangeKey(range);
  const shownKey = calendarRangeKey(shown);

  // The server's own read joins the cache, so stepping back draws at once too.
  const [cache, setCache] = useState(() => new Map([[serverKey, base.shifts]]));
  const [cachedBase, setCachedBase] = useState(base);
  if (cachedBase !== base) {
    setCachedBase(base);
    setCache((current) => remember(current, serverKey, base.shifts));
  }
  const fetchedAt = useRef(new Map<string, number>());

  useEffect(() => {
    let live = true;
    google.then((data) => { if (live) setGoogleData(data); });
    return () => { live = false; };
  }, [google]);

  useEffect(() => {
    fetchedAt.current.set(serverKey, Date.now());
    const timer = setTimeout(() => {
      for (const date of [range.prev, range.next]) {
        const key = calendarRangeKey(resolveCalendarRange({ view: range.view, date }, new Date(), timeZone, weekStartsOn));
        const at = fetchedAt.current.get(key);
        if (at && Date.now() - at < FRESH_MS) continue;
        fetchedAt.current.set(key, Date.now());
        fetch(`/calendar/shifts?view=${range.view}&date=${date}`, { cache: "no-store" })
          .then((response) => (response.ok ? response.json() : null))
          .then((body: { status?: string; rangeKey?: string; shifts?: CalendarShiftInput[] } | null) => {
            if (body?.status === "ok" && body.rangeKey && body.shifts) setCache((current) => remember(current, body.rangeKey!, body.shifts!));
            else fetchedAt.current.delete(key);
          })
          .catch(() => fetchedAt.current.delete(key));
      }
    }, PREFETCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [serverKey, range.view, range.prev, range.next, timeZone, weekStartsOn]);

  const navigate = useCallback((target: CalendarTarget) => {
    const href = calendarHref(target);
    if (!isPending && target.view === range.view && validDate(target.date) && hasDate(range, target.date)) {
      if (window.location.pathname + window.location.search !== href) window.history.pushState(null, "", href);
      return;
    }
    const next = resolveCalendarRange(target, new Date(), timeZone, weekStartsOn);
    startTransition(() => {
      setShown(next);
      router.push(href);
    });
  }, [isPending, range, router, setShown, timeZone, weekStartsOn]);

  const known = shownKey === serverKey ? base.shifts : cache.get(shownKey) ?? null;
  // A shift deleted a moment ago can still be in a range that was read before.
  const { states: deleted } = useShiftDeletion();
  const shifts = useMemo(() => (known && deleted.size ? known.filter((shift) => !deleted.has(shift.id)) : known), [known, deleted]);
  const events = googleData?.rangeKey === shownKey ? googleData.events : null;
  const colors = useMemo(() => new Map(Object.entries(googleData?.colors ?? {})), [googleData]);
  const items = useMemo(() => buildCalendarItems(shifts ?? [], events ?? [], colors, { jobs: base.jobs, timeZone }), [shifts, events, colors, base.jobs, timeZone]);
  const jobs = useMemo(() => base.jobs.map(({ id, name, color }) => ({ id, name, color })), [base.jobs]);
  // A phone's selected day can change while the desktop grid's cells stay the same.
  const desktopGrid = useMemo(() => shown.view === "week"
    ? <WeekGrid days={shown.days} today={today} items={items} timeZone={timeZone} />
    : <MonthGrid days={shown.days} today={today} month={shown.month} items={items} timeZone={timeZone} />,
  [shown.view, shown.days, today, shown.month, items, timeZone]);

  const status = googleData?.status;
  const showSync = syncing && status === "ok";
  const issues = showSync ? googleData?.issues ?? [] : [];
  const note = status && status !== "off" && status !== "ok" ? GOOGLE_NOTES[status] : null;
  const issueTime = (iso: string) => stamp(iso, timeZone, "EEE MMM d, h:mm a");
  const unit = shown.view === "week" ? "week" : "month";
  const unknown = shifts === null;
  const googlePending = !googleData || (status === "ok" && googleData.rangeKey !== shownKey);
  const progress = isPending && <span aria-hidden="true" className="calendar-progress" />;
  const here = calendarHref({ view: shown.view, date: shown.anchor });
  const start = !base.started && <CalendarStart job={jobs[0]} from={here} />;
  const totals = { shifts, range: shown, timeZone, serverNow };

  return <CalendarNavigateProvider value={navigate}><ShiftCard shifts={shifts ?? []} items={items} rangeKey={shownKey} from={here} timeZone={timeZone} serverNow={serverNow}>
    {showSync && <GoogleSyncTrigger />}
    <div className="flex flex-col gap-4 lg:-mb-8 lg:h-[calc(100dvh-5.5rem)] lg:min-h-[34rem] xl:grid xl:grid-cols-[13.5rem_minmax(0,1fr)] xl:grid-rows-[minmax(0,1fr)] xl:gap-5">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 lg:gap-2 xl:col-start-2 xl:row-start-1">
        {/* Phones keep their range controls next to the dates. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5">
          <div className="order-2 hidden min-w-0 items-center gap-1 lg:flex">
            <CalendarLink view={shown.view} date={today} dateOnClick={() => localToday(timeZone)} className={cn(buttonVariants({ variant: "outline" }), "mr-1 h-10 rounded-full px-5 lg:h-9 lg:px-4")}>Today</CalendarLink>
            <CalendarLink view={shown.view} date={shown.prev} aria-label={`Previous ${unit}`} className={stepper}><ChevronLeft className="size-5" /></CalendarLink>
            <CalendarLink view={shown.view} date={shown.next} aria-label={`Next ${unit}`} className={stepper}><ChevronRight className="size-5" /></CalendarLink>
            {/* One line where the bar has room for it, else the totals go under the dates. */}
            <div className={cn("ml-1 flex min-w-0 flex-col", !issues.length && "min-[87.5rem]:flex-row min-[87.5rem]:items-center")}>
              <h2 className="min-w-0 truncate font-display text-base font-semibold tabular-nums sm:text-lg sm:leading-6">{shown.view === "week" && date_format !== "named" ? dayLabel(shown.days[0]) + " – " + dayLabel(shown.days[6]) : shown.label}</h2>
              <RangeTotals {...totals} className={cn("flex text-xs leading-4", !issues.length && "min-[87.5rem]:ml-4 min-[87.5rem]:shrink-0 min-[87.5rem]:border-l min-[87.5rem]:pl-4 min-[87.5rem]:text-sm min-[87.5rem]:leading-5")} />
            </div>
          </div>
          <div className="contents lg:order-3 lg:ml-auto lg:flex lg:flex-wrap lg:items-center lg:justify-end lg:gap-2">
          {showSync && <div className="order-1 flex flex-wrap items-center gap-2">
            {issues.length > 0 && <details className="relative">
              <summary className="inline-flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] px-3.5 text-sm font-semibold text-[color-mix(in_srgb,var(--warning)_62%,var(--foreground))] [&::-webkit-details-marker]:hidden"><TriangleAlert className="size-4" />{issues.length} not added</summary>
              <div className="absolute left-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border bg-[var(--card)] p-4 text-sm shadow-[0_18px_40px_-20px_rgb(16_24_40/0.35)] sm:left-auto sm:right-0">
                <p className="font-semibold">Couldn&apos;t add from Google</p>
                <ul className="mt-1.5 space-y-1 text-[var(--muted-foreground)]">{issues.map((issue, index) => <li key={index}><b className="font-medium text-[var(--foreground)]">{issue.jobName}</b> · {issueTime(issue.startsAt)} · {issue.reason}</li>)}</ul>
              </div>
            </details>}
            <SyncNowButton />
          </div>}
          <RangeTotals {...totals} className="order-1 flex min-w-0 flex-1 basis-0 pl-1 lg:hidden" />
          <nav aria-label="Calendar view" className="order-2 ml-auto inline-flex rounded-full bg-[var(--surface-subtle)] p-1 lg:ml-0">
            <CalendarLink view="week" date={shown.anchor} aria-current={shown.view === "week" ? "page" : undefined} className={segment(shown.view === "week")}>Week</CalendarLink>
            <CalendarLink view="month" date={shown.anchor} aria-current={shown.view === "month" ? "page" : undefined} className={segment(shown.view === "month")}>Month</CalendarLink>
          </nav>
          </div>
        </div>
        {note && <p className="hidden text-sm text-[var(--muted-foreground)] lg:block xl:hidden">{note}</p>}
        <div aria-busy={isPending || undefined} className="relative hidden min-h-0 flex-1 lg:block">
          {progress}
          <div className={cn("h-full transition-opacity duration-150", unknown && "opacity-55")}>
            {desktopGrid}
          </div>
          {start}
        </div>
        <div className="relative space-y-4 lg:hidden">
          {progress}
          {start}
          <MobileCalendar range={shown} items={items} timeZone={timeZone} weekStartsOn={weekStartsOn} navigate={navigate} rangePending={unknown} googlePending={googlePending} />
          {note && <p className="text-sm text-[var(--muted-foreground)]">{note}</p>}
        </div>
      </div>
      <aside aria-label="Calendar tools" className="hidden min-h-0 xl:col-start-1 xl:row-start-1 xl:flex xl:flex-col">
        <CalendarRail range={shown} addHref={withReturn("/shifts/new", here)} weekStartsOn={weekStartsOn} jobs={jobs} calendars={googleData?.calendars ?? []} note={note} />
      </aside>
    </div>
  </ShiftCard></CalendarNavigateProvider>;
}
