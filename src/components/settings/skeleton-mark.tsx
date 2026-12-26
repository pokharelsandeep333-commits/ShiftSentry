"use client";

import { useLayoutEffect } from "react";

let cameAt = 0;
let leftAt = -Infinity;

/**
 * Rendered by the Settings skeleton, to note when it is on screen. The skeleton
 * plays the opening, and the window that takes its place carries on from there
 * instead of playing it again.
 */
export function SkeletonMark() {
  useLayoutEffect(() => {
    cameAt = performance.now();
    return () => { leftAt = performance.now(); };
  }, []);
  return null;
}

/** How much of the opening the skeleton has just shown, in milliseconds; 0 when there was none. */
export function openingShown() {
  return performance.now() - leftAt < 200 ? leftAt - cameAt : 0;
}
