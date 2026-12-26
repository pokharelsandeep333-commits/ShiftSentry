"use client";

import { useDisplay } from "@/components/display-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { dashboardRows } from "@/lib/display-preferences";
import { cn } from "@/lib/utils";
import { ClassicCard, DashboardGrid } from "./dashboard-grid";
import { LayoutGrid } from "@/components/dashboard/layout-grid";
import { arrangedCards } from "@/lib/dashboard-layout";
import styles from "./dashboard.module.css";

/** The limit card, built on its own styles so its height follows it at every width. Flow shows the same card. */
export function CapSkeleton() {
  return <div className={styles.root}><div className={cn("premium-card min-w-0", styles.cap)}><div className={styles.capBody}>
    <div className="min-w-0">
      <div className={styles.capHeader}><Skeleton className="h-[17px] w-24" /><Skeleton className="h-9 w-24 rounded-full" /><Skeleton className={cn(styles.capDescription, "h-5 w-48 max-w-full")} /></div>
      <Skeleton className={cn(styles.capAmount, "mt-4 h-[1em] w-[3.2em]")} />
      <Skeleton className="mt-5 h-2.5 w-full rounded-full" /><Skeleton className="mt-3 h-4 w-28" />
    </div>
    <div className={styles.capFacts}>{["left", "next"].map((fact) => <div key={fact}><Skeleton className="h-[17px] w-[70px]" /><Skeleton className="mt-2.5 h-[31px] w-12 sm:h-[35px]" /></div>)}</div>
  </div></div></div>;
}

/** Matches the cap card, the week panel and up-next rail, the earnings row and recent shifts. */
export function ClassicDashboardSkeleton() {
  const { cards, dashboardOptions } = useDisplay();
  const chart = <div className="premium-card min-w-0 border p-5 sm:p-6"><Skeleton className="h-5 w-32" /><Skeleton className="mt-6 h-12 w-48 max-w-full" /><Skeleton className="mt-6 h-48 w-full" /></div>;
  const content = {
    cap: <CapSkeleton />,
    climb: <div className="premium-card min-w-0 border p-5 sm:p-6">
      <div className="flex flex-wrap justify-between gap-3"><Skeleton className="h-10 w-32" /><Skeleton className="h-10 w-40" /></div>
      <div className="mt-5 grid grid-cols-7 gap-1">{[0, 1, 2, 3, 4, 5, 6].map((day) => <Skeleton key={day} className="h-32 w-full rounded-xl" />)}</div>
      <div className="mt-4 border-t pt-4"><Skeleton className="h-4 w-20" /><Skeleton className="mt-3 h-10 w-full" /></div>
    </div>,
    next: <div className={styles.upNext}><Skeleton className="h-5 w-24" /><Skeleton className="mt-4 h-28 w-full rounded-2xl" /></div>,
    payday: <div className={styles.payday}><Skeleton className="h-5 w-20" /><Skeleton className="mt-3 h-10 w-full" /></div>,
    earnings: chart,
    history: chart,
    periods: <Skeleton className="h-20 w-full" />,
    recent: <div className="premium-card border p-5"><Skeleton className="h-5 w-32" /><div className="mt-4 grid gap-4">{[0, 1, 2].map((row) => <Skeleton key={row} className="h-12 w-full" />)}</div></div>,
    clock: <Skeleton className="h-32 w-full" />,
  };
  const rows = dashboardRows(cards, true, true, false, dashboardOptions.widths, "classic");
  const arranged = arrangedCards(dashboardOptions.layout, rows);
  return <div className={styles.root}>
    <Skeleton className="mb-5 h-6 w-80 max-w-full sm:mb-6" />
    {arranged ? <LayoutGrid items={arranged} cards={rows.flat()} content={content} Card={ClassicCard} /> : <DashboardGrid rows={rows} content={content} widths={dashboardOptions.widths} />}
  </div>;
}
