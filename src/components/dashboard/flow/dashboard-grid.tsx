"use client";

import { Fragment, type CSSProperties, type ReactNode } from "react";
import { useSideHeight } from "@/components/dashboard/layout-grid";
import type { CardId } from "@/lib/display-preferences";
import type { CardWidths } from "@/lib/dashboard-options";
import styles from "./dashboard.module.css";

const LEAD: readonly CardId[] = ["cap", "clock"];
const SIDE: readonly CardId[] = ["next", "payday"];

/** A card in a layout of the viewer's own: it answers to its own width and fills its height. */
export function FlowCard({ children }: { id: CardId; children: ReactNode }) {
  return <div className={styles.placed}>{children}</div>;
}

/**
 * Up next and Payday. Beside the column they stay in view while it scrolls, on
 * a window of any height: when they are taller than the window they move up a
 * little with every scroll, so their end shows as the column's does. That needs
 * their height.
 */
function SideCards({ children }: { children: ReactNode }) {
  const cards = useSideHeight();
  return <aside aria-label="Upcoming work and pay" className={styles.side}><div ref={cards} className={styles.sideCards}>{children}</div></aside>;
}

/**
 * The cards in one column, with Up next and Payday beside them where there is
 * room, in view while the rest scrolls. A weekly limit or clock card that comes
 * first takes the whole width. The page and its loading view both draw this, and
 * it answers to its own width.
 */
export function FlowGrid({ rows, content, widths }: { rows: CardId[][]; content: Record<CardId, ReactNode>; widths?: CardWidths }) {
  const firstBelow = rows.findIndex((row) => !row.every((id) => LEAD.includes(id)));
  const lead = firstBelow === -1 ? rows.length : firstBelow;
  const side = rows.findIndex((row) => row.every((id) => SIDE.includes(id) && widths?.[id] !== "full"));
  const column = rows.length - lead - 1;
  const beside = side !== -1 && column > 0;

  return <div className={styles.frame}>
    <div className={beside ? styles.withSide : styles.grid} style={{ "--side-row": `${lead + 1} / span ${Math.max(1, column)}` } as CSSProperties}>
      {rows.map((row, index) => {
        const cards = row.map((id) => <Fragment key={id}>{row.length > 1 ? <div className="min-w-0">{content[id]}</div> : content[id]}</Fragment>);
        if (index === side) return <SideCards key={row[0]}>{cards}</SideCards>;
        return <div key={row[0]} className={index < lead ? styles.lead : row.length > 1 ? styles.pair : "min-w-0"}>{cards}</div>;
      })}
    </div>
  </div>;
}
