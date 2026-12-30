"use client";

import { useCallback, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { useDisplay } from "@/components/display-provider";
import { usePopoverPlacement } from "@/components/ui/popover-position";
import { useDismissable } from "@/components/ui/use-dismissable";
import type { SyncIssue } from "@/lib/google-sync-plan";
import styles from "./shift-deck.module.css";

/**
 * Google sync's refusals, beside the page's name. The same list the Calendar
 * page shows: each is the user's own job, times and the reason the database
 * gave. Every sync replaces it, so it clears itself once the cause is fixed.
 */
export function SyncIssuesNotice({ issues, timeZone }: { issues: SyncIssue[]; timeZone: string }) {
  const display = useDisplay();
  const root = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const place = usePopoverPlacement(open);
  const close = useCallback((restoreFocus: boolean) => { setOpen(false); if (restoreFocus) button.current?.focus(); }, []);
  useDismissable(open, root, close);
  if (!issues.length) return null;
  return <div ref={root} className={styles.issues}>
    <button ref={button} type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}><TriangleAlert aria-hidden="true" /><span>{issues.length === 1 ? "1 event" : `${issues.length} events`}<span> not added</span></span></button>
    {open && <div ref={place} role="dialog" aria-label="Google events that could not be added">
      <b>Google sync couldn&apos;t add {issues.length === 1 ? "this event" : "these events"}</b>
      <ul>{issues.map((issue, index) => <li key={index}><span>{issue.jobName}</span> · {display.stamp(issue.startsAt, timeZone, "EEE, MMM d, h:mm a")} · {issue.reason}</li>)}</ul>
      <p>Fix the limit or overlap, or add the shift yourself. The list updates on the next sync.</p>
    </div>}
  </div>;
}
