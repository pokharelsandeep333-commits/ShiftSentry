import { Fragment, type ReactNode } from "react";
import type { CardId } from "@/lib/display-preferences";
import type { CardWidths } from "@/lib/dashboard-options";
import { cn } from "@/lib/utils";
import styles from "./dashboard.module.css";

/** The box Up next and Payday share. */
function ClassicRail({ children }: { children: ReactNode }) {
  return <aside className={cn("premium-card", styles.rail)} aria-label="Upcoming work and pay">{children}</aside>;
}

/** A card in a layout of the viewer's own: Up next and Payday have a box each there. */
export function ClassicCard({ id, children }: { id: CardId; children: ReactNode }) {
  return id === "next" || id === "payday" ? <ClassicRail>{children}</ClassicRail> : children;
}

/** The loading view and Overview use the same reading order and column widths. */
export function DashboardGrid({ rows, content, widths }: { rows: CardId[][]; content: Record<CardId, ReactNode>; widths?: CardWidths }) {
  function rail(ids: CardId[]) {
    return <ClassicRail>{ids.map((id) => <Fragment key={id}>{content[id]}</Fragment>)}</ClassicRail>;
  }

  return <div className={cn("grid grid-cols-1 gap-5", styles.cardGrid)}>
    {rows.map((row) => {
      const [first] = row;
      if (row.length === 2 && (widths?.[first] === "pair" || first === "earnings")) {
        return <section key={first} className={cn(styles.pairGrid, widths?.[first] !== "pair" && styles.earningsGrid)}>
          {row.map((id) => <div key={id} className="min-w-0">{id === "next" || id === "payday" ? rail([id]) : content[id]}</div>)}
        </section>;
      }
      if (row.includes("next") || row.includes("payday")) {
        const upcoming = rail(row.filter((id) => id !== "climb"));
        return first === "climb" ? <section key={first} className={styles.topGrid}>{content.climb}{upcoming}</section> : <div key={first}>{upcoming}</div>;
      }
      return <div className="min-w-0" key={first}>{content[first]}</div>;
    })}
  </div>;
}
