"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { syncNote, type SyncAnswer } from "@/lib/google/sync-note";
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

/**
 * Starts a Google shift sync once the page is on screen, so the page never
 * waits on Google; the server throttles it to once every few minutes. When the
 * sync changed any shifts, or which events it could not add, the page on screen
 * by then re-renders with them. That may be the next page: leaving during a run
 * must not leave the new shifts out until the visit after.
 */
export function GoogleSyncTrigger() {
  const router = useRouter();
  useEffect(() => {
    runSync(false).then((answer) => { if (answer.changed > 0 || answer.issuesChanged) router.refresh(); });
  }, [router]);
  return null;
}

export function SyncNowButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [press, setPress] = useState<"none" | "ran" | "too-soon">("none");
  const answer = useSyncExternalStore(subscribe, () => latest, () => null);
  async function sync() {
    setBusy(true);
    const result = await runSync(true);
    setPress(result.status === "skipped" ? "too-soon" : "ran");
    setBusy(false);
    router.refresh();
  }
  const note = busy ? null : syncNote(answer, press);
  return <div className="flex min-w-0 items-center gap-2">
    <Button type="button" variant="outline" size="sm" className="shrink-0 rounded-full px-3.5 sm:h-9" onClick={sync} disabled={busy}><RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} />{busy ? "Syncing…" : "Sync now"}</Button>
    <span role="status" className={cn("min-w-0 text-xs", note?.problem ? "font-medium text-[var(--warning-ink)]" : "text-[var(--muted-foreground)]")}>{note?.text}</span>
  </div>;
}
