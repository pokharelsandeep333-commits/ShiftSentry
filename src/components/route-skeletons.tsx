import { useDisplay } from "@/components/display-provider";
import { ClassicDashboardSkeleton } from "@/components/dashboard/classic/dashboard-skeleton";
import { CurrentDashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { FlowDashboardSkeleton } from "@/components/dashboard/flow/dashboard-skeleton";
import pay from "@/components/pay-periods/pay-periods.module.css";
import { designFor } from "@/lib/dashboard-design";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * The placeholder shapes `(app)/loading.tsx` picks between by path. Each one
 * mirrors its page's real layout, so the page lands in the same places the
 * skeleton held instead of jumping. Before these, every page without its own
 * `loading.tsx` borrowed the dashboard's shape: opening the calendar drew a
 * cap card and an earnings row, then swapped in a grid.
 *
 * Shifts, jobs, settings and admin keep their own `loading.tsx` files. A page
 * with search params in its URL (calendar, pay periods, admin's users and
 * audit) must not get one inside its own folder: that boundary re-keys on every
 * `?date=` or `?job=` change and would flash a skeleton over the page each
 * time. `admin/loading.tsx` sits a folder above those, keyed by section.
 */

/** The loading view in the design the viewer chose. */
export function DashboardSkeleton() {
  const design = designFor(useDisplay().dashboardOptions);
  return design === "classic" ? <ClassicDashboardSkeleton /> : design === "flow" ? <FlowDashboardSkeleton /> : <CurrentDashboardSkeleton />;
}

/**
 * The calendar page's frame: the same one-screen height, toolbar row, week
 * grid and (from `xl`) rail as `CalendarBoard`, and on phones the "Jump to a
 * date" bar over agenda cards.
 */
export function CalendarSkeleton() {
  return <div className="flex flex-col gap-4 lg:-mb-8 lg:h-[calc(100dvh-5.5rem)] lg:min-h-[34rem] xl:grid xl:grid-cols-[13.5rem_minmax(0,1fr)] xl:grid-rows-[minmax(0,1fr)] xl:gap-5">
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 lg:gap-2 xl:col-start-2 xl:row-start-1">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5">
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

/** `PageIntro`: the sentence under the section's name, which the shell has already drawn. */
function IntroSkeleton() {
  return <div className="mb-6 flex h-6 items-center"><Skeleton className="h-4 w-[28rem] max-w-full" /></div>;
}

/** The Periods and Report switch with Timesheet beside it, the stub with each job's next paycheck, the timeline, then a month of rows. */
export function PayPeriodsSkeleton() {
  return <div className={pay.page}>
    <div className="mb-5 flex items-center justify-between gap-3"><Skeleton className="h-12 w-40 rounded-full sm:h-9" /><Skeleton className="h-11 w-32 rounded-xl sm:h-9" /></div>
    <div className={cn(pay.hero, pay.heroBeside)}>
      <Skeleton className="h-[26rem] rounded-[20px] sm:h-[17.25rem]" />
      <div className={pay.nextList}>{[0, 1, 2].map((job) => <div key={job} className={pay.nextRow}>
        <Skeleton className="h-12 w-[46px] rounded-xl" /><div><Skeleton className="h-4 w-24 max-w-full" /><Skeleton className="mt-2 h-3.5 w-20 max-w-full" /></div><Skeleton className="h-6 w-20" />
      </div>)}</div>
    </div>
    <div className={cn(pay.timeline, "p-5 sm:p-6")}><Skeleton className="h-6 w-44" /><Skeleton className="mt-2 h-4 w-96 max-w-full" /><Skeleton className="mt-6 h-64 w-full" /></div>
    <Skeleton className="mb-3 mt-8 h-7 w-32" />
    <div className={pay.monthGroup}>
      <div className={pay.monthHead}><Skeleton className="h-8 w-32" /><Skeleton className="h-6 w-24 sm:mt-2" /></div>
      <div className={pay.monthRows}>{[0, 1, 2, 3, 4, 5].map((row) => <div key={row} className="flex items-center justify-between gap-4 border-b px-5 py-[11px] last:border-b-0">
        <Skeleton className="h-12 w-[46px] rounded-xl" /><div className="flex-1"><Skeleton className="h-4 w-28 max-w-full" /></div><Skeleton className="h-5 w-20" />
      </div>)}</div>
    </div>
  </div>;
}

/** Header, the host and join card side by side, then the three how-to cards. */
export function GameSkeleton() {
  return <div>
    <IntroSkeleton />
    <div className="premium-card grid overflow-hidden rounded-2xl border bg-[var(--card)] md:grid-cols-2">
      {[0, 1].map((side) => <div key={side} className="grid content-start gap-4 p-5 sm:p-6">
        <Skeleton className="h-6 w-36" /><Skeleton className="h-4 w-64 max-w-full" /><Skeleton className="h-11 w-full rounded-xl" /><Skeleton className="h-11 w-40 rounded-xl" />
      </div>)}
    </div>
    <div className="mt-8"><Skeleton className="h-6 w-32" /><div className="mt-4 grid gap-4 sm:grid-cols-3">{[0, 1, 2].map((step) => <Skeleton key={step} className="h-32 w-full rounded-2xl" />)}</div></div>
  </div>;
}

const adminCard = "rounded-2xl border bg-[var(--card)]";

/** An admin page under its menu: a heading, one strip, one large card and two beside each other. */
export function AdminPageSkeleton() {
  return <div>
    <IntroSkeleton />
    <div className="grid gap-5">
      <div className={cn(adminCard, "flex items-center gap-4 p-5")}><Skeleton className="size-10 rounded-xl" /><Skeleton className="h-4 w-56 max-w-full" /></div>
      <div className={cn(adminCard, "p-5 sm:p-6")}><Skeleton className="h-5 w-40" /><Skeleton className="mt-5 h-52 w-full rounded-xl" /></div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">{[0, 1].map((card) => <div key={card} className={cn(adminCard, "p-5 sm:p-6")}><Skeleton className="h-5 w-32" /><div className="mt-5 grid gap-4">{[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-9 w-full" />)}</div></div>)}</div>
    </div>
  </div>;
}

/** The same with the admin menu above it, for a visit from outside the admin area. */
export function AdminSkeleton() {
  return <div>
    <div className={cn(adminCard, "mb-6 flex h-[54px] items-center gap-6 overflow-hidden px-4 sm:h-[50px]")}>{[0, 1, 2, 3, 4, 5, 6, 7].map((name) => <Skeleton key={name} className="h-4 w-20 shrink-0" />)}</div>
    <AdminPageSkeleton />
  </div>;
}

/** One account: the way back, its header with the record hanging over it, and the cards beside. */
export function AdminUserSkeleton() {
  return <div>
    <Skeleton className="mb-5 mt-2 h-5 w-16" />
    <div className="flex min-h-[98px] items-start gap-4 rounded-[22px] border bg-[var(--card)] p-5 sm:p-6 xl:min-h-[136px]"><Skeleton className="size-14 rounded-full" /><div className="pt-1"><Skeleton className="h-6 w-44" /><Skeleton className="mt-3 h-4 w-56 max-w-full" /></div></div>
    <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_328px] xl:gap-[22px] xl:pr-6">
      <div className={cn(adminCard, "p-5 xl:relative xl:col-start-2 xl:row-start-1 xl:-mt-[118px]")}>{[0, 1, 2, 3, 4, 5, 6].map((fact) => <div key={fact} className="flex justify-between gap-4 py-2"><Skeleton className="h-4 w-20" /><Skeleton className="h-4 w-32" /></div>)}<Skeleton className="mt-4 h-16 w-full" /></div>
      <div className="grid content-start gap-5">{[0, 1].map((card) => <div key={card} className={cn(adminCard, "p-5 sm:p-6")}><Skeleton className="h-5 w-32" /><div className="mt-5 grid gap-5">{[0, 1, 2].map((row) => <Skeleton key={row} className="h-12 w-full" />)}</div></div>)}</div>
    </div>
  </div>;
}

/** Any signed-in page with no shape of its own: a header and two cards. */
export function GenericSkeleton() {
  return <div>
    <IntroSkeleton />
    <div className="grid gap-5">{[0, 1].map((card) => <div key={card} className="premium-card rounded-2xl border p-5 sm:p-6"><Skeleton className="h-5 w-40" /><Skeleton className="mt-4 h-4 w-full" /><Skeleton className="mt-2 h-4 w-3/4" /><Skeleton className="mt-6 h-24 w-full rounded-xl" /></div>)}</div>
  </div>;
}
