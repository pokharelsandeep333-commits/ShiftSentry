/**
 * The shape a job or settings form gets back when the server rejects its input.
 *
 * Lives outside the actions module because a "use server" file may only export
 * async functions -- a shared initial-state constant cannot live beside the
 * actions that return it.
 */
export type FormActionState = { message: string; fieldErrors?: FieldErrors };

/**
 * Messages keyed by the form's input name (`hourlyRate`, not `hourlyRateCents`),
 * so each one renders under the field that caused it. `message` is then kept
 * for what no single field owns: a lost row, a database failure.
 */
export type FieldErrors = Partial<Record<string, string>>;

export const emptyFormState: FormActionState = { message: "" };

/**
 * For forms that stay on the page after a successful write.
 *
 * `FormActionState` can only say "here is what went wrong", which is enough for
 * a form that redirects on success. A settings panel does not redirect, so a
 * successful save is indistinguishable from never having submitted -- the
 * complaint that there is no way to tell it worked. `savedAt` changes on each
 * success, which the client watches to confirm and to reset its idea of what
 * counts as unsaved.
 */
export type SavedFormState = {
  message: string;
  savedAt: number | null;
  fieldErrors?: FieldErrors;
  /** The inputs that were saved, when an action can save some and refuse others. */
  saved?: string[];
  /** The save never got an answer, so the same one can simply be sent again. */
  retry?: boolean;
};

export const emptySavedFormState: SavedFormState = { message: "", savedAt: null };

/** What putting a job's new pay on its planned shifts answers: how many changed, or null when it did not happen. */
export type PlannedPayState = { message: string; changed: number | null };

export const emptyPlannedPayState: PlannedPayState = { message: "", changed: null };

/**
 * What the clock-in card gets back from starting, stopping or discarding.
 * `editHref` is the shift editor filled in with the timer's times, offered when
 * stopping now is refused or would be wrong (`timerEditorHref`). `loggedAt`
 * changes on each stop that ended the clock, which the card watches to say so.
 * `about` is the `started_at` of the timer a Stop was pressed on, so its answer
 * is never read as being about a timer started since.
 */
export type TimerActionState = { message: string; editHref: string | null; logged: string; loggedAt: number | null; about: string | null };

export const emptyTimerState: TimerActionState = { message: "", editHref: null, logged: "", loggedAt: null, about: null };
