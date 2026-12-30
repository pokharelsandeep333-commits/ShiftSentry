"use client";

import { useEffect, useState, type ComponentType } from "react";
import { wasYearMet } from "@/components/year/year-met";
import type { YearDots } from "@/lib/year-story";

type Window = ComponentType<{ story: YearDots; onClosed: () => void }>;

/**
 * Opens the Overview with a finished year, once (`YearNoticeWindow`). It is
 * fetched here, so the Overview carries none of it the rest of the year, and a
 * failed fetch leaves the page as it is. It waits for a tab someone is looking
 * at, and never covers a window they have opened meanwhile.
 */
export function YearNotice({ story }: { story: YearDots }) {
  const [Shown, setShown] = useState<Window | null>(null);
  const { year } = story;
  useEffect(() => {
    if (wasYearMet(year)) return;
    let live = true;
    const open = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", open);
      import("@/components/year/year-notice-window").then(({ YearNoticeWindow }) => {
        if (live && !document.querySelector("dialog[open]")) setShown(() => YearNoticeWindow);
      }).catch(() => {});
    };
    document.addEventListener("visibilitychange", open);
    open();
    return () => { live = false; document.removeEventListener("visibilitychange", open); };
  }, [year]);
  return Shown && <Shown story={story} onClosed={() => setShown(null)} />;
}
