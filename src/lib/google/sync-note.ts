/** What `POST /integrations/google/sync` answers, as the browser sees it. */
export type SyncAnswer = { status: string; changed: number; issuesChanged?: boolean; unread?: number; more?: boolean };
/** What the button did: nothing yet, started a run, came too soon after the last one, or came while a run for a change just saved is on its way. */
export type SyncPress = "none" | "ran" | "too-soon" | "owed";
export type SyncNote = { text: string; problem: boolean };

/** What stands between this run and "Up to date", or null when nothing does. */
function problemOf(answer: SyncAnswer) {
  if (answer.status === "unavailable") return "Google couldn't be read";
  if (answer.status === "needs_reconnect") return "Google needs reconnecting";
  if (answer.status !== "ok") return "Couldn't sync";
  if (answer.unread) return answer.unread === 1 ? "1 calendar couldn't be read" : `${answer.unread} calendars couldn't be read`;
  if (answer.more) return "Partly synced, the rest comes next time";
  return null;
}

/**
 * The line beside Sync now. `latest` is the last run that got an answer, also
 * one the page started by itself: that one speaks up only about a problem.
 * A press that came too soon is no reason to call the run before it a success.
 */
export function syncNote(latest: SyncAnswer | null, press: SyncPress): SyncNote | null {
  if (press === "owed") return { text: "Your last change syncs in a moment", problem: false };
  const problem = latest && problemOf(latest);
  if (problem) return { text: press === "too-soon" ? "Try again in a minute" : problem, problem: true };
  if (press === "none") return null;
  return { text: press === "ran" ? "Up to date" : "Synced moments ago", problem: false };
}
