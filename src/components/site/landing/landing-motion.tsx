"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { accentPreference, applyAccent } from "@/lib/accent";

/**
 * Starts the landing's motion once it has hydrated, and takes it apart when the
 * visitor leaves. The motion, ScrollCraft and the smooth scroll are chunks of
 * their own, so none of them is in the first scripts the page evaluates. If one
 * fails to load, the page stays as the server sent it.
 */
export function LandingMotion() {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = marker.current?.closest<HTMLElement>(".site-landing");
    if (!root) return;
    let left = false;
    let stop: (() => void) | undefined;
    Promise.all([import("./motion"), import("lenis"), import("@/vendor/scrollcraft/scrollcraft.js")])
      .then(([{ startLanding }, { default: Lenis }]) => { if (!left) stop = startLanding(root, Lenis); })
      .catch(() => undefined);
    return () => { left = true; stop?.(); };
  }, []);
  // The color a visitor tried is gone by the time the next page is drawn, so that page opens in the saved one.
  useLayoutEffect(() => () => applyAccent(accentPreference.read()), []);
  return <span ref={marker} hidden />;
}
