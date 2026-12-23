/**
 * What happens when Google sends someone back with a new grant, in an order
 * where stopping at any step loses no shift:
 *
 *   - The same account again: the row is replaced and nothing else changes, so
 *     synced shifts keep following their events.
 *   - Another account: its events are not the ones the synced shifts follow.
 *     So first the shifts stop following Google (they stay, as ordinary shifts,
 *     and the jobs stop syncing), then the row is replaced, then the old
 *     account's access is given up.
 *
 * Giving up a token ends the whole grant that account gave the app, not just
 * that token. That is why the old token is left alone when the account is the
 * same: it would take the new one with it.
 */
export type PreviousConnection = { googleEmail: string; status: string };
export type ConnectionSteps = {
  /** Every synced shift becomes an ordinary one and no job syncs. Throws if that failed. */
  unlinkShifts: () => Promise<void>;
  /** Stores the new grant. Throws if it was not stored. */
  save: (options: { sameAccount: boolean }) => Promise<void>;
  /** Best effort: Google being down must not undo a switch that worked. */
  revokeOld: () => Promise<void>;
  revokeNew: () => Promise<void>;
};

/** An address Google did not send matches nothing, so an unknown account counts as another one. */
export function isSameGoogleAccount(previousEmail: string, email: string | null) {
  return email !== null && previousEmail.trim().toLowerCase() === email.trim().toLowerCase();
}

export async function replaceConnection({ previous, email }: { previous: PreviousConnection | null; email: string | null }, steps: ConnectionSteps): Promise<"connected" | "switched"> {
  const sameAccount = previous !== null && isSameGoogleAccount(previous.googleEmail, email);
  const switched = previous !== null && !sameAccount;
  try {
    if (switched) await steps.unlinkShifts();
    await steps.save({ sameAccount });
  } catch (error) {
    // Nobody holds the new grant now, so give it back -- unless the stored
    // connection still works on the same account and would lose its access too.
    if (!(sameAccount && previous.status === "active")) await steps.revokeNew().catch(() => {});
    throw error;
  }
  if (switched) await steps.revokeOld().catch(() => {});
  return switched ? "switched" : "connected";
}
