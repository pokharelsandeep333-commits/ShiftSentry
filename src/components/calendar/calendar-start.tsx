"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { FirstJobOrShift } from "@/components/first-step";
import styles from "@/components/first-step.module.css";

/** The first step on the calendar of an account with no shift yet. The grid is there to be looked at, so it can be closed. */
export function CalendarStart({ job, from }: { job: { id: string; name: string; color: string } | undefined; from: string }) {
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  return <div className={styles.floating}>
    <FirstJobOrShift job={job} from={from} />
    <button type="button" aria-label="Close" title="Close" onClick={() => setClosed(true)} className={styles.floatingClose}><X className="size-4" aria-hidden="true" /></button>
  </div>;
}
