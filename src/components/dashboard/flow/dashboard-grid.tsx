import { Fragment, type CSSProperties, type ReactNode } from "react";
import type { CardId } from "@/lib/display-preferences";
import type { CardWidths } from "@/lib/dashboard-options";
import styles from "./dashboard.module.css";

const LEAD: readonly CardId[] = ["cap", "clock"];
const SIDE: readonly CardId[] = ["next", "payday"];

/**
 * The cards in one column, with Up next and Payday beside them where there is
 * room, in view while the rest scrolls. A weekly limit or clock card that comes
 * first takes the whole width. A side card the viewer moved away from the other
 * one stays where they put it, in the column. The page, its loading view and
 * the Settings preview all draw this; it answers to its own width, so the
 * preview needs no switch.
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
        if (index === side) return <aside key={row[0]} aria-label="Upcoming work and pay" className={styles.side}>{cards}</aside>;
        return <div key={row[0]} className={index < lead ? styles.lead : row.length > 1 ? styles.pair : "min-w-0"}>{cards}</div>;
      })}
    </div>
  </div>;
}
