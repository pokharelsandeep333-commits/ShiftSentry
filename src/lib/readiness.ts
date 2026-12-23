/**
 * Whether the database answers, asked at most once per `keepMs` however often
 * the address is called, so a public check can't be used to load the database.
 * Callers that arrive while a check is running share it.
 */
export function createReadiness({ check, keepMs = 15_000, now = Date.now }: { check: () => Promise<boolean>; keepMs?: number; now?: () => number }) {
  let last: { ready: boolean; at: number } | null = null;
  let running: Promise<boolean> | null = null;
  return function isReady(): Promise<boolean> {
    if (last && now() - last.at < keepMs) return Promise.resolve(last.ready);
    running ??= check().catch(() => false).then((ready) => {
      last = { ready, at: now() };
      running = null;
      return ready;
    });
    return running;
  };
}
