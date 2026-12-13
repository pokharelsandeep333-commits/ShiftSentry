"use client";

import { useActionState, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Check } from "lucide-react";
import { useSettingsFormDirty } from "@/components/settings/use-settings-form-dirty";
import { emptySavedFormState, type SavedFormState } from "@/lib/form-state";

type SaveAction = (previous: SavedFormState, formData: FormData) => Promise<SavedFormState>;

/** How long typing has to pause before a typed field saves. */
export const TYPING_PAUSE_MS = 800;
/**
 * A pick (radio, checkbox, select) saves almost at once. Not 0: a control that
 * keeps its value in a hidden input writes it on React's commit, after the
 * change event, and the save reads the form after that.
 */
export const PICK_DELAY_MS = 50;

/** For a form-wide onChange: typing waits for a pause, anything else is a pick. */
export function autoSaveDelayFor(target: EventTarget) {
  const typed = target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && !["checkbox", "radio"].includes(target.type));
  return typed ? TYPING_PAUSE_MS : PICK_DELAY_MS;
}

/**
 * Saves a Settings pane on change instead of behind a Save button.
 *
 * The form calls `schedule(delay)` after each change: 0 for a pick (a select, a
 * checkbox), a pause for typing, so a word is one save and not one per key.
 * `flush` sends a waiting change at once (on blur, on Enter). `read` builds the
 * whole form from the form's own latest values, because each action validates
 * and writes every field together; read it from a ref the change handler
 * updates, so a save fired right after a change never sees the old value.
 *
 * useActionState runs dispatches one after another, so overlapping saves land
 * in order and the last one wins. A change still waiting when the pane goes
 * away (leaving Settings) is sent straight to the action. Until a change is
 * saved the leave-page guard stays on, as it did for unsaved edits before.
 */
export function useAutoSave(action: SaveAction, read: () => FormData | null) {
  const [state, dispatch, pending] = useActionState(action, emptySavedFormState);
  const [, startTransition] = useTransition();
  const [queued, setQueued] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  // The form as of the last change, for a pane that is gone by the time its
  // waiting change is sent (a form read through its ref is detached by then).
  const snapshot = useRef<FormData | null>(null);
  const readRef = useRef(read);
  useEffect(() => { readRef.current = read; });

  const save = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    setQueued(false);
    const data = readRef.current();
    if (data) startTransition(() => dispatch(data));
  }, [dispatch]);

  const schedule = useCallback((delay: number) => {
    snapshot.current = readRef.current();
    setQueued(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(save, delay);
  }, [save]);

  const flush = useCallback(() => {
    if (timer.current !== undefined) save();
  }, [save]);

  useEffect(() => () => {
    if (timer.current === undefined) return;
    window.clearTimeout(timer.current);
    const data = readRef.current() ?? snapshot.current;
    if (data) void action(emptySavedFormState, data);
  }, [action]);

  useSettingsFormDirty(queued || pending);

  return { state, pending, queued, schedule, flush };
}

/**
 * Where the Save button was: "Saving…", then "Saved". Empty while idle (the
 * owner didn't want a standing "saves automatically" note). Errors show at
 * their fields.
 */
export function AutoSaveStatus({ state, pending, queued }: { state: SavedFormState; pending: boolean; queued: boolean }) {
  const saved = !pending && !queued && !state.message && !state.fieldErrors && state.savedAt !== null;
  return <p role="status" className="flex min-h-5 items-center justify-end gap-1.5 text-sm text-[var(--muted-foreground)]">
    {pending ? "Saving…"
      : saved ? <><Check className="size-4 text-[var(--success)]" strokeWidth={2.5} aria-hidden="true" /><span className="font-medium text-[var(--success)]">Saved</span></>
      : null}
  </p>;
}
