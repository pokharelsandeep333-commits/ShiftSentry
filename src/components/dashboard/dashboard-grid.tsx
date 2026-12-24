import { Fragment, type ReactNode } from "react";
import type { CardId } from "@/lib/display-preferences";
import type { CardWidths } from "@/lib/dashboard-options";
import { cn } from "@/lib/utils";
import styles from "./dashboard.module.css";

/** The box Up next and Payday share. */
function DashboardRail({ children }: { children: ReactNode }) {
  return <aside className={cn("premium-card h-full", styles.rail)} aria-label="Upcoming work and pay">
    <div className={styles.railBody}>{children}</div>
  </aside>;
}

/** A card in a layout of the viewer's own: Up next and Payday have a box each there. */
export function CurrentCard({ id, children }: { id: CardId; children: ReactNode }) {
  return id === "next" || id === "payday" ? <DashboardRail>{children}</DashboardRail> : children;
}

/** The loading view and Overview use the same reading order and column widths. */
export function DashboardGrid({ rows, content, widths }: { rows: CardId[][]; content: Record<CardId, ReactNode>; widths?: CardWidths }) {
  const isRail = (id: CardId) => id === "next" || id === "payday";
  function rail(ids: CardId[]) {
    return <DashboardRail>{ids.map((id) => <Fragment key={id}>{content[id]}</Fragment>)}</DashboardRail>;
  }

  return <div className={cn("grid grid-cols-1", styles.cardGrid)}>
    {rows.map((row) => {
      const [first] = row;
      if (row.every(isRail)) return <div key={first} className="min-w-0">{rail(row)}</div>;
      if (row.length === 2) {
        const grid = widths?.[first] === "pair" ? styles.pairGrid : first === "cap" ? styles.heroGrid : styles.earningsGrid;
        return <section key={first} className={grid}>
          {row.map((id) => <div key={id} className="min-w-0">{isRail(id) ? rail([id]) : content[id]}</div>)}
        </section>;
      }
      return <div className="min-w-0" key={first}>{content[first]}</div>;
    })}
  </div>;
}
