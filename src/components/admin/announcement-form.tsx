"use client";

import { useActionState, useEffect, useState } from "react";
import { Info, TriangleAlert } from "lucide-react";
import { clearAnnouncement, postAnnouncement } from "@/app/actions/admin";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { SubmitButton } from "@/components/ui/submit-button";
import { useToast } from "@/components/ui/toast-provider";
import { emptySavedFormState } from "@/lib/form-state";
import { cn } from "@/lib/utils";
import { Notice } from "./notice";
import styles from "./admin.module.css";

const LIMIT = 280;

/**
 * Write the notice on one side and see it on the other, at the top of a page,
 * where every user will. Keyed by the last successful post, so a success
 * remounts it empty instead of an effect clearing the fields.
 */
function Compose({ hasLive, problem }: { hasLive: boolean; problem: string }) {
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"info" | "warning">("info");

  return <>
    <div className={styles.write}>
      <h2 className={styles.title}>{hasLive ? "Replace it" : "Post an announcement"}</h2>
      <label className="field-label">
        <span>Message</span>
        <textarea name="message" required maxLength={LIMIT} rows={4} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="e.g. ShiftSentry will be down for maintenance tonight from 10 to 11 PM Central." className="field-textarea font-normal" />
        <small className={cn("block text-right text-xs font-normal tabular-nums", message.length > LIMIT - 20 ? "text-[var(--warning-ink)]" : "text-[var(--muted-foreground)]")}>{message.length} / {LIMIT}</small>
      </label>

      <div role="radiogroup" aria-label="Tone" className="flex flex-wrap gap-2">
        {(["info", "warning"] as const).map((value) => <label key={value} className={cn("press flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-[var(--primary-soft)] sm:min-h-10", tone === value ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary-ink)]" : "text-[var(--muted-foreground)] hover:bg-[var(--surface-subtle)]")}>
          <input type="radio" name="tone" value={value} checked={tone === value} onChange={() => setTone(value)} className="sr-only" />
          {value === "info" ? <Info className="size-4" aria-hidden="true" /> : <TriangleAlert className="size-4" aria-hidden="true" />}
          {value === "info" ? "Information" : "Warning"}
        </label>)}
      </div>

      {problem && <p role="alert" className={styles.problem}>{problem}</p>}
      <div className={`${styles.actRow} mt-auto pt-1`}>
        <p className={`${styles.small} flex-1 basis-48`}>{hasLive ? "Posting replaces the current announcement." : "Shown to every signed-in user until you clear it. Each person can dismiss it."}</p>
        <SubmitButton label="Post announcement" pendingLabel="Posting…" />
      </div>
    </div>

    <div aria-hidden="true" className={styles.proof}>
      <p className="text-sm font-semibold">Preview</p>
      <div className={styles.window}>
        <span className="mb-4 flex items-center justify-between"><span className={styles.ghost} style={{ width: "7rem", height: "1.25rem" }} /><span className={styles.ghost} style={{ width: "1.75rem", height: "1.75rem", borderRadius: "50%" }} /></span>
        <Notice message={message.trim()} tone={tone} hint="Your message appears here." />
        <span className="mt-4 grid gap-3 rounded-t-2xl border border-b-0 bg-[var(--card)] p-4 pb-8"><span className={styles.ghost} style={{ width: "45%", height: "0.75rem" }} /><span className={styles.ghost} style={{ width: "80%", height: "0.75rem" }} /><span className={styles.ghost} style={{ width: "65%", height: "0.75rem" }} /></span>
      </div>
    </div>
  </>;
}

/** Compose and post the banner, with a preview drawn exactly as users will see it. */
export function AnnouncementForm({ hasLive }: { hasLive: boolean }) {
  const [state, action] = useActionState(postAnnouncement, emptySavedFormState);
  const { toast } = useToast();
  useEffect(() => {
    if (state.savedAt) toast("Announcement posted");
  }, [state.savedAt, toast]);

  return <form action={action} className={`${styles.card} ${styles.flush} ${styles.compose}`}>
    <Compose key={state.savedAt ?? "new"} hasLive={hasLive} problem={state.message} />
  </form>;
}

export function ClearAnnouncement() {
  const [state, action] = useActionState(clearAnnouncement, emptySavedFormState);
  const { toast } = useToast();
  useEffect(() => {
    if (state.savedAt) toast("Announcement cleared");
  }, [state.savedAt, toast]);
  return <form action={action} className="grid justify-items-end gap-1">
    <ConfirmSubmit label="Clear" confirmLabel="Clear the announcement?" confirmActionLabel="Clear" detail="It stops showing for everyone on their next page load." variant="outline" />
    {state.message && <p role="alert" className="text-xs text-[var(--danger-ink)]">{state.message}</p>}
  </form>;
}
