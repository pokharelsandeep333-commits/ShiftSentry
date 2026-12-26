"use client";

import { useDisplay } from "@/components/display-provider";
import { Skeleton } from "@/components/ui/skeleton";
import { dashboardRows } from "@/lib/display-preferences";
import { CapSkeleton } from "@/components/dashboard/classic/dashboard-skeleton";
import { FlowCard, FlowGrid } from "./dashboard-grid";
import { LayoutGrid } from "@/components/dashboard/layout-grid";
import { arrangedCards } from "@/lib/dashboard-layout";
import styles from "./dashboard.module.css";

/** Matches the limit card, then the pay line and the cards under it with Up next and Payday beside them. */
export function FlowDashboardSkeleton() {
  const { cards, dashboardOptions } = useDisplay();
  const lines = (count: number) => <div className="mt-5 grid gap-4">{Array.from({ length: count }, (_, row) => <Skeleton key={row} className="h-9 w-full" />)}</div>;
  const card = (title: string, body: React.ReactNode) => <div className={styles.card}><div className={styles.head}><Skeleton className={`h-5 ${title}`} /><Skeleton className="h-5 w-12" /></div>{body}</div>;
  const content = {
    cap: dashboardOptions.capDetail === "compact"
      ? <div className="premium-card flex justify-between gap-3 rounded-3xl border bg-[var(--card)] p-4"><Skeleton className="h-6 w-28" /><Skeleton className="h-6 w-32" /></div>
      : <CapSkeleton />,
    climb: <div className={styles.card}><Skeleton className="h-5 w-52 max-w-full" /><Skeleton className="mt-2 h-12 w-56 max-w-full sm:h-[60px]" /><Skeleton className="mt-2 h-[21px] w-72 max-w-full" /><Skeleton className="mt-[18px] h-[190px] w-full sm:h-[250px]" /><Skeleton className="mt-2.5 h-11 w-full" /><Skeleton className="mt-[35px] h-[21px] w-64 max-w-full" /></div>,
    next: card("w-24", <><Skeleton className="mt-4 h-28 w-full rounded-2xl" />{lines(3)}</>),
    payday: card("w-20", lines(3)),
    earnings: card("w-24", <Skeleton className="mt-6 h-56 w-full" />),
    history: card("w-32", <Skeleton className="mt-6 h-64 w-full" />),
    periods: card("w-28", <Skeleton className="mt-5 h-24 w-full" />),
    recent: card("w-32", lines(5)),
    clock: <Skeleton className="h-20 w-full rounded-2xl" />,
  };
  const rows = dashboardRows(cards, true, true, false, dashboardOptions.widths, "flow");
  const arranged = arrangedCards(dashboardOptions.layout, rows);
  return <>
    <Skeleton className="mb-5 h-6 w-80 max-w-full sm:mb-6" />
    {arranged ? <LayoutGrid items={arranged} cards={rows.flat()} content={content} Card={FlowCard} keepSide /> : <FlowGrid rows={rows} content={content} widths={dashboardOptions.widths} />}
  </>;
}
