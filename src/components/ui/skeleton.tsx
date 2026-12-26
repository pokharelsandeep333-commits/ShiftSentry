import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Placeholder block for a `loading.tsx` boundary. Purely decorative -- the
 * surrounding boundary is what screen readers announce -- so it is hidden from
 * the accessibility tree rather than read out as empty content.
 */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden className={cn("skeleton", className)} {...props} />;
}

/**
 * Text that never changes, as skeleton bars. The words are really there, only
 * see-through, so they wrap where the page's own do and take the same height at
 * every width: a bar of a guessed size does not, and the page jumps.
 */
export function SkeletonWords({ children }: { children: string }) {
  return <span aria-hidden className="skeleton box-decoration-clone !rounded-lg text-transparent select-none">{children}</span>;
}
