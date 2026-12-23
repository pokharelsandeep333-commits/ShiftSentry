/** What `POST /integrations/google/sync` answers, as the browser sees it. */
export type SyncAnswer = { status: string; changed: number; issuesChanged?: boolean; unread?: number; more?: boolean };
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
 * `press` is what the button did, if pressed: started a run, or came too soon
 * after the last one, which is no reason to call that one a success.
 */
export function syncNote(latest: SyncAnswer | null, press: "none" | "ran" | "too-soon"): SyncNote | null {
  const problem = latest && problemOf(latest);
  if (problem) return { text: press === "too-soon" ? "Try again in a minute" : problem, problem: true };
  if (press === "none") return null;
  return { text: press === "ran" ? "Up to date" : "Synced moments ago", problem: false };
}
