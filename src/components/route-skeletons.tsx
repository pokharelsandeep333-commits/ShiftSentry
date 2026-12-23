import { useDisplay } from "@/components/display-provider";
import { ClassicDashboardSkeleton } from "@/components/dashboard/classic/dashboard-skeleton";
import { DashboardGrid } from "@/components/dashboard/dashboard-grid";
import { layoutWidths } from "@/lib/dashboard-options";
import { dashboardRows } from "@/lib/display-preferences";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import styles from "@/components/dashboard/dashboard.module.css";

/**
 * The placeholder shapes `(app)/loading.tsx` picks between by path. Each one
 * mirrors its page's real layout, so the page lands in the same places the
 * skeleton held instead of jumping. Before these, every page without its own
 * `loading.tsx` borrowed the dashboard's shape: opening the calendar drew a
 * cap card and an earnings row, then swapped in a grid.
 *
 * Shifts, jobs and settings keep their own `loading.tsx` files. A page with
 * search params in its URL (calendar, pay periods, admin filters) must not get
 * one inside its own folder: that boundary re-keys on every `?date=` or
 * `?job=` change and would flash a skeleton over the page each time.
 */

/** The loading view in the design the viewer chose. */
export function DashboardSkeleton() {
  return useDisplay().dashboardOptions.design === "classic" ? <ClassicDashboardSkeleton /> : <CurrentDashboardSkeleton />;
}

/** Matches the week's cap and pay cards, the up-next strip, the earnings row and the shift table. */
function CurrentDashboardSkeleton() {
  const { cards, dashboardOptions } = useDisplay();
  const widths = layoutWidths(dashboardOptions);
  const card = cn("premium-card", styles.card);
  const lines = (count: number) => <div className="mt-6 grid gap-4">{Array.from({ length: count }, (_, row) => <Skeleton key={row} className="h-5 w-full" />)}</div>;
  const content = {
    cap: dashboardOptions.capDetail === "compact"
      ? <div data-ink className={cn("premium-card", styles.compactCap)}><Skeleton className="h-5 w-36" /><Skeleton className="h-5 w-24" /></div>
      : <div data-ink className={card}>
        <div className={styles.head}><Skeleton className="h-5 w-36" /><Skeleton className="h-5 w-20" /></div>
        <Skeleton className="mt-[18px] h-10 w-44 max-w-full" /><Skeleton className="mt-[18px] h-2 w-full rounded-full" /><Skeleton className="mt-3 h-4 w-48 max-w-full" />
        <div className={styles.daysPlot}>{[45, 60, 80, 55, 70, 40, 50].map((height, day) => <div key={day} className="flex flex-col items-center justify-end"><Skeleton className="w-full max-w-9 rounded-md" style={{ height: `${height}%` }} /></div>)}</div>
        <Skeleton className="mt-6 h-5 w-full" />
      </div>,
    climb: <div data-ink className={card}>
      <div className={styles.head}><Skeleton className="h-5 w-36" /><Skeleton className="h-5 w-20" /></div>
      <Skeleton className="mt-[18px] h-16 w-56 max-w-full" /><Skeleton className="mt-4 min-h-[168px] w-full flex-1" /><Skeleton className="mt-10 h-5 w-64 max-w-full" />
    </div>,
    next: <div className={styles.upNext}><Skeleton className="h-5 w-24" /><Skeleton className="mt-4 h-[7.5rem] w-full" /></div>,
    payday: <div className={styles.payday}><Skeleton className="h-5 w-20" /><Skeleton className="mt-4 h-20 w-full" /></div>,
    earnings: <div className={card}><div className="flex justify-between gap-3"><Skeleton className="h-5 w-24" /><Skeleton className="h-11 w-44" /></div><Skeleton className="mt-8 h-12 w-48 max-w-full" /><Skeleton className="mt-8 h-14 w-full" />{lines(4)}</div>,
    history: <div className={card}><Skeleton className="h-5 w-32" /><Skeleton className="mt-6 h-12 w-72 max-w-full" /><Skeleton className="mt-6 min-h-64 w-full flex-1" /></div>,
    periods: <div className="premium-card flex min-h-[60px] items-center px-[var(--gutter)]"><Skeleton className="h-5 w-24" /></div>,
    recent: <div className={card}><Skeleton className="h-5 w-32" />{lines(5)}</div>,
    clock: <div className="premium-card p-[var(--gutter)]"><Skeleton className="h-10 w-full" /></div>,
  };
  return <div className={cn(styles.root, dashboardOptions.design === "bold" && styles.bold)}>
    <div className="mb-5 sm:mb-6"><Skeleton className="h-9 w-72 max-w-full" /><Skeleton className="mt-1.5 h-5 w-44" /></div>
    <DashboardGrid rows={dashboardRows(cards, true, true, false, widths)} content={content} widths={widths} />
  </div>;
}

/**
 * The calendar page's frame: the same one-screen height, toolbar row, week
 * grid and (from `xl`) rail as `CalendarBoard`, and on phones the "Jump to a
 * date" bar over agenda cards.
 */
export function CalendarSkeleton() {
  return <div className="flex flex-col gap-4 lg:-mb-8 lg:-mt-4 lg:h-[calc(100dvh-6rem)] lg:min-h-[34rem] xl:grid xl:grid-cols-[13.5rem_minmax(0,1fr)] xl:grid-rows-[minmax(0,1fr)] xl:gap-5">
    <div className="flex min-h-0 min-w-0 flex-col gap-3 lg:gap-2 xl:col-start-2 xl:row-start-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5">
        <Skeleton className="mr-1 h-8 w-28 rounded-xl lg:h-7" />
        <Skeleton className="hidden h-9 w-20 rounded-full lg:block" />
        <Skeleton className="hidden size-9 rounded-full lg:block" />
        <Skeleton className="hidden size-9 rounded-full lg:block" />
        <Skeleton className="ml-1 hidden h-6 w-40 lg:block" />
        <Skeleton className="ml-auto h-[3.25rem] w-36 rounded-full lg:h-10" />
      </div>
      <div className="hidden min-h-0 flex-1 overflow-hidden rounded-2xl border bg-[var(--card)] lg:flex lg:flex-col">
        <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b">
          <div />
          {[0, 1, 2, 3, 4, 5, 6].map((day) => <div key={day} className="flex items-center justify-center gap-1.5 border-l py-2"><Skeleton className="h-3 w-7" /><Skeleton className="size-7 rounded-full" /></div>)}
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[3rem_repeat(7,minmax(0,1fr))]">
          <div />
          {[0, 1, 2, 3, 4, 5, 6].map((day) => <div key={day} className="border-l p-1.5">{day % 2 === 0 && <Skeleton className="mt-[18%] h-[22%] w-full rounded-lg" />}</div>)}
        </div>
      </div>
      <div className="space-y-4 lg:hidden">
        <div className="rounded-2xl border bg-[var(--card)] max-[359px]:-mx-3">
          <div className="flex h-[3.25rem] items-center justify-between gap-3 px-3"><Skeleton className="size-7 rounded-full" /><Skeleton className="h-5 w-28" /><Skeleton className="size-7 rounded-full" /></div>
          <div className="grid grid-cols-7 px-2 pt-2 pb-3">{[0, 1, 2, 3, 4, 5, 6].map((day) => <div key={day} className="grid justify-items-center gap-2"><Skeleton className="h-3 w-6" /><Skeleton className="size-7 rounded-full" /></div>)}</div>
          <div className="flex h-12 items-center justify-between border-t px-4"><Skeleton className="h-4 w-12" /><Skeleton className="h-4 w-28" /></div>
        </div>
        <div className="flex h-11 items-center justify-between"><Skeleton className="h-5 w-36" /><Skeleton className="h-11 w-24 rounded-full" /></div>
        <Skeleton className="h-24 w-full rounded-2xl" />
      </div>
    </div>
    <div className="hidden min-h-0 flex-col gap-5 xl:col-start-1 xl:row-start-1 xl:flex">
      <Skeleton className="h-10 w-32 rounded-full" />
      <Skeleton className="h-56 w-full rounded-2xl" />
      <div className="space-y-2"><Skeleton className="h-3 w-16" /><Skeleton className="h-4 w-32" /><Skeleton className="h-4 w-28" /></div>
    </div>
  </div>;
}

function HeaderSkeleton({ action = false }: { action?: boolean }) {
  return <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
    <div><Skeleton className="h-10 w-52 max-w-full rounded-2xl" /><Skeleton className="mt-3 h-4 w-[28rem] max-w-full" /></div>
    {action && <Skeleton className="h-10 w-32 rounded-xl" />}
  </div>;
}

/** Header with the Timesheet button, the Periods and Report switch, job pills, then one card of period rows. */
export function PayPeriodsSkeleton() {
  return <div>
    <HeaderSkeleton action />
    <Skeleton className="mb-5 h-11 w-40 rounded-full sm:h-9" />
    <div className="mb-5 flex flex-wrap gap-2"><Skeleton className="h-9 w-28 rounded-full" /><Skeleton className="h-9 w-24 rounded-full" /></div>
    <div className="premium-card overflow-hidden rounded-2xl border bg-[var(--card)]">
      <div className="border-b px-5 py-3 sm:px-6"><Skeleton className="h-4 w-12" /></div>
      {[0, 1, 2, 3, 4, 5].map((row) => <div key={row} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 border-b px-5 py-4 last:border-b-0 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_5rem_7rem] sm:px-6">
        <div><Skeleton className="h-4 w-40 max-w-full" /><Skeleton className="mt-2 h-3.5 w-24" /></div>
        <Skeleton className="hidden h-4 w-24 sm:block" />
        <Skeleton className="hidden h-4 w-12 sm:block" />
        <Skeleton className="h-5 w-20 justify-self-end" />
      </div>)}
    </div>
  </div>;
}

/** Header, the host and join card side by side, then the three how-to cards. */
export function GameSkeleton() {
  return <div>
    <HeaderSkeleton />
    <div className="premium-card grid overflow-hidden rounded-2xl border bg-[var(--card)] md:grid-cols-2">
      {[0, 1].map((side) => <div key={side} className="grid content-start gap-4 p-5 sm:p-6">
        <Skeleton className="h-6 w-36" /><Skeleton className="h-4 w-64 max-w-full" /><Skeleton className="h-11 w-full rounded-xl" /><Skeleton className="h-11 w-40 rounded-xl" />
      </div>)}
    </div>
    <div className="mt-8"><Skeleton className="h-6 w-32" /><div className="mt-4 grid gap-4 sm:grid-cols-3">{[0, 1, 2].map((step) => <Skeleton key={step} className="h-32 w-full rounded-2xl" />)}</div></div>
  </div>;
}

/** The admin section pills, a heading, four stat tiles and one table card. */
export function AdminSkeleton() {
  return <div>
    <div className="mb-6 flex gap-1.5 overflow-hidden">{[0, 1, 2, 3, 4, 5].map((pill) => <Skeleton key={pill} className="h-9 w-24 shrink-0 rounded-full" />)}</div>
    <HeaderSkeleton />
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((tile) => <div key={tile} className="premium-card rounded-2xl border p-5"><Skeleton className="h-4 w-20" /><Skeleton className="mt-3 h-8 w-16" /></div>)}</div>
    <div className="premium-card mt-5 rounded-2xl border p-5"><Skeleton className="h-5 w-32" /><div className="mt-4 grid gap-3">{[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-10 w-full" />)}</div></div>
  </div>;
}

/** Any signed-in page with no shape of its own: a header and two cards. */
export function GenericSkeleton() {
  return <div>
    <HeaderSkeleton />
    <div className="grid gap-5">{[0, 1].map((card) => <div key={card} className="premium-card rounded-2xl border p-5 sm:p-6"><Skeleton className="h-5 w-40" /><Skeleton className="mt-4 h-4 w-full" /><Skeleton className="mt-2 h-4 w-3/4" /><Skeleton className="mt-6 h-24 w-full rounded-xl" /></div>)}</div>
  </div>;
}
