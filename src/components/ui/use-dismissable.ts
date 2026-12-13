"use client";

import { useEffect, type RefObject } from "react";

/**
 * Closes a popover on an outside press or Escape. Both pickers dismiss without
 * discarding: every choice is already committed by the time the panel closes,
 * so clicking away can never silently revert a selection.
 *
 * The date and time pickers stay open side by side (owner's request,
 * 2026-12-13): a root marked `data-picker` does not count as "outside" for
 * another marked root, so opening the time wheel leaves the calendar open.
 * A press anywhere else closes both. Escape closes the picker holding focus,
 * or every open one when focus is in none of them.
 */
const PICKER = "[data-picker]";

export function useDismissable(open: boolean, rootRef: RefObject<HTMLElement | null>, onDismiss: (restoreFocus: boolean) => void) {
  useEffect(() => {
    if (!open) return;

    function closeOnOutsidePress(event: PointerEvent) {
      if (!(event.target instanceof Element) || rootRef.current?.contains(event.target)) return;
      if (rootRef.current?.matches(PICKER) && event.target.closest(PICKER)) return;
      onDismiss(false);
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      const focusedPicker = document.activeElement?.closest(PICKER);
      if (rootRef.current?.matches(PICKER) && focusedPicker && focusedPicker !== rootRef.current) return;
      event.preventDefault();
      onDismiss(true);
    }

    document.addEventListener("pointerdown", closeOnOutsidePress);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePress);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [onDismiss, open, rootRef]);
}
