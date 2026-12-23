import { emptySavedFormState, type SavedFormState } from "@/lib/form-state";

/**
 * The part of `useAutoSave` that decides what is sent and when, without React,
 * so `auto-saver.test.ts` can run it.
 *
 * It keeps the form as the server last had it (`saved`) and compares the page
 * with that. Only what differs is sent, so a tab opened yesterday cannot write
 * yesterday's pay rate back when someone changes the weekly limit in it. What
 * the server refused or never received still differs, which is what "unsaved"
 * means here.
 */

/** A form's values by input name. Several values under one name (ticked boxes) are kept in order. */
export type FormValues = Record<string, string>;

const SEPARATOR = "\u0000";

export const joinValues = (values: readonly string[]) => values.join(SEPARATOR);
export const splitValues = (value: string) => value.split(SEPARATOR);

export function formValues(form: FormData): FormValues {
  const values: FormValues = {};
  for (const name of new Set(form.keys())) values[name] = joinValues(form.getAll(name).map(String));
  return values;
}

export type PartialSave = {
  /** Sent with every save, and never a change by themselves: the row's id. */
  always?: readonly string[];
  /** Fields that only mean something together, like a pay schedule: one changed means all are sent. */
  groups?: readonly (readonly string[])[];
  /** Whether two spellings are one value ("18" and "18.00"). Exact text unless given. */
  same?: (name: string, left: string | undefined, right: string | undefined) => boolean;
};

const exactly = (_name: string, left: string | undefined, right: string | undefined) => left === right;

/** The fields that differ, a group counting as one. */
export function changedFields(now: FormValues, saved: FormValues, { always = [], groups = [], same = exactly }: PartialSave = {}): string[] {
  const differs = (name: string) => !always.includes(name) && !same(name, now[name], saved[name]);
  const changed = new Set([...new Set([...Object.keys(now), ...Object.keys(saved)])].filter(differs));
  for (const group of groups) if (group.some((name) => changed.has(name))) for (const name of group) if (name in now || name in saved) changed.add(name);
  return [...changed];
}

export type AutoSaveView = {
  state: SavedFormState;
  /** A save is on its way. */
  pending: boolean;
  /** A change waits for typing to pause, or for the save before it. */
  queued: boolean;
  /** The last save left something behind: a field was refused, or nothing arrived. */
  unsaved: boolean;
};

export const idleView: AutoSaveView = { state: emptySavedFormState, pending: false, queued: false, unsaved: false };

type AutoSaverOptions = {
  action: (previous: SavedFormState, form: FormData) => Promise<SavedFormState>;
  /** The whole form as it is now, or null once it has left the page. */
  read: () => FormData | null;
  onView: (view: AutoSaveView) => void;
  /** The form is gone and its last save failed: there is no field left to say so at. */
  onLeftBehind: (message: string) => void;
  /** What a call that threw means, or null when the page is already moving on (a redirect). */
  explain: (error: unknown) => SavedFormState | null;
  /** Without it every save sends the whole form. */
  partial?: PartialSave;
};

export type AutoSaver = ReturnType<typeof createAutoSaver>;

export function createAutoSaver({ action, read, onView, onLeftBehind, explain, partial }: AutoSaverOptions) {
  // The form as of its last change, for one that has left the page by the time
  // its waiting change is sent.
  let latest = read();
  const saved = latest ? formValues(latest) : {};
  let view = idleView;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let again = false;
  let closed = false;
  let round = 0;

  function show(next: Partial<AutoSaveView>) {
    view = { ...view, ...next };
    if (!closed) onView(view);
  }

  const now = () => (latest = (closed ? null : read()) ?? latest);
  const changes = (form: FormData | null) => (form ? changedFields(formValues(form), saved, partial) : []);

  async function save(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    // One at a time, so a slow save can never land after a newer one.
    if (running) { again = true; show({ queued: true }); return; }
    const form = now();
    const changed = changes(form);
    // Typed back to what is saved: nothing to send, and an old refusal no longer applies.
    if (!form || !changed.length) { show({ queued: false, unsaved: false, state: { ...emptySavedFormState, savedAt: view.unsaved ? null : view.state.savedAt } }); return; }

    const sent = new FormData();
    for (const [name, value] of form) if (!partial || changed.includes(name) || partial.always?.includes(name)) sent.append(name, value);
    const values = formValues(form);
    running = true;
    round += 1;
    show({ pending: true, queued: false });
    let state: SavedFormState | null;
    try { state = await action(emptySavedFormState, sent); } catch (error) { state = explain(error); }
    running = false;

    if (state) {
      const all = !state.message && !Object.keys(state.fieldErrors ?? {}).length;
      for (const name of state.saved ?? (all ? changed : [])) {
        if (name in values) saved[name] = values[name];
        else delete saved[name];
      }
      if (!all && closed && !again) onLeftBehind(state.message || Object.values(state.fieldErrors ?? {})[0] || "");
    }
    show({ pending: false, unsaved: changes(now()).length > 0, ...(state ? { state } : {}) });
    if (again) { again = false; await save(); }
  }

  return {
    /** After a change. Typing passes a pause, so a word is one save and not one per key. */
    schedule(delay: number) {
      now();
      show({ queued: true });
      clearTimeout(timer);
      timer = setTimeout(() => void save(), delay);
    },
    /** Sends a waiting change at once (on blur, on Enter). */
    flush() { if (timer !== undefined) void save(); },
    /** Sends again what the last save left behind. */
    retry() { void save(); },
    /** Marks a moment, for `adopt`. */
    round: () => round,
    /**
     * Takes in values that changed elsewhere since the form was filled, for the
     * fields nobody has touched here, and returns their names for the form to
     * show. Values read before a save that has since started (`since`) are out
     * of date and ignored. `busy` names a field someone is in right now.
     */
    adopt(fresh: FormValues, since: number, busy?: string): string[] {
      if (running || timer !== undefined || since !== round) return [];
      const form = now();
      const same = partial?.same ?? exactly;
      const touched = changes(form);
      const groupOf = (name: string) => partial?.groups?.find((group) => group.includes(name)) ?? [name];
      // Only this form's own fields: the address may answer for several.
      const known = Object.keys(fresh).filter((name) => !partial?.always?.includes(name) && groupOf(name).some((member) => member in saved));
      const fields = known.filter((name) => groupOf(name).some((member) => !same(member, fresh[member], saved[member])) && !groupOf(name).some((member) => touched.includes(member) || member === busy));
      for (const name of fields) for (const member of groupOf(name)) {
        if (member in fresh) saved[member] = fresh[member];
        else delete saved[member];
      }
      return fields;
    },
    /** The form is leaving the page: a waiting change goes out, and one under way finishes. */
    close() {
      if (timer !== undefined) now();
      closed = true;
      if (timer !== undefined) void save();
    },
  };
}
