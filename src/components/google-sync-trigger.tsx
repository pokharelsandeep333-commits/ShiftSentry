"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { syncNote, type SyncAnswer, type SyncPress } from "@/lib/google/sync-note";
import { cn } from "@/lib/utils";

/**
 * The last run that got an answer, whichever page or button started it, so the
 * line beside Sync now can also speak for the run the Calendar page starts by
 * itself.
 */
let latest: SyncAnswer | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** POSTs one sync run. `force` asks for the 30-second budget of an explicit request. */
export async function runSync(force: boolean): Promise<SyncAnswer> {
  const answer = await fetch(`/integrations/google/sync${force ? "?force=1" : ""}`, { method: "POST", cache: "no-store" })
    .then((response) => response.json() as Promise<SyncAnswer>)
    .catch((): SyncAnswer => ({ status: "failed", changed: 0 }));
  if (answer.status !== "skipped") {
    latest = answer;
    for (const listener of listeners) listener();
  }
  return answer;
}

/** The database admits a forced run every thirty seconds; a little more, so the second try is not early too. */
const FORCED_SPACING_MS = 31_000;
let owed: ReturnType<typeof setTimeout> | undefined;
/** Draws the page on screen again, whichever page that is by the time a run ends. */
const pages = new Set<() => void>();

/**
 * One run for a change just saved. If another run came moments before, this one
 * is not admitted, and the change would wait for a page visit minutes later --
 * so it runs once the wait is over, also from the next page. Only one is ever
 * owed: it reads the settings as they are by then.
 */
export function syncAfterChange(triesLeft = 2) {
  clearTimeout(owed);
  owed = undefined;
  void runSync(true).then((answer) => {
    if (answer.status === "skipped" && triesLeft > 0) owed ??= setTimeout(() => syncAfterChange(triesLeft - 1), FORCED_SPACING_MS);
    else if (answer.changed > 0 || answer.issuesChanged) for (const refresh of pages) refresh();
  });
}

/** Lets a run started by `syncAfterChange` draw this page again. */
export function useRefreshAfterSync() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => router.refresh();
    pages.add(refresh);
    return () => { pages.delete(refresh); };
  }, [router]);
}

/**
 * Starts a Google shift sync once the page is on screen, so the page never
 * waits on Google; the server throttles it to once every few minutes. When the
 * sync changed any shifts, or which events it could not add, the page on screen
 * by then re-renders with them. That may be the next page: leaving during a run
 * must not leave the new shifts out until the visit after.
 */
export function GoogleSyncTrigger() {
  const router = useRouter();
  useRefreshAfterSync();
  useEffect(() => {
    runSync(false).then((answer) => { if (answer.changed > 0 || answer.issuesChanged) router.refresh(); });
  }, [router]);
  return null;
}

export function SyncNowButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [press, setPress] = useState<SyncPress>("none");
  const answer = useSyncExternalStore(subscribe, () => latest, () => null);
  async function sync() {
    setBusy(true);
    const result = await runSync(true);
    setPress(result.status !== "skipped" ? "ran" : owed ? "owed" : "too-soon");
    setBusy(false);
    router.refresh();
  }
  const note = busy ? null : syncNote(answer, press);
  return <div className="flex min-w-0 items-center gap-2">
    <Button type="button" variant="outline" size="sm" className="shrink-0 rounded-full px-3.5 sm:h-9" onClick={sync} disabled={busy}><RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} />{busy ? "Syncing…" : "Sync now"}</Button>
    <span role="status" className={cn("min-w-0 text-xs", note?.problem ? "font-medium text-[var(--warning-ink)]" : "text-[var(--muted-foreground)]")}>{note?.text}</span>
  </div>;
}
