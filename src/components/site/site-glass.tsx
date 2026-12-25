"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { openGlass } from "./glass";

const LIGHT = { right: [0.72, 0.5], middle: [0.5, 0.5] } as const;

/**
 * The striped glass (`glass.ts`), filling its positioned parent. `light` is
 * where the brightest light sits behind it, as a share of the width and the
 * height, from the bottom left. `is-fixed` pins it to the window, behind the page.
 */
export function SiteGlass({ light = "right", className }: { light?: "right" | "middle" | readonly [number, number]; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [x, y] = typeof light === "string" ? LIGHT[light] : light;
  useEffect(() => {
    const glass = host.current && openGlass(host.current, x, y);
    return () => glass?.close();
  }, [x, y]);
  return <div ref={host} aria-hidden="true" className={cn("glass", className)} />;
}
