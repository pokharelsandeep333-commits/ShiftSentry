import { unstable_rethrow } from "next/navigation";

/** The form field that carries the id of the row a form is adding. */
export const NEW_ID = "newId";

/** A random UUID (version 4). `crypto.randomUUID` is missing on a page served without https, such as a phone on the local network. */
export function newRowId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return Array.from(bytes, (byte, index) => ([4, 6, 8, 10].includes(index) ? "-" : "") + byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Makes an "add" safe to send again. When the answer is lost nobody knows
 * whether the row was stored, and the form stays filled in with "try again", so
 * without this a second press adds a second copy.
 *
 * Every attempt carries the id its row will have, the same one until the add is
 * known to have worked. The action stores the row under that id, so a repeat
 * finds the first one (`storeOnce`). After a success the next add gets a new id:
 * two rows with the same name are still two rows when someone adds them twice.
 *
 * Make one per mounted form, inside `keepForm`. `added` says whether an answer
 * means the row is stored; moving to another page always does.
 */
export function sendOnce<State>(action: (previous: State, form: FormData) => Promise<State>, added: (state: State) => boolean = () => false) {
  let id: string | null = null;
  return async (previous: State, form: FormData): Promise<State> => {
    id ??= newRowId();
    form.set(NEW_ID, id);
    try {
      const state = await action(previous, form);
      if (added(state)) id = null;
      return state;
    } catch (error) {
      try { unstable_rethrow(error); } catch { id = null; }
      throw error;
    }
  };
}

type Stored = { data: { id: string } | null; error: unknown };

/**
 * The server's half: insert the row, and if that is refused, see whether an
 * earlier attempt of the same form already stored it. That row then takes the
 * values just sent, which may have been corrected in between. Any refusal is
 * worth the look, not only a duplicate key: the first copy can also be refused
 * for overlapping itself, or be stored although its own answer never came.
 */
export async function storeOnce(insert: () => PromiseLike<Stored>, updateSame: (() => PromiseLike<Stored>) | null): Promise<Stored> {
  const inserted = await insert();
  if (!inserted.error || !updateSame) return inserted;
  const same = await updateSame();
  return same.data && !same.error ? same : inserted;
}
