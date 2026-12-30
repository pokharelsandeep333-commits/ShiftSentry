import { Skeleton } from "@/components/ui/skeleton";
import styles from "./shift-deck.module.css";

/** Three older weeks behind this one, and the next at the foot. */
const PLACES = [3, 2, 1, 0, -1];

/** The bar and a few cards, on the spots the page draws them, so nothing jumps when it arrives. */
export function DeckSkeleton() {
  return <div aria-busy="true" aria-live="polite" className="deck-page">
    <span className="sr-only">Loading shifts</span>
    <div className={styles.bar}>
      <Skeleton className="h-[42px] w-[17rem] rounded-[13px] max-[760px]:h-[46px] max-[760px]:!flex-1" />
      <Skeleton className="h-[42px] w-52 rounded-[13px] max-[760px]:hidden" />
      <Skeleton className="ml-auto h-[42px] w-28 rounded-[13px] max-[760px]:h-11 max-[760px]:w-22" />
    </div>
    <div className={styles.stage} data-still="" style={{ "--cards": 3 } as React.CSSProperties}>
      <div className={styles.scene}>{PLACES.map((place) => <div key={place} className={styles.card} data-behind={place} data-front={place === 0 ? "" : undefined} style={{ "--behind": place } as React.CSSProperties}>
        {place === 0 && <div className={styles.face}>
          <div className="flex h-[var(--large-head)] items-center gap-4 px-6 max-[760px]:px-4">
            <div className="flex-1"><Skeleton className="h-7 w-36 max-w-full" /><Skeleton className="mt-2 h-3.5 w-52 max-w-full" /></div>
            <Skeleton className="h-9 w-28 max-[760px]:h-7 max-[760px]:w-20" />
          </div>
          <div className="border-t border-[var(--border)] px-6 pt-[52px] max-[760px]:px-4">{[0, 1, 2].map((row) => <div key={row} className="flex h-[calc(var(--row)+7px)] items-center gap-5">
            <Skeleton className="h-11 w-[46px] shrink-0 rounded-xl" />
            <Skeleton className="h-4 w-44 max-w-full" />
            <Skeleton className="ml-auto h-4 w-16 shrink-0" />
          </div>)}</div>
        </div>}
      </div>)}</div>
    </div>
  </div>;
}
