"use client";

import { useSyncExternalStore } from "react";
import { Info, TriangleAlert, X } from "lucide-react";
import { dismissedAnnouncement, dismissedAnnouncementCss } from "@/lib/dismissed-announcement";
import { cn } from "@/lib/utils";

/**
 * The site-wide notice an admin posts, at the top of every signed-in page.
 *
 * The server cannot read whether this device dismissed it, so it always draws
 * it, and the page bootstrap marks a dismissed one before the first paint for
 * the style here to hide. When it was drawn only after hydration, it pushed
 * down a page people were already reading. Its text is rendered as text;
 * nothing in it is parsed as markup or links.
 */
export function AnnouncementBanner({ id, message, tone }: { id: string; message: string; tone: "info" | "warning" }) {
  const dismissed = useSyncExternalStore(dismissedAnnouncement.subscribe, dismissedAnnouncement.read, dismissedAnnouncement.serverSnapshot);
  if (dismissed === id) return null;
  const warning = tone === "warning";
  const Icon = warning ? TriangleAlert : Info;

  return <section aria-label="Announcement" data-announcement="" className={cn(
    "mb-6 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm leading-6",
    warning
      ? "border-[color-mix(in_srgb,var(--warning)_45%,var(--border))] bg-[color-mix(in_srgb,var(--warning)_12%,var(--card))]"
      : "border-[color-mix(in_srgb,var(--primary)_30%,var(--border))] bg-[var(--primary-soft)]",
  )}>
    <style dangerouslySetInnerHTML={{ __html: dismissedAnnouncementCss(id) }} />
    <Icon className={cn("mt-1 size-4 shrink-0", warning ? "text-[var(--warning)]" : "text-[var(--primary)]")} aria-hidden="true" />
    <p className="min-w-0 flex-1 whitespace-pre-line break-words">{message}</p>
    <button type="button" onClick={() => dismissedAnnouncement.write(id)} aria-label="Dismiss announcement" className="-mr-1.5 -my-1.5 grid size-11 shrink-0 place-items-center rounded-full text-[var(--muted-foreground)] outline-none hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] focus-visible:ring-4 focus-visible:ring-[var(--primary-soft)] sm:my-0 sm:size-9">
      <X className="size-4" />
    </button>
  </section>;
}
