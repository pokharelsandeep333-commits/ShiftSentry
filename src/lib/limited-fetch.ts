/** How long one request to Supabase may take. Past this it has almost always hung, and a person is waiting. */
export const REQUEST_LIMIT_MS = 8_000;

/**
 * `fetch` that gives up after `limitMs`, for every Supabase client. Without it a
 * database that accepts a connection and never answers holds the page forever.
 *
 * The rejection is an `AbortError`, not a `TimeoutError`: the Supabase client
 * retries reads that fail in any other way, which would turn one 8 second wait
 * into four. The limit covers the body as well as the headers.
 */
export function limitedFetch(limitMs = REQUEST_LIMIT_MS, send: typeof fetch = (...request) => fetch(...request)): typeof fetch {
  return (input, init) => {
    const limit = new AbortController();
    const timer = setTimeout(() => limit.abort(new DOMException("The request took too long.", "AbortError")), limitMs);
    // On the server a pending limit must not keep the process alive.
    if (typeof timer === "object") (timer as { unref?: () => void }).unref?.();
    return send(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, limit.signal]) : limit.signal });
  };
}
