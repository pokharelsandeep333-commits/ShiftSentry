"use client";

import { useDisplay } from "@/components/display-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { layoutWidths } from "@/lib/dashboard-design";
import { dashboardRows } from "@/lib/display-preferences";
import { cn } from "@/lib/utils";
import { CurrentCard, DashboardGrid } from "./dashboard-grid";
import { LayoutGrid } from "@/components/dashboard/layout-grid";
import { arrangedCards } from "@/lib/dashboard-layout";
import styles from "./dashboard.module.css";

/** Matches the week's cap and pay cards, the up-next strip, the earnings row and the shift table. */
export function CurrentDashboardSkeleton() {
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
    history: <div className={card}><Skeleton className="h-5 w-32" /><Skeleton className="mt-4 h-4 w-72 max-w-full" /><Skeleton className="mt-6 min-h-64 w-full flex-1" /></div>,
    periods: <div className="premium-card flex min-h-[60px] items-center px-[var(--gutter)]"><Skeleton className="h-5 w-24" /></div>,
    recent: <div className={card}><Skeleton className="h-5 w-32" />{lines(5)}</div>,
    clock: <div className="premium-card p-[var(--gutter)]"><Skeleton className="h-10 w-full" /></div>,
  };
  const rows = dashboardRows(cards, true, true, false, widths, "clean");
  const arranged = arrangedCards(dashboardOptions.layout, rows);
  return <div className={cn(styles.root, dashboardOptions.design === "bold" && styles.bold)}>
    <Skeleton className="mb-5 h-6 w-80 max-w-full sm:mb-6" />
    {arranged ? <LayoutGrid items={arranged} cards={rows.flat()} content={content} Card={CurrentCard} /> : <DashboardGrid rows={rows} content={content} widths={widths} />}
  </div>;
}
