import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A label over its control, with a hint under it. `labelFor` names a native input; `labelId` is for a group. */
export function CardField({ label, labelFor, labelId, hint, hintId, children }: { label: string; labelFor?: string; labelId?: string; hint?: ReactNode; hintId?: string; children: ReactNode }) {
  return <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-1.5">
    {labelFor ? <label htmlFor={labelFor} className="text-sm font-semibold">{label}</label> : <p id={labelId} className="text-sm font-semibold">{label}</p>}
    {children}
    {hint && <p id={hintId} className="text-[13px] leading-5 text-[var(--muted-foreground)]">{hint}</p>}
  </div>;
}

/** A unit or currency mark inside a field, e.g. "hours" or "%". The input needs room for it (`pr-*` / `pl-*`). */
export function FieldAffix({ side = "right", children }: { side?: "left" | "right"; children: ReactNode }) {
  return <span aria-hidden="true" className={cn("pointer-events-none absolute inset-y-0 flex items-center text-sm text-[var(--muted-foreground)]", side === "right" ? "right-3.5" : "left-3.5")}>{children}</span>;
}
