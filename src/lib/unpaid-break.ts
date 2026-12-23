/**
 * The unpaid break of a shift, and the usual one of a job: what the form
 * offers, what the actions accept and what the database allows
 * (20261223210000). Not a break period, which is a stretch of weeks with
 * another weekly limit (`break-periods.ts`), so on screen this is always "unpaid
 * break", never "break" alone. How it is taken off is in `time.ts`.
 */
export const UNPAID_BREAK_CHOICES = [0, 15, 30, 45, 60] as const;

export const UNPAID_BREAK_TOO_LONG = "The unpaid break must be shorter than the shift.";

/** A posted or linked choice, or null when it is missing or not one of them. */
export function readUnpaidBreak(value: unknown): number | null {
  const choice = UNPAID_BREAK_CHOICES.find((minutes) => String(minutes) === value);
  return choice ?? null;
}

/** "30 min" or "1 hour", the same whichever way hours are shown: a break is picked in these words. */
export function unpaidBreakLabel(minutes: number) {
  return minutes === 60 ? "1 hour" : `${minutes} min`;
}
