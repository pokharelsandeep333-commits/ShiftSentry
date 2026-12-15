import type { ReactNode } from "react";
import type { CardId } from "@/lib/display-preferences";
import { cn } from "@/lib/utils";
import styles from "./dashboard.module.css";

/** The loading view and Overview use the same reading order and column widths. */
export function DashboardGrid({ rows, content }: { rows: CardId[][]; content: Record<CardId, ReactNode> }) {
  return <div className="grid grid-cols-1 gap-5">
    {rows.map((row) => {
      const [first] = row;
      if (row.length === 2 && first === "earnings") {
        return <section key={first} className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="min-w-0">{content.earnings}</div>
          <div className="min-w-0">{content.history}</div>
        </section>;
      }
      if (row.includes("next") || row.includes("payday")) {
        const rail = <aside className={cn("premium-card", styles.rail)} aria-label="Upcoming work and pay">
          {row.includes("next") && content.next}
          {row.includes("payday") && content.payday}
        </aside>;
        return first === "climb" ? <section key={first} className={styles.topGrid}>{content.climb}{rail}</section> : <div key={first}>{rail}</div>;
      }
      return <div className="min-w-0" key={first}>{content[first]}</div>;
    })}
  </div>;
}
