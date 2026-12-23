/** How long Undo stays after a shift is deleted. */
export const UNDO_MS = 8000;

/** `series`: every upcoming shift of the same repeating Google event goes with it. */
export type ShiftDeletion = { id: string; series: boolean };
/** `held`: Undo still works. `sent`: it has been asked for, or is done. */
export type DeletionState = "held" | "sent";

type Held = { deletion: ShiftDeletion; timer: ReturnType<typeof setTimeout>; onSend: () => void };

/**
 * Deletes that can still be taken back. The database prices a shift from its
 * job's current rate when it is added, so a deleted shift cannot be put back
 * as it was: after a raise it would return worth more. Undo therefore holds
 * the delete for a few seconds instead of reversing one, and nothing has
 * happened to the shift until then.
 *
 * `flush` sends everything still held. The page calls it when the viewer moves
 * on or closes the tab, so a delete never depends on staying to watch it.
 * A shift that was deleted stays marked, because a page drawn earlier may
 * still list it; one that could not be deleted is unmarked again.
 */
export function createDeletionQueue(send: (deletion: ShiftDeletion) => Promise<boolean>, settled: (deletion: ShiftDeletion, deleted: boolean) => void, wait = UNDO_MS) {
  const held = new Map<string, Held>();
  const listeners = new Set<() => void>();
  let states: ReadonlyMap<string, DeletionState> = new Map();

  function mark(id: string, state: DeletionState | null) {
    const next = new Map(states);
    if (state) next.set(id, state);
    else next.delete(id);
    states = next;
    listeners.forEach((listener) => listener());
  }

  async function commit(id: string) {
    const entry = held.get(id);
    if (!entry) return;
    held.delete(id);
    clearTimeout(entry.timer);
    entry.onSend();
    mark(id, "sent");
    const deleted = await send(entry.deletion).catch(() => false);
    if (!deleted) mark(id, null);
    settled(entry.deletion, deleted);
  }

  return {
    /** Starts the wait. `onSend` runs when Undo stops being possible. */
    hold(deletion: ShiftDeletion, onSend: () => void) {
      if (states.has(deletion.id)) return;
      held.set(deletion.id, { deletion, timer: setTimeout(() => void commit(deletion.id), wait), onSend });
      mark(deletion.id, "held");
    },
    /** False when it was too late. */
    undo(id: string) {
      const entry = held.get(id);
      if (!entry) return false;
      held.delete(id);
      clearTimeout(entry.timer);
      mark(id, null);
      return true;
    },
    flush: () => Promise.all([...held.keys()].map(commit)).then(() => undefined),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    read: () => states,
  };
}
