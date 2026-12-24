import type { PointerEvent, Ref } from "react";
import { Minus, Monitor, Plus, Redo2, RotateCcw, Smartphone, Undo2 } from "lucide-react";
import { CARD_LOOK } from "@/components/dashboard/card-look";
import { Button, PendingLabel } from "@/components/ui/button";
import type { CardId } from "@/lib/display-preferences";
import { cn } from "@/lib/utils";
import type { CanvasView, LayoutCanvasProps } from "./layout-canvas";
import styles from "./canvas.module.css";

const ZOOMS = [0.4, 0.5, 0.6, 0.75, 0.9, 1];

/** What is being done, how it is looked at, and the way out, saved or not. */
export function CanvasHeader({ design, view, onView, zoom, onZoom, widest, hint, notice, onClose, changed, canUndo, canRedo, onUndo, onRedo, saving, problem, onSave }: Pick<LayoutCanvasProps, "changed" | "canUndo" | "canRedo" | "onUndo" | "onRedo" | "saving" | "problem" | "onSave"> & {
  /** The name of the design being arranged. */
  design: string;
  view: CanvasView;
  onView?: (view: CanvasView) => void;
  zoom: number;
  onZoom: (zoom: number) => void;
  /** The most that fits the window's width. */
  widest: number;
  hint: string;
  notice: string;
  onClose: () => void;
}) {
  const smaller = ZOOMS.findLast((step) => step < zoom - 0.01);
  const larger = zoom < widest - 0.01 ? Math.min(ZOOMS.find((step) => step > zoom + 0.01) ?? 1, widest) : undefined;
  return <header className={styles.header}>
    <div className={styles.heading}>
      <h2 id="canvas-title" className="text-base font-semibold leading-tight tracking-[-0.01em] sm:text-lg">Arrange {design}</h2>
      {problem ? <p role="alert" className="text-sm font-medium text-[var(--danger)]">{problem}</p> : <p className="text-xs text-[var(--muted-strong)] sm:text-sm">{hint}</p>}
      <p className="sr-only" role="status">{notice}</p>
    </div>
    <div className={styles.tools}>
      {onView && <div role="group" aria-label="Layout for" className={styles.switch}>
        <button type="button" aria-pressed={view === "computer"} onClick={() => onView("computer")}><Monitor aria-hidden="true" />Computer</button>
        <button type="button" aria-pressed={view === "phone"} onClick={() => onView("phone")}><Smartphone aria-hidden="true" />Phone</button>
      </div>}
      <div role="group" aria-label="Zoom" className={cn(styles.group, styles.zoom)}>
        <button type="button" aria-label="Zoom out" title="Zoom out" disabled={!smaller} onClick={() => smaller && onZoom(smaller)}><Minus aria-hidden="true" /></button>
        <span className="tabular-nums" aria-live="polite">{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="Zoom in" title="Zoom in" disabled={!larger} onClick={() => larger && onZoom(larger)}><Plus aria-hidden="true" /></button>
      </div>
      <div className={styles.group}>
        <button type="button" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!canUndo || saving} onClick={onUndo}><Undo2 aria-hidden="true" /></button>
        <button type="button" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo || saving} onClick={onRedo}><Redo2 aria-hidden="true" /></button>
      </div>
    </div>
    <div className={styles.finish}>
      <Button variant="outline" size="sm" className="sm:h-10 sm:px-4 sm:text-sm" disabled={saving} onClick={onClose}>{changed ? "Cancel" : "Close"}</Button>
      <Button size="sm" className="sm:h-10 sm:px-4 sm:text-sm" disabled={!changed || saving} onClick={onSave}><PendingLabel pending={saving} label="Save" pendingLabel="Saving" /></Button>
    </div>
  </header>;
}

/** The cards that aren't on the Overview. Dragged or tapped on to it, and a card dropped here is hidden. */
export function CanvasDock({ ref, design, hidden, live, canHide, onReset, onPress, pointer, onShow }: {
  ref: Ref<HTMLDivElement>;
  design: string;
  hidden: CardId[];
  live: { id: CardId; over: "canvas" | "dock"; resizing: boolean; fromDock: boolean } | null;
  canHide: boolean;
  onReset?: () => void;
  onPress: (event: PointerEvent<HTMLElement>, id: CardId) => void;
  pointer: { onPointerMove: (event: PointerEvent) => void; onPointerUp: (event: PointerEvent) => void; onPointerCancel: () => void; onLostPointerCapture: () => void };
  onShow: (id: CardId) => void;
}) {
  const hiding = live && !live.resizing && !live.fromDock;
  return <div ref={ref} className={styles.dock} data-hiding={hiding ? (live.over === "dock" ? "over" : "") : undefined}>
    {hiding && <p className={styles.dropHere}>{canHide ? live.over === "dock" ? `Let go to hide ${CARD_LOOK[live.id].name}` : "Drop here to hide" : "Overview keeps at least one card"}</p>}
    <div className={styles.dockRow}>
      <p className={styles.dockLabel}>{hidden.length ? "Hidden cards" : "Every card is on your Overview"}</p>
      {hidden.length > 0 && <ul className={styles.chips} aria-label="Hidden cards">{hidden.map((id) => {
        const { name, Icon } = CARD_LOOK[id];
        return <li key={id}><button type="button" className={styles.chip} data-taken={live?.id === id || undefined} aria-label={`Add ${name}`} title="Drag onto the canvas, or click to add"
          onPointerDown={(event) => onPress(event, id)} {...pointer} onClick={() => onShow(id)}>
          <Icon aria-hidden="true" />{name}<Plus aria-hidden="true" className={styles.chipPlus} />
        </button></li>;
      })}</ul>}
      <Button variant="ghost" size="sm" className="ml-auto shrink-0" disabled={!onReset} onClick={onReset}><RotateCcw aria-hidden="true" className="size-4" /><span className="max-sm:sr-only">Reset {design}</span></Button>
    </div>
  </div>;
}

/** Asked only when something was changed. */
export function LeaveDialog({ ref, onLeave }: { ref: Ref<HTMLDialogElement>; onLeave: () => void }) {
  return <dialog ref={ref} aria-labelledby="canvas-leave" className="dialog-pop m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border bg-[var(--card)] p-5 text-[var(--foreground)] shadow-2xl">
    <h3 id="canvas-leave" className="text-lg font-semibold">Discard your changes?</h3>
    <p className="mt-1 text-sm text-[var(--muted-strong)]">Your Overview stays as it was before you opened this.</p>
    <form method="dialog" className="mt-5 flex justify-end gap-2">
      <Button variant="outline">Keep editing</Button>
      <Button type="button" variant="danger" onClick={onLeave}>Discard</Button>
    </form>
  </dialog>;
}
