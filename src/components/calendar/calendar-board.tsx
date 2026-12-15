"use client";

import { useDisplay } from "@/components/display-provider";
import { useCallback, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import { AgendaList } from "@/components/calendar/agenda-list";
import { CalendarLink, CalendarNavigateProvider, calendarHref, type CalendarTarget } from "@/components/calendar/calendar-link";
import { CalendarRail } from "@/components/calendar/calendar-rail";
import { MiniMonth } from "@/components/calendar/mini-month";
import { MonthGrid } from "@/components/calendar/month-grid";
import { WeekGrid } from "@/components/calendar/week-grid";
import { GoogleSyncTrigger, SyncNowButton } from "@/components/google-sync-trigger";
import { buttonVariants } from "@/components/ui/button";
import { buildCalendarItems, type CalendarShiftInput } from "@/lib/calendar-layout";
import type { CalendarBase, CalendarGoogleData } from "@/lib/calendar-page-data";
import { calendarRangeKey, resolveCalendarRange, type CalendarRange } from "@/lib/calendar-range";
import { cn } from "@/lib/utils";

const linkClass = "font-semibold text-[var(--primary)] transition-colors hover:text-[color-mix(in_srgb,var(--primary)_72%,var(--foreground))]";
const GOOGLE_NOTES = {
  not_connected: <>See your Google Calendar events here too. <Link href="/settings#google-calendar" className={linkClass}>Connect in Settings</Link></>,
  needs_reconnect: <>Google Calendar needs reconnecting. <Link href="/settings#google-calendar" className={linkClass}>Settings</Link></>,
  unavailable: <>Couldn&apos;t load your Google Calendar right now. Your shifts are shown.</>,
};
const segment = (active: boolean) => cn("inline-flex h-9 items-center rounded-full px-4 text-sm lg:h-8 lg:px-3.5 font-semibold transition-colors", active ? "bg-[var(--card)] text-[var(--foreground)] shadow-sm" : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]");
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

/**
 * Everything on the calendar page below its server half, which reads only the
 * range's shifts and the jobs before it answers. Three things make moving
 * around feel immediate, after Google Calendar:
 *
 * - **The range moves on click.** Every range link (`CalendarLink`: the
 *   arrows, Today, Week/Month, the mini month, a month cell's date and "+N
 *   more") sets the range optimistically inside a transition and pushes the
 *   URL. Title, grid and mini month change at once; the server's answer
 *   replaces the guess when it lands. Nothing is written, so a wrong guess
 *   costs nothing.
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
export function CalendarBoard({ range, base, google, timeZone, weekStartsOn, syncing }: { range: CalendarRange; base: CalendarBase; google: Promise<CalendarGoogleData>; timeZone: string; weekStartsOn: number; syncing: boolean }) {
  const { stamp, dayLabel, date_format } = useDisplay();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(range);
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
    const next = resolveCalendarRange(target, new Date(), timeZone, weekStartsOn);
    startTransition(() => {
      setShown(next);
      router.push(calendarHref(target));
    });
  }, [router, setShown, timeZone, weekStartsOn]);

  const shifts = shownKey === serverKey ? base.shifts : cache.get(shownKey) ?? null;
  const events = googleData?.rangeKey === shownKey ? googleData.events : null;
  const colors = useMemo(() => new Map(Object.entries(googleData?.colors ?? {})), [googleData]);
  const items = useMemo(() => buildCalendarItems(shifts ?? [], events ?? [], colors, { jobs: base.jobs, timeZone }), [shifts, events, colors, base.jobs, timeZone]);
  const jobs = useMemo(() => base.jobs.map(({ id, name, color }) => ({ id, name, color })), [base.jobs]);

  const status = googleData?.status;
  const showSync = syncing && status === "ok";
  const issues = showSync ? googleData?.issues ?? [] : [];
  const note = status && status !== "off" && status !== "ok" ? GOOGLE_NOTES[status] : null;
  const issueTime = (iso: string) => stamp(iso, timeZone, "EEE MMM d, h:mm a");
  const unit = shown.view === "week" ? "week" : "month";
  const selectedDays = shown.view === "week" ? shown.days : [];
  const unknown = shifts === null;
  const progress = isPending && <span aria-hidden="true" className="calendar-progress" />;

  return <CalendarNavigateProvider value={navigate}>
    {showSync && <GoogleSyncTrigger />}
    <div className="flex flex-col gap-4 lg:-mb-8 lg:-mt-4 lg:h-[calc(100dvh-6rem)] lg:min-h-[34rem] xl:grid xl:grid-cols-[13.5rem_minmax(0,1fr)] xl:grid-rows-[minmax(0,1fr)] xl:gap-5">
      <div className="flex min-h-0 min-w-0 flex-col gap-3 lg:gap-2 xl:col-start-2 xl:row-start-1">
        {/* One row on a desktop. On a phone the view switch sits beside the
            title and the date controls take the next row; DOM order stays the
            desktop order, so the keyboard reads it the same either way. Add
            shift is in the shell's header everywhere, and in the rail at xl. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5">
          <h1 className="order-1 mr-1 font-display text-2xl font-semibold lg:text-xl">Calendar</h1>
          <div className="order-3 flex w-full min-w-0 items-center gap-1 sm:order-2 sm:w-auto">
            <CalendarLink view={shown.view} date={shown.today} className={cn(buttonVariants({ variant: "outline" }), "mr-1 h-10 rounded-full px-5 lg:h-9 lg:px-4")}>Today</CalendarLink>
            <CalendarLink view={shown.view} date={shown.prev} aria-label={`Previous ${unit}`} className={stepper}><ChevronLeft className="size-5" /></CalendarLink>
            <CalendarLink view={shown.view} date={shown.next} aria-label={`Next ${unit}`} className={stepper}><ChevronRight className="size-5" /></CalendarLink>
            <h2 className="ml-1 min-w-0 truncate font-display text-base font-semibold tabular-nums sm:text-lg">{shown.view === "week" && date_format !== "named" ? dayLabel(shown.days[0]) + " – " + dayLabel(shown.days[6]) : shown.label}</h2>
          </div>
          {/* `contents` on a phone, so its two children take their own rows;
              from sm one right-aligned group that wraps as a unit. */}
          <div className="contents sm:order-3 sm:ml-auto sm:flex sm:flex-wrap sm:items-center sm:justify-end sm:gap-2">
          {showSync && <div className="order-4 flex flex-wrap items-center gap-2 sm:order-1">
            {issues.length > 0 && <details className="relative">
              <summary className="inline-flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--warning)_14%,transparent)] px-3.5 text-sm font-semibold text-[color-mix(in_srgb,var(--warning)_62%,var(--foreground))] [&::-webkit-details-marker]:hidden"><TriangleAlert className="size-4" />{issues.length} not added</summary>
              <div className="absolute left-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border bg-[var(--card)] p-4 text-sm shadow-[0_18px_40px_-20px_rgb(16_24_40/0.35)] sm:left-auto sm:right-0">
                <p className="font-semibold">Couldn&apos;t add from Google</p>
                <ul className="mt-1.5 space-y-1 text-[var(--muted-foreground)]">{issues.map((issue, index) => <li key={index}><b className="font-medium text-[var(--foreground)]">{issue.jobName}</b> · {issueTime(issue.startsAt)} · {issue.reason}</li>)}</ul>
              </div>
            </details>}
            <SyncNowButton />
          </div>}
          <nav aria-label="Calendar view" className="order-2 ml-auto inline-flex rounded-full bg-[var(--surface-subtle)] p-1 sm:order-2 sm:ml-0">
            <CalendarLink view="week" date={shown.anchor} aria-current={shown.view === "week" ? "page" : undefined} className={segment(shown.view === "week")}>Week</CalendarLink>
            <CalendarLink view="month" date={shown.anchor} aria-current={shown.view === "month" ? "page" : undefined} className={segment(shown.view === "month")}>Month</CalendarLink>
          </nav>
          </div>
        </div>
        {note && <p className="text-sm text-[var(--muted-foreground)] xl:hidden">{note}</p>}
        <div aria-busy={isPending || undefined} className="relative hidden min-h-0 flex-1 lg:block">
          {progress}
          <div className={cn("h-full transition-opacity duration-150", unknown && "opacity-55")}>
            {shown.view === "week"
              ? <WeekGrid days={shown.days} today={shown.today} items={items} timeZone={timeZone} />
              : <MonthGrid days={shown.days} today={shown.today} month={shown.month} items={items} timeZone={timeZone} />}
          </div>
        </div>
        <div aria-busy={isPending || undefined} className="relative space-y-4 lg:hidden">
          {progress}
          <details className="group rounded-2xl border bg-[var(--card)]">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">Jump to a date<ChevronRight className="size-4 text-[var(--muted-foreground)] transition-transform group-open:rotate-90" /></summary>
            <div className="px-3 pb-3"><MiniMonth key={shown.anchor.slice(0, 7)} anchor={shown.anchor} today={shown.today} view={shown.view} weekStartsOn={weekStartsOn} selectedDays={selectedDays} /></div>
          </details>
          <div className={cn("transition-opacity duration-150", unknown && "opacity-55")}>
            <AgendaList anchor={shown.anchor} days={shown.view === "month" ? shown.days.filter((day) => day.slice(0, 7) === shown.month) : shown.days} today={shown.today} items={items} timeZone={timeZone} />
          </div>
        </div>
      </div>
      <aside aria-label="Calendar tools" className="hidden min-h-0 xl:col-start-1 xl:row-start-1 xl:flex xl:flex-col">
        <CalendarRail range={shown} weekStartsOn={weekStartsOn} jobs={jobs} calendars={googleData?.calendars ?? []} note={note} />
      </aside>
    </div>
  </CalendarNavigateProvider>;
}
