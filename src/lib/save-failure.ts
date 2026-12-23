import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";

/**
 * What to say when a Server Action never answered. The call throws, and left
 * alone that replaces the page, and everything typed on it, with the error
 * page. None of these can say whether the save arrived, so sending it again
 * has to be safe either way. A change writes the same values over themselves,
 * the database refuses a second copy of a shift, and a form that adds anything
 * else wraps its action in `sendOnce` (add-once.ts).
 */
export const NO_CONNECTION = "Couldn't save. Check your connection and try again.";
export const SERVER_TROUBLE = "Couldn't save because of a problem on our side. Try again in a moment.";
/** A page opened before a release calls actions the new version doesn't have, so trying again never helps. */
export const OLD_PAGE = "ShiftSentry was updated while this page was open, so it can't save from here. Copy anything you typed, then refresh the page.";

export type SaveFailure = { message: string; retry: boolean };

/** Describes a call that threw. A redirect is not a failure and is thrown on for the router. */
export function saveFailure(error: unknown): SaveFailure {
  unstable_rethrow(error);
  if (unstable_isUnrecognizedActionError(error)) return { message: OLD_PAGE, retry: false };
  // The server answered, with an error of its own: Next marks those with a digest.
  if (error instanceof Error && "digest" in error) return { message: SERVER_TROUBLE, retry: true };
  return { message: NO_CONNECTION, retry: true };
}

/**
 * Makes an action answer even when the server can't be reached, for
 * `useActionState`: the form keeps what was typed and shows the message where
 * it shows any other. `lost` builds the form's own state from that message.
 * Submit such a form through `useActionForm`, or React resets it afterwards.
 */
export function keepForm<State>(action: (previous: State, form: FormData) => Promise<State>, lost: (failure: SaveFailure, form: FormData, previous: State) => State) {
  return async (previous: State, form: FormData): Promise<State> => {
    try { return await action(previous, form); } catch (error) { return lost(saveFailure(error), form, previous); }
  };
}
