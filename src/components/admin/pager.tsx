import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { PickLink } from "@/components/ui/intent-link";

/** Where a long list is, and the way to the rows before and after. */
export function Pager({ position, back, onward }: { position: string; back: { href: string; label: string } | null; onward: { href: string; label: string } | null }) {
  const look = buttonVariants({ variant: "outline", size: "sm" });
  return <nav aria-label="Pages" className="mt-1 flex min-h-11 items-center justify-between gap-3 text-sm text-[var(--muted-foreground)] sm:min-h-8">
    <span className="tabular-nums">{position}</span>
    <span className="flex gap-2 text-[var(--foreground)]">
      {back && <PickLink href={back.href} className={look}><ChevronLeft className="size-4" aria-hidden="true" />{back.label}</PickLink>}
      {onward && <PickLink href={onward.href} className={look}>{onward.label}<ChevronRight className="size-4" aria-hidden="true" /></PickLink>}
    </span>
  </nav>;
}
