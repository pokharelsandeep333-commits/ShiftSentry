"use client";

import { createContext, use, useEffect, type ReactNode } from "react";
import type { PublicDesign } from "@/lib/public-design-memory";

const Frame = createContext<PublicDesign | null>(null);

/** Tells the pages inside which of the two public designs their shared layout was drawn in. */
export function DrawnWith({ design, children }: { design: PublicDesign; children: ReactNode }) {
  return <Frame value={design}>{children}</Frame>;
}

/**
 * A layout stays while you move between its pages. If an admin switches the
 * design meanwhile, the next page arrives in the other one, without its frame
 * or with two. Loading it afresh gives both the same design.
 */
export function NeedsDesign({ design }: { design: PublicDesign }) {
  const frame = use(Frame);
  const mixed = frame !== null && frame !== design;
  useEffect(() => { if (mixed) window.location.reload(); }, [mixed]);
  return null;
}
