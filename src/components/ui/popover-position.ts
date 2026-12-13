"use client";

import { useCallback, useEffect, useRef } from "react";

/*
 * Placement for the pickers' floating panels (the calendar in DateField and the
 * time wheel in TimeField). A panel is absolutely positioned inside a
 * `position: relative` wrapper around its field, and is placed by writing its
 * offsets straight to the node from a ref callback, during commit, so it is
 * never painted in the wrong place first and never scrolls the page.
 */

/** Breathing room kept between the panel and the edge of the screen. */
const VIEWPORT_MARGIN = 8;
/** Space between the field and the panel. */
const PANEL_GAP = 8;

/**
 * Where the visible screen ends: the top of the phone's floating tab bar when
 * it is showing (it is `display: none` from `lg` up, so its height is then 0).
 * A modal dialog (the Settings window) is drawn over the bar, so inside one
 * the bar is not in the way.
 */
function viewportBottom(panel: HTMLElement) {
  if (panel.closest("dialog")) return window.innerHeight;
  const tabBar = document.querySelector(".app-tab-bar")?.getBoundingClientRect();
  return tabBar && tabBar.height > 0 ? tabBar.top : window.innerHeight;
}

/**
 * Open the panel where it fits without moving the page.
 *
 * Opening used to call `scrollIntoView` so the whole calendar was on screen,
 * which lifted the page whenever the field sat low (the shift editor's dates
 * usually do). Now the panel goes below the field when it fits there, above
 * when it fits there, and otherwise is slid up until its bottom clears the
 * screen edge, covering the field for as long as it is open. The page never
 * scrolls. Written straight to the node during commit, like the horizontal
 * clamp, so it is never painted in the wrong place first.
 */
export function placeVertically(panel: HTMLDivElement) {
  const anchor = panel.parentElement?.getBoundingClientRect();
  if (!anchor) return;
  const height = panel.offsetHeight;
  const { top: ceiling, bottom: floor } = visibleBand(panel);
  const bottom = floor - VIEWPORT_MARGIN;
  const upper = ceiling + VIEWPORT_MARGIN;
  // Candidate tops in screen coordinates: below the field, then above it.
  const below = anchor.bottom + PANEL_GAP;
  const above = anchor.top - PANEL_GAP - height;
  let screenTop = below + height <= bottom ? below : above >= upper ? above : bottom - height;
  // Whichever side was picked, keep the whole panel in the visible strip (a
  // field half under the phone's tab bar can otherwise push "above" too low).
  screenTop = Math.max(upper, Math.min(screenTop, bottom - height));
  panel.style.top = `${Math.round(screenTop - anchor.top)}px`;
}

/**
 * The strip of screen the panel can be seen in: the viewport, narrowed to the
 * nearest ancestor that clips its overflow. Inside the Settings window that is
 * the pane, which scrolls on its own; measured against the screen alone, the
 * panel's last row ended up below the pane's bottom edge, cut off.
 */
function visibleBand(panel: HTMLElement) {
  let top = 0;
  let bottom = viewportBottom(panel);
  for (let node = panel.parentElement?.parentElement; node && node !== document.body; node = node.parentElement) {
    if (getComputedStyle(node).overflowY === "visible") continue;
    const rect = node.getBoundingClientRect();
    top = Math.max(top, rect.top);
    bottom = Math.min(bottom, rect.bottom);
    break;
  }
  return { top, bottom };
}

/**
 * Pull the panel back inside the viewport.
 *
 * Its width is already capped at the screen width, but it is positioned against
 * the date field -- which on a phone sits about 50px in from the left edge, so a
 * left-aligned 21rem panel ran off the right. Width alone cannot express that:
 * CSS has no way to ask how far this element is from the edge of the screen.
 *
 * Written straight to the node rather than through state, so opening the
 * calendar does not re-render all 42 day buttons to move it, and called from a
 * ref callback, which runs during commit -- the panel is never painted in the
 * wrong place first.
 *
 * It adjusts the offset the panel is already anchored by rather than
 * translating it. A transform moves only what is painted: the layout box would
 * stay off-screen, the document would still report itself wider than the
 * viewport, and anything sized to that -- the fixed bottom bar -- would stretch
 * with it.
 */
export function clampToViewport(panel: HTMLDivElement | null, align: "left" | "right") {
  if (!panel) return;
  panel.style[align] = "";
  const rect = panel.getBoundingClientRect();
  const furthestLeft = document.documentElement.clientWidth - VIEWPORT_MARGIN - rect.width;
  const target = Math.max(VIEWPORT_MARGIN, Math.min(rect.left, furthestLeft));
  const shift = Math.round(target - rect.left);
  // Anchored by `right`, a leftward move is a larger right offset.
  if (shift) panel.style[align] = `${align === "right" ? -shift : shift}px`;
}

/**
 * A ref callback for an open panel that places it on mount and again when the
 * window resizes (a phone rotating changes the room around it).
 */
/**
 * Stacking for panels open at once (a calendar and a time wheel side by side):
 * the one opened or touched last sits on top where they meet.
 */
let topLayer = 50;
const raise = (event: Event) => { (event.currentTarget as HTMLElement).style.zIndex = String(++topLayer); };

/** Every picker panel open right now, so a new one can keep clear of them. */
const openPanels = new Set<HTMLDivElement>();

/**
 * Step a panel sideways off another open one. The calendar and the time wheel
 * are both 288px, wider than their fields on a roomy screen (the shift editor
 * at 1536px gives the date field 175px), so opened together they would
 * overlap. The panel opened second moves just past the first: toward the side
 * it already leans, else the other side, whichever fits on screen. With no
 * room either way (a phone), it stays put and the stacking above decides.
 */
export function stepAside(panel: HTMLDivElement, align: "left" | "right") {
  const me = panel.getBoundingClientRect();
  const screenRight = document.documentElement.clientWidth - VIEWPORT_MARGIN;
  for (const other of openPanels) {
    if (other === panel || !other.isConnected) continue;
    const them = other.getBoundingClientRect();
    if (me.right <= them.left || me.left >= them.right || me.bottom <= them.top || me.top >= them.bottom) continue;
    const rightOf = them.right + PANEL_GAP;
    const leftOf = them.left - PANEL_GAP - me.width;
    const fitsRight = rightOf + me.width <= screenRight;
    const fitsLeft = leftOf >= VIEWPORT_MARGIN;
    const leansRight = me.left + me.width / 2 >= them.left + them.width / 2;
    const target = leansRight && fitsRight ? rightOf : fitsLeft ? leftOf : fitsRight ? rightOf : null;
    if (target === null) return;
    const shift = Math.round(target - me.left);
    const current = parseFloat(panel.style[align] || "0");
    panel.style[align] = `${align === "right" ? current - shift : current + shift}px`;
    return;
  }
}

export function usePopoverPlacement(open: boolean, align: "left" | "right" = "left") {
  const panelRef = useRef<HTMLDivElement | null>(null);

  const attach = useCallback((panel: HTMLDivElement | null) => {
    if (panelRef.current) {
      panelRef.current.removeEventListener("pointerdown", raise);
      openPanels.delete(panelRef.current);
    }
    panelRef.current = panel;
    if (!panel) return;
    panel.style.zIndex = String(++topLayer);
    panel.addEventListener("pointerdown", raise);
    clampToViewport(panel, align);
    placeVertically(panel);
    stepAside(panel, align);
    openPanels.add(panel);
  }, [align]);

  useEffect(() => {
    if (!open) return;
    const replace = () => {
      if (!panelRef.current) return;
      clampToViewport(panelRef.current, align);
      placeVertically(panelRef.current);
      stepAside(panelRef.current, align);
    };
    window.addEventListener("resize", replace);
    return () => window.removeEventListener("resize", replace);
  }, [align, open]);

  return attach;
}
