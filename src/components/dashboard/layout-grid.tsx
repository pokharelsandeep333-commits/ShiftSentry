import { useCallback, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { staysInView, type Placed } from "@/lib/dashboard-layout";
import type { CardId } from "@/lib/display-preferences";
import { cn } from "@/lib/utils";
import styles from "./layout-grid.module.css";

/** Draws one card as its design does when the card stands alone. */
export type StandaloneCard = ComponentType<{ id: CardId; children: ReactNode }>;

/** A ref that keeps an element's height in its own `--side-height`, which the style sheet cannot ask for. */
export function useSideHeight() {
  return useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(() => element.style.setProperty("--side-height", `${element.offsetHeight}px`));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
}

/**
 * The layout the viewer arranged on the canvas. `cards` is every card in the
 * phone's order, which a narrow page keeps; `items` says where each sits on a
 * computer. `keepSide` is Flow's: Up next and Payday stay in view.
 */
export function LayoutGrid({ items, cards, content, Card, keepSide = false }: { items: Placed[]; cards: CardId[]; content: Record<CardId, ReactNode>; Card: StandaloneCard; keepSide?: boolean }) {
  const side = useSideHeight();
  const kept = keepSide ? staysInView(items) : [];
  const foot = Math.max(...items.map(({ y, h }) => y + h));

  function cell({ id, x, y, w, h }: Placed) {
    const place = { "--column": x + 1, "--row": y + 1, "--width": w, "--height": h, "--order": cards.indexOf(id) } as CSSProperties;
    return <div key={id} data-cell={id} className={cn(styles.fill, styles.cell)} style={place}><Card id={id}>{content[id]}</Card></div>;
  }

  return <div className={styles.frame}>
    <div className={styles.grid}>
      {items.map((item) => {
        if (!kept.includes(item.id)) return cell(item);
        if (item.id !== kept[0]) return null;
        const place = { "--column": item.x + 1, "--row": item.y + 1, "--width": item.w, "--height": foot - item.y } as CSSProperties;
        return <aside key="side" aria-label="Upcoming work and pay" className={styles.side} style={place}>
          <div ref={side} className={styles.sideCards}>{items.filter(({ id }) => kept.includes(id)).map(cell)}</div>
        </aside>;
      })}
    </div>
  </div>;
}
