/**
 * Sliding-window limiter held in process memory. Enough for this deployment --
 * one app container behind Nginx -- and for keys that are user ids. A second
 * container would each allow the full limit; move this to Postgres then.
 */
export function createRateLimiter({ limit, windowMs }: { limit: number; windowMs: number }) {
  const hits = new Map<string, number[]>();
  return function allow(key: string, now = Date.now()) {
    const recent = (hits.get(key) ?? []).filter((at) => at > now - windowMs);
    if (recent.length >= limit) { hits.set(key, recent); return false; }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 10_000) for (const [stale, times] of hits) if (times.every((at) => at <= now - windowMs)) hits.delete(stale);
    return true;
  };
}

/**
 * Runs jobs one at a time, in the order they arrive, for the whole server.
 * Held in process memory like `createRateLimiter`, and for the same reason:
 * the deployment is one app container. `run` returns null at once when
 * `maxWaiting` jobs are already in line, so the caller can say "try again"
 * instead of keeping a request open. A job that fails does not hold up the
 * next one.
 */
export function createSerialQueue({ maxWaiting }: { maxWaiting: number }) {
  let last: Promise<unknown> = Promise.resolve();
  let unfinished = 0;
  return function run<T>(job: () => Promise<T>): Promise<T> | null {
    // One is running, the rest are waiting.
    if (unfinished > maxWaiting) return null;
    unfinished += 1;
    const result = last.then(job).finally(() => { unfinished -= 1; });
    last = result.catch(() => undefined);
    return result;
  };
}
