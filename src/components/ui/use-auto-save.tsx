"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { useSettingsFormDirty } from "@/components/settings/use-settings-form-dirty";
import { useToast } from "@/components/ui/toast-provider";
import { createAutoSaver, idleView, type AutoSaver, type AutoSaveView, type FormValues, type PartialSave } from "@/lib/auto-saver";
import type { SavedFormState } from "@/lib/form-state";
import { saveFailure } from "@/lib/save-failure";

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

type AutoSaveOptions = PartialSave & {
  /** Where the same values can be read fresh (a signed-in GET route, answered as `{ status, values }`). */
  latest: string;
  /** Shows values changed in another tab or on another device. `names` are the fields to update. */
  onLatest: (names: string[], values: FormValues) => void;
};

/**
 * Saves a Settings pane on change instead of behind a Save button.
 *
 * The form calls `schedule(delay)` after each change: 0 for a pick (a select, a
 * checkbox), a pause for typing. `flush` sends a waiting change at once (on
 * blur, on Enter). `read` builds the whole form from its own latest values;
 * read it from a ref the change handler updates, so a save fired right after a
 * change never sees the old value. With `options` only the changed fields are
 * sent, and coming back to the tab brings in what changed elsewhere; the
 * action must then save the fields it is given and leave the rest alone.
 *
 * The rules are in `auto-saver.ts`. The action is called directly and not in a
 * transition: React holds every other transition until an async one ends, so a
 * slow save would keep the page from changing. A save under way when the pane
 * goes away finishes by itself, one still waiting is sent, and a toast says so
 * if either fails.
 */
export function useAutoSave(action: SaveAction, read: () => FormData | null, options?: AutoSaveOptions) {
  const { toast } = useToast();
  const [view, setView] = useState<AutoSaveView>(idleView);
  const saver = useRef<AutoSaver | null>(null);
  const current = useRef({ read, options, toast });
  useEffect(() => { current.current = { read, options, toast }; });

  const partial = Boolean(options);
  useEffect(() => {
    const made = createAutoSaver({
      action,
      read: () => current.current.read(),
      onView: setView,
      onLeftBehind: (message) => current.current.toast(`Your last change wasn't saved. ${message}`),
      explain: (error) => {
        try { return { ...saveFailure(error), savedAt: null }; } catch { return null; }
      },
      partial: partial ? {
        always: current.current.options?.always,
        groups: current.current.options?.groups,
        same: current.current.options?.same,
      } : undefined,
    });
    saver.current = made;
    return () => made.close();
  }, [action, partial]);

  const schedule = useCallback((delay: number) => saver.current?.schedule(delay), []);
  const flush = useCallback(() => saver.current?.flush(), []);
  const retry = useCallback(() => saver.current?.retry(), []);

  // The connection is back: send what never arrived.
  const canRetry = Boolean(view.state.retry) && view.unsaved;
  useEffect(() => {
    if (!canRetry) return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [canRetry, retry]);

  const url = options?.latest;
  useEffect(() => {
    if (!url) return;
    let gone = false;
    async function check() {
      if (document.visibilityState !== "visible") return;
      const since = saver.current?.round() ?? 0;
      const values = await readLatest(url!);
      if (gone || !values) return;
      const focused = document.activeElement;
      const names = saver.current?.adopt(values, since, focused instanceof HTMLInputElement ? focused.name : undefined) ?? [];
      if (names.length) current.current.options?.onLatest(names, values);
    }
    const onReturn = () => void check();
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [url]);

  useSettingsFormDirty(view.queued || view.pending || view.unsaved, view.unsaved);

  return { ...view, schedule, flush, retry };
}

/** Coming back fires two events, and Settings has several panes on one address: they share one request. */
const LATEST_FRESH_MS = 2_000;
let shared: { url: string; at: number; values: Promise<FormValues | null> } | null = null;

function readLatest(url: string) {
  if (!shared || shared.url !== url || Date.now() - shared.at > LATEST_FRESH_MS) {
    shared = { url, at: Date.now(), values: fetch(url, { cache: "no-store" })
      .then(async (response) => {
        const reply = response.ok ? await response.json() as { status: string; values: FormValues } : null;
        return reply?.status === "ok" ? reply.values : null;
      })
      // Offline or signed out: the page keeps what it shows.
      .catch(() => null) };
  }
  return shared.values;
}

type SaveStatus = { state: SavedFormState; pending: boolean; queued: boolean };

/**
 * Where the Save button was: "Saving…", then "Saved". Empty while idle (the
 * owner didn't want a standing "saves automatically" note). Errors show at
 * their fields, and the line then says that the others were saved.
 */
export function AutoSaveStatus({ state, pending, queued }: SaveStatus) {
  const saved = !pending && !queued && !state.message && state.savedAt !== null;
  return <p role="status" className="flex min-h-5 items-center justify-end gap-1.5 text-sm text-[var(--muted-foreground)]">
    {pending ? "Saving…"
      : saved && state.fieldErrors ? "Everything else is saved"
      : saved ? <><Check className="size-4 text-[var(--success)]" strokeWidth={2.5} aria-hidden="true" /><span className="font-medium text-[var(--success)]">Saved</span></>
      : null}
  </p>;
}

/** The message no field owns, with a way to send the same save again when it never arrived. */
export function AutoSaveProblem({ state, pending, retry }: Pick<SaveStatus, "state" | "pending"> & { retry: () => void }) {
  if (!state.message) return null;
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-[color-mix(in_srgb,var(--danger)_35%,var(--border))] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-sm font-medium text-[var(--danger-ink)]">
    <p className="min-w-0 py-0.5">{state.message}</p>
    {state.retry && <button type="button" onClick={retry} disabled={pending} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4 disabled:opacity-60 sm:min-h-7">Try again</button>}
  </div>;
}
