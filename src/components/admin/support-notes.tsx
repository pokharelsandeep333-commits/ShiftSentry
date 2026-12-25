"use client";

import { useActionState, useEffect, useRef } from "react";
import { addSupportNote, deleteSupportNote } from "@/app/actions/admin";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { SubmitButton } from "@/components/ui/submit-button";
import { useToast } from "@/components/ui/toast-provider";
import { emptySavedFormState } from "@/lib/form-state";
import styles from "./admin.module.css";

export type SupportNote = { id: string; body: string; author: string | null; createdAt: string };

function DeleteNote({ noteId }: { noteId: string }) {
  const [state, action] = useActionState(deleteSupportNote, emptySavedFormState);
  return <form action={action} className="shrink-0">
    <input type="hidden" name="noteId" value={noteId} />
    <ConfirmSubmit label="Delete" confirmLabel="Delete this note?" detail="It is removed for every admin, and from the account's data download." />
    {state.message && <p role="alert" className="mt-1 text-xs text-[var(--danger-ink)]">{state.message}</p>}
  </form>;
}

/**
 * Admin-only notes on an account, newest first. Personal data about the
 * account holder: it is in their data download (without who wrote it) and is
 * deleted with the account, which the hint under the box says before anything
 * is written.
 */
export function SupportNotes({ userId, notes }: { userId: string; notes: SupportNote[] }) {
  const [state, action] = useActionState(addSupportNote, emptySavedFormState);
  const form = useRef<HTMLFormElement>(null);
  const { toast } = useToast();
  useEffect(() => {
    if (!state.savedAt) return;
    form.current?.reset();
    toast("Note added");
  }, [state.savedAt, toast]);

  return <div className="mt-4">
    <form ref={form} action={action} className="grid gap-3">
      <input type="hidden" name="userId" value={userId} />
      <label className="field-label">
        <span className="sr-only">New note</span>
        <textarea name="body" required maxLength={2000} rows={3} placeholder="What should the next admin know? e.g. emailed on 10/16 about a missing shift." className="field-textarea !min-h-24 font-normal" />
      </label>
      {state.message && <p role="alert" className={styles.problem}>{state.message}</p>}
      <div className={styles.actRow}>
        <p className={`${styles.small} flex-1 basis-72`}>Only admins see notes here, but the account holder gets them in their data download, and they are deleted with the account. Write facts, not opinions.</p>
        <SubmitButton label="Add note" pendingLabel="Adding…" />
      </div>
    </form>

    {notes.length > 0 && <ol className={`${styles.plain} !mt-5`}>
      {notes.map((note) => <li key={note.id} className={styles.note}>
        <div className="min-w-0 flex-1">
          <p className="whitespace-pre-wrap break-words text-sm leading-6">{note.body}</p>
          <p className={`${styles.small} mt-1 wrap-anywhere`}>{note.author ?? "A former admin"}, {note.createdAt}</p>
        </div>
        <DeleteNote noteId={note.id} />
      </li>)}
    </ol>}
  </div>;
}
