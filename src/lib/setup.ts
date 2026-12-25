import { DAY_MINUTES, addLocalDays } from "./day-track";
import { weekStartDateFor } from "./time";

/**
 * The first setup (`/setup`): its two questions, and the week drawn beside
 * them. Jobs and shifts are not asked for here: the last screen leads to their
 * own pages, which guide a first one (`page-guides.ts`).
 */

export const SETUP_STEPS = ["you", "limit", "done"] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
/** The steps with a question, which the progress bars show. */
export type SetupQuestion = Exclude<SetupStep, "done">;
export const SETUP_QUESTIONS: SetupQuestion[] = ["you", "limit"];

export const setupHref = (step: SetupStep) => `/setup?step=${step}`;

export type SetupProgress = Record<SetupQuestion, boolean>;

/** What an account has answered so far, read from what it holds: nothing about the setup itself is stored. */
export const setupProgress = (account: { name: string | null; limitMinutes: number | null }): SetupProgress => ({ you: Boolean(account.name?.trim()), limit: account.limitMinutes !== null });

/** Where to go on: the step asked for, or the first question left. */
export const setupStepFor = (asked: unknown, progress: SetupProgress): SetupStep => SETUP_STEPS.find((id) => id === asked) ?? SETUP_QUESTIONS.find((id) => !progress[id]) ?? "done";

/** The drawn day runs from 6 AM to 6 AM, so an overnight shift is one piece. */
export const TRACK_START = 6 * 60;

/** The seven days of the week `now` is in. */
export function weekDaysFrom(now: Date, timeZone: string, weekStartsOn: number) {
  const first = weekStartDateFor(now, timeZone, weekStartsOn);
  return Array.from({ length: 7 }, (_, index) => addLocalDays(first, index));
}

/** "9a", "5:30p", or "17:30": an hour with no room for more. */
export function shortClock(minute: number, is24 = false) {
  const inDay = minute % DAY_MINUTES;
  const hour = Math.floor(inDay / 60);
  const rest = inDay % 60;
  const minutes = String(rest).padStart(2, "0");
  if (is24) return `${String(hour).padStart(2, "0")}:${minutes}`;
  return `${hour % 12 || 12}${rest ? `:${minutes}` : ""}${hour < 12 ? "a" : "p"}`;
}

/** "Los Angeles", from a zone or from its label in the list ("America/Los Angeles · GMT-8"). */
export const cityOf = (timeZone: string) => timeZone.split(" · ")[0].split("/").pop()!.replace(/_/g, " ");
