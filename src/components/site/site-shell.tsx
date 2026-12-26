import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import "./site.css";

/**
 * The one wrapper of every page in the new public design. Its class, `site`,
 * is what all of the design's styles hang from (`site.css`), and it carries the
 * design's variables, so a page outside it is never touched.
 */
export function SiteShell({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("site", className)}>{children}</div>;
}
