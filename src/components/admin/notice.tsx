import { Info, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

/** The site banner as users see it (`AnnouncementBanner`), without the button that dismisses it. */
export function Notice({ message, tone, hint }: { message: string; tone: string; hint?: string }) {
  const warning = tone === "warning";
  const Icon = warning ? TriangleAlert : Info;
  return <div className={cn("flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm leading-6 transition-colors", warning ? "border-[color-mix(in_srgb,var(--warning)_45%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_12%,var(--card))]" : "border-[color-mix(in_srgb,var(--primary)_30%,var(--border))] bg-[var(--primary-soft)]")}>
    <Icon aria-hidden="true" className={cn("mt-1 size-4 shrink-0", warning ? "text-[var(--warning)]" : "text-[var(--primary)]")} />
    <p className="min-w-0 flex-1 whitespace-pre-line break-words">{message || <span className="text-[var(--muted-strong)]">{hint}</span>}</p>
  </div>;
}
